import axios from 'axios';
import http from 'node:http';
import https from 'node:https';
import { isIP } from 'node:net';
import mongoose from 'mongoose';
import { HealthCheck } from '../models/HealthCheck.js';
import { Incident } from '../models/Incident.js';
import { Monitor } from '../models/Monitor.js';
import { evaluateIncidentLifecycle } from './incidentService.js';
import { resolveSafeMonitorTarget } from '../utils/urlSafety.js';

const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_DEGRADED_THRESHOLD_MS = 3_000;
const DEFAULT_RETENTION_DAYS = 30;
const MAX_RESPONSE_BYTES = 64 * 1024;

const safeMessages = Object.freeze({
  timeout: 'The target request timed out.',
  dns_failure: 'The target hostname could not be resolved safely.',
  connection_failure: 'A connection to the target could not be established.',
  unsafe_destination: 'The target did not resolve exclusively to public addresses.',
  unexpected_status: 'The target returned an unexpected HTTP status code.',
  request_failure: 'The target request failed.',
});

function safeFailure(error, statusCode = null) {
  if (error?.code === 'UNSAFE_URL') {
    return {
      outcome: 'failure',
      status: 'DOWN',
      statusCode,
      errorCategory: 'unsafe_destination',
      errorMessage: safeMessages.unsafe_destination,
    };
  }

  if (error?.code === 'ETIMEDOUT' || error?.code === 'ECONNABORTED') {
    return {
      outcome: 'failure', status: 'DOWN', statusCode,
      errorCategory: 'timeout', errorMessage: safeMessages.timeout,
    };
  }

  if (error?.code === 'ENOTFOUND' || error?.code === 'EAI_AGAIN' || error?.code === 'ESERVFAIL') {
    return {
      outcome: 'failure', status: 'DOWN', statusCode,
      errorCategory: 'dns_failure', errorMessage: safeMessages.dns_failure,
    };
  }

  if (['ECONNREFUSED', 'ECONNRESET', 'EHOSTUNREACH', 'ENETUNREACH', 'EPIPE'].includes(error?.code)) {
    return {
      outcome: 'failure', status: 'DOWN', statusCode,
      errorCategory: 'connection_failure', errorMessage: safeMessages.connection_failure,
    };
  }

  return {
    outcome: 'failure', status: 'DOWN', statusCode,
    errorCategory: 'request_failure', errorMessage: safeMessages.request_failure,
  };
}

export function createPinnedLookup(target) {
  const hostname = target.hostname.toLowerCase().replace(/\.$/, '');
  const addresses = [...target.addresses];

  return (requestedHostname, options, callback) => {
    let lookupOptions = options;
    let done = callback;
    if (typeof options === 'function') {
      done = options;
      lookupOptions = {};
    }

    if (requestedHostname.toLowerCase().replace(/\.$/, '') !== hostname) {
      const error = new Error('Requested hostname does not match the validated host.');
      error.code = 'EAI_AGAIN';
      done(error);
      return;
    }

    const family = lookupOptions?.family ?? 0;
    const candidates = family === 4 || family === 6
      ? addresses.filter((entry) => entry.family === family)
      : addresses;
    if (candidates.length === 0) {
      const error = new Error('No validated address is available for this address family.');
      error.code = 'EAI_AGAIN';
      done(error);
      return;
    }

    if (lookupOptions?.all) {
      done(null, candidates.map(({ address, family: addressFamily }) => ({
        address,
        family: addressFamily,
      })));
      return;
    }

    const selected = candidates[0];
    done(null, selected.address, selected.family);
  };
}

function getPolicy(monitor) {
  const savedTimeout = monitor.policy?.timeoutMs;
  const timeoutMs = Number.isFinite(savedTimeout) && savedTimeout > 0
    ? Math.min(savedTimeout, DEFAULT_TIMEOUT_MS)
    : DEFAULT_TIMEOUT_MS;
  const savedThreshold = monitor.policy?.degradedThresholdMs;
  const degradedThresholdMs = Number.isFinite(savedThreshold) && savedThreshold >= 0
    ? Math.min(savedThreshold, timeoutMs)
    : DEFAULT_DEGRADED_THRESHOLD_MS;

  return { timeoutMs, degradedThresholdMs };
}

export async function executeHealthCheck(monitor, {
  httpClient = axios,
  resolveTarget = resolveSafeMonitorTarget,
  clock = Date.now,
} = {}) {
  const startedAt = clock();
  const { timeoutMs, degradedThresholdMs } = getPolicy(monitor);
  let target;
  let statusCode = null;
  let httpAgent;
  let httpsAgent;

  try {
    target = await resolveTarget(monitor.url);
    const targetUrl = new URL(target.url);
    const pinnedLookup = createPinnedLookup(target);
    httpAgent = new http.Agent({ lookup: pinnedLookup, keepAlive: false });
    const servername = isIP(target.hostname) ? undefined : target.hostname;
    httpsAgent = new https.Agent({ lookup: pinnedLookup, servername, keepAlive: false });

    const response = await httpClient.get(target.url, {
      timeout: timeoutMs,
      proxy: false,
      maxRedirects: 0,
      maxContentLength: MAX_RESPONSE_BYTES,
      maxBodyLength: MAX_RESPONSE_BYTES,
      responseType: 'arraybuffer',
      validateStatus: () => true,
      headers: { Host: targetUrl.host },
      httpAgent,
      httpsAgent,
    });

    statusCode = Number.isInteger(response?.status) ? response.status : null;
    const responseTimeMs = Math.max(0, clock() - startedAt);
    const checkedAt = new Date(clock());
    const expected = Array.isArray(monitor.expectedStatusCodes)
      && monitor.expectedStatusCodes.includes(statusCode);

    if (!expected) {
      return {
        checkedAt,
        responseTimeMs,
        ...safeFailure({ code: 'UNEXPECTED_STATUS' }, statusCode),
        errorCategory: 'unexpected_status',
        errorMessage: safeMessages.unexpected_status,
      };
    }

    return {
      checkedAt,
      outcome: 'success',
      status: responseTimeMs >= degradedThresholdMs ? 'DEGRADED' : 'UP',
      responseTimeMs,
      statusCode,
      errorCategory: null,
      errorMessage: null,
    };
  } catch (error) {
    const checkedAt = new Date(clock());
    return {
      checkedAt,
      responseTimeMs: Math.max(0, checkedAt.getTime() - startedAt),
      ...safeFailure(error, statusCode),
    };
  } finally {
    httpAgent?.destroy();
    httpsAgent?.destroy();
  }
}

export async function persistHealthCheckResult(monitor, result, {
  MonitorModel = Monitor,
  HealthCheckModel = HealthCheck,
  IncidentModel = Incident,
  startSession = () => mongoose.startSession(),
  retentionDays = DEFAULT_RETENTION_DAYS,
} = {}) {
  const monitorId = monitor._id ?? monitor.id;
  const leaseToken = monitor.checkLeaseToken;
  if (!monitorId || !leaseToken) return false;

  const session = await startSession();
  let persisted = false;
  try {
    await session.withTransaction(async () => {
      const query = MonitorModel.findOne({ _id: monitorId, checkLeaseToken: leaseToken })
        .select('+checkLeaseToken')
        .session(session);
      const current = await query.lean();
      if (!current) return;

      const safeRetentionDays = Number.isInteger(retentionDays)
        ? Math.min(Math.max(retentionDays, 1), 365)
        : DEFAULT_RETENTION_DAYS;
      const expiresAt = new Date(result.checkedAt.getTime() + safeRetentionDays * 24 * 60 * 60 * 1000);
      await HealthCheckModel.create([{
        monitorId,
        userId: current.userId,
        checkedAt: result.checkedAt,
        outcome: result.outcome,
        status: result.status,
        responseTimeMs: result.responseTimeMs,
        statusCode: result.statusCode,
        errorCategory: result.errorCategory,
        errorMessage: result.errorMessage,
        expiresAt,
      }], { session });

      const updates = {
        lastCheckedAt: result.checkedAt,
        lastStatusCode: result.statusCode,
        lastResponseTimeMs: result.responseTimeMs,
      };
      if (current.isActive) {
        updates.status = result.status;
        updates.failureCount = result.outcome === 'failure' ? (current.failureCount ?? 0) + 1 : 0;
        updates.successCount = result.outcome === 'success' ? (current.successCount ?? 0) + 1 : 0;
        updates.nextCheckAt = new Date(result.checkedAt.getTime() + current.policy.intervalSeconds * 1000);
      }

      await evaluateIncidentLifecycle({
        monitor: current,
        result,
        failureCount: updates.failureCount ?? current.failureCount ?? 0,
        successCount: updates.successCount ?? current.successCount ?? 0,
        IncidentModel,
        session,
      });

      const updateResult = await MonitorModel.updateOne(
        { _id: monitorId, checkLeaseToken: leaseToken },
        { $set: { ...updates, checkLeaseToken: null, leaseExpiresAt: null } },
        { session },
      );
      const matchedCount = updateResult.matchedCount ?? updateResult.n;
      if (matchedCount !== 1) throw new Error('Monitor lease changed during result persistence.');
      persisted = true;
    });
    return persisted;
  } finally {
    await session.endSession();
  }
}

export async function runHealthCheck(monitor, dependencies = {}) {
  const result = await executeHealthCheck(monitor, dependencies);
  const persisted = await persistHealthCheckResult(monitor, result, dependencies);
  return { ...result, persisted };
}
