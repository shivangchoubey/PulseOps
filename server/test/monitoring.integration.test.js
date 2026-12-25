import assert from 'node:assert/strict';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import test from 'node:test';
import { createMonitoringScheduler } from '../src/jobs/monitorScheduler.js';
import { HealthCheck } from '../src/models/HealthCheck.js';
import { Monitor } from '../src/models/Monitor.js';
import { User } from '../src/models/User.js';
import { runHealthCheck } from '../src/services/healthCheckService.js';

dotenv.config();
const testUri = process.env.MONGODB_TEST_URI;
const runDatabaseIntegration = process.env.npm_lifecycle_event === 'test:integration';

function inspectTestUri(uri) {
  if (typeof uri !== 'string' || !uri.trim()) return { present: false, valid: false, databaseIsolated: false };
  try {
    const parsed = new URL(uri);
    const database = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
    const valid = ['mongodb:', 'mongodb+srv:'].includes(parsed.protocol) && Boolean(parsed.hostname) && Boolean(database);
    return { present: true, valid, databaseIsolated: valid && database === 'pulseops_test' };
  } catch {
    return { present: true, valid: false, databaseIsolated: false };
  }
}

test('health check persistence and competing schedulers use the isolated MongoDB database', {
  skip: !runDatabaseIntegration ? 'Run with npm run test:integration to enable database integration' : false,
}, async () => {
  const uriStatus = inspectTestUri(testUri);
  assert.equal(uriStatus.present, true, 'MONGODB_TEST_URI must be configured');
  assert.equal(uriStatus.valid, true, 'MONGODB_TEST_URI must be syntactically valid');
  assert.equal(uriStatus.databaseIsolated, true, 'MONGODB_TEST_URI must target pulseops_test');

  try {
    await mongoose.connect(testUri, { serverSelectionTimeoutMS: 5000 });
  } catch (error) {
    const code = typeof error?.code === 'string' && /^[A-Z0-9_]{1,60}$/.test(error.code) ? error.code : 'none';
    const name = typeof error?.name === 'string' && /^[A-Za-z][A-Za-z0-9]{0,60}$/.test(error.name) ? error.name : 'UnknownError';
    console.error('MongoDB integration connection category', { name, code });
    throw new Error('Could not connect to the configured test MongoDB URI; connection details were redacted.');
  }

  let user;
  let monitor;
  try {
    const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    user = await User.create({ name: 'Monitoring Test', email: `monitoring-${suffix}@example.test`, passwordHash: 'not-used-in-this-test' });
    monitor = await Monitor.create({
      userId: user.id,
      name: 'Mocked API monitor',
      url: 'https://api.example.test/health',
      type: 'api',
      provider: 'render',
      tier: 'paid',
      method: 'GET',
      expectedStatusCodes: [200],
      policy: { intervalSeconds: 60, timeoutMs: 10_000, degradedThresholdMs: 3_000, policyVersion: '1.0.0' },
      status: 'UNKNOWN',
      isActive: true,
      failureCount: 1,
      successCount: 0,
      nextCheckAt: new Date(Date.now() - 1000),
      checkLeaseToken: 'integration-lease-health-check',
      leaseExpiresAt: new Date(Date.now() + 30_000),
    });

    const target = {
      url: monitor.url,
      hostname: 'api.example.test',
      addresses: [{ address: '93.184.216.34', family: 4 }],
    };
    const result = await runHealthCheck(monitor.toObject(), {
      httpClient: { get: async () => ({ status: 200 }) },
      resolveTarget: async () => target,
      clock: (() => {
        const values = [1000, 1100, 1100];
        return () => values.shift();
      })(),
      retentionDays: 30,
    });

    assert.equal(result.persisted, true);
    assert.equal(result.outcome, 'success');
    const savedMonitor = await Monitor.findById(monitor.id).select('+checkLeaseToken +leaseExpiresAt').lean();
    assert.equal(savedMonitor.status, 'UP');
    assert.equal(savedMonitor.successCount, 1);
    assert.equal(savedMonitor.failureCount, 0);
    assert.equal(savedMonitor.lastStatusCode, 200);
    assert.equal(savedMonitor.lastResponseTimeMs, 100);
    assert.equal(savedMonitor.checkLeaseToken, null);
    assert.equal(await HealthCheck.countDocuments({ monitorId: monitor.id, userId: user.id }), 1);

    await Monitor.updateOne(
      { _id: monitor.id, userId: user.id },
      { $set: { nextCheckAt: new Date(Date.now() + 60 * 60 * 1000), checkLeaseToken: null, leaseExpiresAt: null } },
    );

    const claimedMonitor = await Monitor.create({
      userId: user.id,
      name: 'Concurrent claim monitor',
      url: 'https://api.example.test/claim',
      type: 'api', provider: 'vercel', tier: 'free', method: 'GET', expectedStatusCodes: [200],
      policy: { intervalSeconds: 300, timeoutMs: 10_000, degradedThresholdMs: 3_000, policyVersion: '1.0.0' },
      status: 'UNKNOWN', isActive: true, nextCheckAt: new Date(Date.now() - 1000),
    });
    let checkCalls = 0;
    let releaseChecks;
    const checksGate = new Promise((resolve) => { releaseChecks = resolve; });
    const schedulerOptions = {
      claimFilter: { userId: user._id },
      checkMonitor: async () => { checkCalls += 1; await checksGate; },
    };
    const firstScheduler = createMonitoringScheduler(schedulerOptions);
    const secondScheduler = createMonitoringScheduler(schedulerOptions);
    await Promise.all([firstScheduler.tick(), secondScheduler.tick()]);
    assert.equal(checkCalls, 1);
    const leaseHolder = await Monitor.findById(claimedMonitor.id).select('+checkLeaseToken').lean();
    assert.equal(typeof leaseHolder.checkLeaseToken, 'string');
    releaseChecks();
    await Promise.all([firstScheduler.stop(), secondScheduler.stop()]);
  } finally {
    if (user) {
      await HealthCheck.deleteMany({ userId: user.id });
      await Monitor.deleteMany({ userId: user.id });
      await User.deleteOne({ _id: user.id });
    }
    await mongoose.disconnect();
  }
});
