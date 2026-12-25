import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createPinnedLookup,
  executeHealthCheck,
  runHealthCheck,
} from '../src/services/healthCheckService.js';
import { HttpError } from '../src/utils/httpError.js';

const target = Object.freeze({
  url: 'https://api.example.test/health',
  hostname: 'api.example.test',
  addresses: Object.freeze([
    Object.freeze({ address: '93.184.216.34', family: 4 }),
    Object.freeze({ address: '2606:4700:4700::1111', family: 6 }),
  ]),
});

function makeMonitor(overrides = {}) {
  return {
    _id: 'monitor-1',
    userId: 'user-1',
    url: target.url,
    checkLeaseToken: 'lease-token-1',
    expectedStatusCodes: [200, 204],
    policy: { intervalSeconds: 60, timeoutMs: 10_000, degradedThresholdMs: 3_000 },
    ...overrides,
  };
}

function fakeHttpClient(handler, captured) {
  return {
    get: async (url, config) => {
      if (captured) Object.assign(captured, { url, config });
      return handler(url, config);
    },
  };
}

test('pins HTTP and HTTPS lookups to the exact validated IPv4 and IPv6 answers', async () => {
  const lookup = createPinnedLookup(target);
  const v4 = await new Promise((resolve, reject) => {
    lookup('api.example.test', { family: 4 }, (error, address, family) => {
      if (error) reject(error);
      else resolve({ address, family });
    });
  });
  const v6 = await new Promise((resolve, reject) => {
    lookup('api.example.test', { family: 6 }, (error, address, family) => {
      if (error) reject(error);
      else resolve({ address, family });
    });
  });
  const all = await new Promise((resolve, reject) => {
    lookup('api.example.test', { all: true }, (error, addresses) => {
      if (error) reject(error);
      else resolve(addresses);
    });
  });
  assert.deepEqual(v4, { address: '93.184.216.34', family: 4 });
  assert.deepEqual(v6, { address: '2606:4700:4700::1111', family: 6 });
  assert.deepEqual(all, target.addresses);
});

test('rejects lookups for a hostname other than the validated host', async () => {
  const lookup = createPinnedLookup(target);
  await assert.rejects(new Promise((resolve, reject) => {
    lookup('attacker.example.test', {}, (error) => error ? reject(error) : resolve());
  }), { code: 'EAI_AGAIN' });
});

test('successful expected GET uses proxy-free pinned request options and preserves host/SNI', async () => {
  const captured = {};
  const result = await executeHealthCheck(makeMonitor(), {
    httpClient: fakeHttpClient(async () => ({ status: 204 }), captured),
    resolveTarget: async () => target,
    clock: (() => {
      const values = [1_000, 1_750, 1_750];
      return () => values.shift();
    })(),
  });

  assert.equal(result.outcome, 'success');
  assert.equal(result.status, 'UP');
  assert.equal(result.statusCode, 204);
  assert.equal(result.responseTimeMs, 750);
  assert.equal(captured.url, target.url);
  assert.equal(captured.config.proxy, false);
  assert.equal(captured.config.maxRedirects, 0);
  assert.equal(captured.config.timeout, 10_000);
  assert.equal(captured.config.maxContentLength, 64 * 1024);
  assert.equal(captured.config.maxBodyLength, 64 * 1024);
  assert.equal(captured.config.responseType, 'arraybuffer');
  assert.equal(captured.config.headers.Host, 'api.example.test');
  assert.equal(captured.config.httpsAgent.options.servername, 'api.example.test');
});

test('slow expected response is DEGRADED but remains successful', async () => {
  const result = await executeHealthCheck(makeMonitor(), {
    httpClient: fakeHttpClient(async () => ({ status: 200 })),
    resolveTarget: async () => target,
    clock: (() => {
      const values = [10_000, 13_100, 13_100];
      return () => values.shift();
    })(),
  });

  assert.equal(result.outcome, 'success');
  assert.equal(result.status, 'DEGRADED');
  assert.equal(result.errorCategory, null);
});

test('unexpected HTTP responses fail without following redirects or retaining response details', async () => {
  const captured = {};
  const result = await executeHealthCheck(makeMonitor(), {
    httpClient: fakeHttpClient(async () => ({ status: 302, data: 'secret response content' }), captured),
    resolveTarget: async () => target,
    clock: (() => {
      const values = [1_000, 1_250, 1_250];
      return () => values.shift();
    })(),
  });

  assert.equal(captured.config.maxRedirects, 0);
  assert.equal(result.outcome, 'failure');
  assert.equal(result.status, 'DOWN');
  assert.equal(result.statusCode, 302);
  assert.equal(result.errorCategory, 'unexpected_status');
  assert.equal(result.errorMessage.includes('secret'), false);
});

test('timeout and connection errors become fixed safe failure details', async (t) => {
  for (const [code, category] of [
    ['ETIMEDOUT', 'timeout'],
    ['ECONNRESET', 'connection_failure'],
  ]) {
    await t.test(code, async () => {
      const error = new Error('sensitive upstream URL and response details');
      error.code = code;
      const result = await executeHealthCheck(makeMonitor(), {
        httpClient: fakeHttpClient(async () => { throw error; }),
        resolveTarget: async () => target,
        clock: (() => {
          const values = [1_000, 1_200];
          return () => values.shift();
        })(),
      });
      assert.equal(result.outcome, 'failure');
      assert.equal(result.errorCategory, category);
      assert.equal(result.errorMessage.includes('sensitive'), false);
      assert.equal('stack' in result, false);
    });
  }
});

test('unsafe revalidated DNS prevents the outbound request', async () => {
  let requestCount = 0;
  const result = await executeHealthCheck(makeMonitor(), {
    httpClient: fakeHttpClient(async () => { requestCount += 1; return { status: 200 }; }),
    resolveTarget: async () => {
      throw new HttpError(422, 'UNSAFE_URL', 'A valid public HTTP or HTTPS URL is required.');
    },
    clock: (() => {
      const values = [1_000, 1_100];
      return () => values.shift();
    })(),
  });

  assert.equal(requestCount, 0);
  assert.equal(result.errorCategory, 'unsafe_destination');
  assert.equal(result.statusCode, null);
});

test('request finishes before a short transaction verifies the lease and persists the result', async () => {
  const order = [];
  let savedCheck;
  let monitorUpdate;
  const current = makeMonitor({ failureCount: 2, successCount: 0, isActive: true });
  const MonitorModel = {
    findOne(filter) {
      order.push('read-monitor');
      assert.equal(filter.checkLeaseToken, current.checkLeaseToken);
      const query = {
        select() { return query; },
        session() { return query; },
        lean: async () => current,
      };
      return query;
    },
    async updateOne(filter, update) {
      order.push('update-monitor');
      monitorUpdate = { filter, update };
      return { matchedCount: 1 };
    },
  };
  const HealthCheckModel = {
    async create(records) {
      order.push('insert-health-check');
      savedCheck = records[0];
    },
  };
  const result = await runHealthCheck(current, {
    httpClient: fakeHttpClient(async () => {
      order.push('http-request');
      return { status: 200 };
    }),
    resolveTarget: async () => target,
    clock: (() => {
      const values = [1_000, 1_100, 1_100];
      return () => values.shift();
    })(),
    MonitorModel,
    HealthCheckModel,
    startSession: async () => {
      order.push('start-session');
      return {
        async withTransaction(callback) {
          order.push('transaction-start');
          await callback();
          order.push('transaction-end');
        },
        async endSession() { order.push('end-session'); },
      };
    },
  });

  assert.ok(order.indexOf('http-request') < order.indexOf('start-session'));
  assert.ok(order.indexOf('http-request') < order.indexOf('transaction-start'));
  assert.equal(result.persisted, true);
  assert.equal(savedCheck.outcome, 'success');
  assert.equal(savedCheck.userId, current.userId);
  assert.equal(savedCheck.expiresAt.getTime() - savedCheck.checkedAt.getTime(), 30 * 24 * 60 * 60 * 1000);
  assert.equal(monitorUpdate.filter.checkLeaseToken, current.checkLeaseToken);
  assert.equal(monitorUpdate.update.$set.status, 'UP');
  assert.equal(monitorUpdate.update.$set.failureCount, 0);
  assert.equal(monitorUpdate.update.$set.successCount, 1);
  assert.equal(monitorUpdate.update.$set.nextCheckAt.getTime() - result.checkedAt.getTime(), 60_000);
  assert.equal(monitorUpdate.update.$set.checkLeaseToken, null);
  assert.equal(monitorUpdate.update.$set.leaseExpiresAt, null);
});

test('stale lease token does not persist a result or update the monitor', async () => {
  let writes = 0;
  const monitor = makeMonitor({ checkLeaseToken: 'old-lease' });
  const MonitorModel = {
    findOne() {
      const query = {
        select() { return query; },
        session() { return query; },
        lean: async () => null,
      };
      return query;
    },
    async updateOne() { writes += 1; return { matchedCount: 1 }; },
  };
  const HealthCheckModel = { async create() { writes += 1; } };
  const result = await runHealthCheck(monitor, {
    httpClient: fakeHttpClient(async () => ({ status: 200 })),
    resolveTarget: async () => target,
    MonitorModel,
    HealthCheckModel,
    startSession: async () => ({
      async withTransaction(callback) { await callback(); },
      async endSession() {},
    }),
  });

  assert.equal(result.persisted, false);
  assert.equal(writes, 0);
});
