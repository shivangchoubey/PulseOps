import cron from 'node-cron';
import { randomUUID } from 'node:crypto';
import { Monitor } from '../models/Monitor.js';
import { runHealthCheck } from '../services/healthCheckService.js';

export const MONITOR_SCHEDULER_EXPRESSION = '*/5 * * * * *';
export const DEFAULT_MONITOR_CONCURRENCY = 5;
export const DEFAULT_MONITOR_LEASE_MS = 30_000;

function toDate(value) {
  return value instanceof Date ? new Date(value.getTime()) : new Date(value);
}

export function createMonitoringScheduler({
  cronClient = cron,
  MonitorModel = Monitor,
  checkMonitor = runHealthCheck,
  clock = () => new Date(),
  maxConcurrency = DEFAULT_MONITOR_CONCURRENCY,
  leaseMs = DEFAULT_MONITOR_LEASE_MS,
  retentionDays = 30,
  claimFilter = {},
  onError = () => console.error('Monitoring scheduler operation failed.'),
} = {}) {
  let task;
  let stopped = false;
  let tickRunning = false;
  let tickPromise = Promise.resolve();
  const activeChecks = new Set();

  async function claimDueMonitor(now) {
    const token = randomUUID();
    const query = MonitorModel.findOneAndUpdate(
      {
        ...claimFilter,
        isActive: true,
        status: { $ne: 'PAUSED' },
        nextCheckAt: { $lte: now },
        $or: [
          { leaseExpiresAt: null },
          { leaseExpiresAt: { $lte: now } },
        ],
      },
      {
        $set: {
          checkLeaseToken: token,
          leaseExpiresAt: new Date(now.getTime() + leaseMs),
        },
      },
      { returnDocument: 'after', sort: { nextCheckAt: 1 } },
    ).select('+checkLeaseToken +leaseExpiresAt');

    return query.lean();
  }

  async function runTick() {
    try {
      while (!stopped && activeChecks.size < maxConcurrency) {
        const dueAt = toDate(clock());
        const monitor = await claimDueMonitor(dueAt);
        if (!monitor) break;

        let operation;
        operation = Promise.resolve()
          .then(() => checkMonitor(monitor, { retentionDays }))
          .catch(() => onError())
          .finally(() => activeChecks.delete(operation));
        activeChecks.add(operation);
      }
    } catch {
      onError();
    }
  }

  function tick() {
    if (stopped || tickRunning) return tickPromise;
    tickRunning = true;
    tickPromise = runTick().finally(() => {
      tickRunning = false;
    });
    return tickPromise;
  }

  function start() {
    if (task || stopped) return task;
    task = cronClient.schedule(MONITOR_SCHEDULER_EXPRESSION, tick, { noOverlap: true });
    return task;
  }

  async function stop() {
    stopped = true;
    task?.stop();
    task = undefined;
    await tickPromise;
    await Promise.allSettled([...activeChecks]);
  }

  return { start, stop, tick };
}

export function startMonitoringScheduler(options) {
  const scheduler = createMonitoringScheduler(options);
  scheduler.start();
  return scheduler;
}
