import assert from 'node:assert/strict';
import test from 'node:test';
import { getMonitoringPolicy } from '../src/services/monitoringPolicy.js';
import { createMonitorSchema } from '../src/validators/monitorValidator.js';

test('free and paid tiers produce centralized policy snapshots', () => {
  assert.deepEqual(getMonitoringPolicy('render', 'free'), {
    intervalSeconds: 300,
    timeoutMs: 10_000,
    degradedThresholdMs: 3_000,
    policyVersion: '1.0.0',
  });
  assert.deepEqual(getMonitoringPolicy('vercel', 'paid'), {
    intervalSeconds: 60,
    timeoutMs: 10_000,
    degradedThresholdMs: 3_000,
    policyVersion: '1.0.0',
  });
});

test('monitor creation defaults expected statuses and rejects client policy overrides', () => {
  const input = {
    name: 'Pulse API',
    url: 'https://example.com/health',
    type: 'api',
    provider: 'render',
    tier: 'free',
  };
  assert.equal(createMonitorSchema.safeParse(input).success, true);
  assert.equal(createMonitorSchema.safeParse({ ...input, intervalSeconds: 5 }).success, false);
  assert.equal(createMonitorSchema.safeParse({ ...input, expectedStatusCodes: [200, 200] }).success, false);
});
