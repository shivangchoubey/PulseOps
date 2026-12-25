import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createMonitoringScheduler,
  DEFAULT_MONITOR_CONCURRENCY,
  DEFAULT_MONITOR_LEASE_MS,
  MONITOR_SCHEDULER_EXPRESSION,
} from '../src/jobs/monitorScheduler.js';

function queryReturning(value, onSelect) {
  const query = {
    select(fields) { onSelect?.(fields); return query; },
    lean: async () => value,
  };
  return query;
}

test('scheduler ticks every five seconds and claims only active due unleased monitors atomically', async () => {
  let captured;
  const monitor = { _id: 'monitor-1', checkLeaseToken: 'lease-1' };
  let returnedMonitor = false;
  const scheduler = createMonitoringScheduler({
    cronClient: { schedule(expression, callback, options) {
      captured = { expression, callback, options };
      return { stop() {} };
    } },
    MonitorModel: {
      findOneAndUpdate(filter, update, options) {
        captured.claim = { filter, update, options };
        if (returnedMonitor) return queryReturning(null);
        returnedMonitor = true;
        return queryReturning(monitor, (fields) => { captured.selected = fields; });
      },
    },
    checkMonitor: async () => {},
    clock: () => new Date('2026-12-25T00:00:00Z'),
  });

  scheduler.start();
  await captured.callback();
  assert.equal(captured.expression, '*/5 * * * * *');
  assert.equal(captured.options.noOverlap, true);
  assert.equal(captured.claim.filter.isActive, true);
  assert.equal('claimFilter' in captured.claim.filter, false);
  assert.deepEqual(captured.claim.filter.status, { $ne: 'PAUSED' });
  assert.deepEqual(captured.claim.filter.nextCheckAt, { $lte: new Date('2026-12-25T00:00:00Z') });
  assert.deepEqual(captured.claim.filter.$or, [
    { leaseExpiresAt: null },
    { leaseExpiresAt: { $lte: new Date('2026-12-25T00:00:00Z') } },
  ]);
  assert.equal(captured.claim.update.$set.leaseExpiresAt.getTime(), new Date('2026-12-25T00:00:30Z').getTime());
  assert.equal(captured.claim.options.returnDocument, 'after');
  assert.equal(captured.claim.options.sort.nextCheckAt, 1);
  assert.equal(captured.selected, '+checkLeaseToken +leaseExpiresAt');
  assert.equal(DEFAULT_MONITOR_CONCURRENCY, 5);
  assert.equal(DEFAULT_MONITOR_LEASE_MS, 30_000);
  await scheduler.stop();
});

test('two scheduler instances cannot dispatch the same monitor when Mongo returns one atomic lease claim', async () => {
  let claimed = false;
  let checkCount = 0;
  let releaseCheck;
  const gate = new Promise((resolve) => { releaseCheck = resolve; });
  const MonitorModel = {
    findOneAndUpdate() {
      if (claimed) return queryReturning(null);
      claimed = true;
      return queryReturning({ _id: 'monitor-1', checkLeaseToken: 'only-lease' });
    },
  };
  const makeScheduler = () => createMonitoringScheduler({
    MonitorModel,
    cronClient: { schedule: () => ({ stop() {} }) },
    checkMonitor: async () => { checkCount += 1; await gate; },
  });
  const first = makeScheduler();
  const second = makeScheduler();
  await Promise.all([first.tick(), second.tick()]);
  try {
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(checkCount, 1);
  } finally {
    releaseCheck();
    await Promise.all([first.stop(), second.stop()]);
  }
});

test('scheduler bounds concurrent checks and isolates check failures', async () => {
  let nextId = 0;
  let active = 0;
  let peak = 0;
  let errors = 0;
  const releases = [];
  const MonitorModel = {
    findOneAndUpdate() {
      nextId += 1;
      return queryReturning(nextId <= 4 ? { _id: `monitor-${nextId}` } : null);
    },
  };
  const scheduler = createMonitoringScheduler({
    MonitorModel,
    maxConcurrency: 2,
    onError: () => { errors += 1; },
    checkMonitor: async (monitor) => {
      active += 1;
      peak = Math.max(peak, active);
      await new Promise((resolve) => releases.push(resolve));
      active -= 1;
      if (monitor._id === 'monitor-1') throw new Error('sensitive request detail');
    },
  });

  const tick = scheduler.tick();
  while (releases.length < 2) await new Promise((resolve) => setImmediate(resolve));
  assert.equal(peak, 2);
  releases.splice(0).forEach((release) => release());
  await tick;
  await scheduler.stop();
  assert.equal(errors, 1);
  assert.equal(peak, 2);
});
