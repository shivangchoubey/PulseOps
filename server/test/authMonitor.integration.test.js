import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import dotenv from 'dotenv';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import test from 'node:test';
import { createApp } from '../src/app.js';
import { authenticate } from '../src/middleware/authenticate.js';
import { HealthCheck } from '../src/models/HealthCheck.js';
import { Incident } from '../src/models/Incident.js';
import { Monitor } from '../src/models/Monitor.js';
import { User } from '../src/models/User.js';
import { loginSchema, registerSchema } from '../src/validators/authValidator.js';

dotenv.config();

const testUri = process.env.MONGODB_TEST_URI;
const runDatabaseIntegration = process.env.npm_lifecycle_event === 'test:integration';
function inspectTestUri(uri) {
  const result = {
    present: typeof uri === 'string' && uri.trim().length > 0,
    databaseNameIsPulseopsTest: false,
    syntacticallyValid: false,
  };
  if (!result.present) return result;

  try {
    const parsed = new URL(uri);
    const databaseName = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
    result.syntacticallyValid = ['mongodb:', 'mongodb+srv:'].includes(parsed.protocol)
      && Boolean(parsed.hostname)
      && databaseName.length > 0;
    result.databaseNameIsPulseopsTest = result.syntacticallyValid && databaseName === 'pulseops_test';
  } catch {
    // The summary intentionally omits parser errors, which can contain URI details.
  }
  return result;
}

const testUriDiagnostic = inspectTestUri(testUri);
function jsonRequestOptions(body, headers = {}) {
  return {
    headers: { ...headers, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  };
}

function getMongoConnectionErrorCategory(error) {
  const pending = [error];
  const visited = new Set();
  const safeCodes = [];
  const safeNames = [];

  while (pending.length && visited.size < 30) {
    const current = pending.shift();
    if (!current || typeof current !== 'object' || visited.has(current)) continue;
    visited.add(current);

    if (typeof current.name === 'string' && /^[A-Za-z][A-Za-z0-9]{0,60}$/.test(current.name)) {
      safeNames.push(current.name);
    }
    if ((typeof current.code === 'string' && /^[A-Z0-9_]{1,60}$/.test(current.code))
      || (Number.isInteger(current.code) && current.code >= 0 && current.code <= 99999)) {
      safeCodes.push(current.code);
    }

    for (const key of ['cause', 'reason', 'error', 'originalError']) {
      if (current[key] && typeof current[key] === 'object') pending.push(current[key]);
    }
    if (current.servers instanceof Map) {
      for (const server of current.servers.values()) {
        if (server?.error) pending.push(server.error);
        if (server?.description?.error) pending.push(server.description.error);
      }
    }
  }

  const code = safeCodes.find((value) => typeof value === 'string');
  const name = safeNames.find((value) => /Mongo|Network|Timeout|DNS|TLS|SSL/i.test(value)) || safeNames[0] || 'UnknownError';
  let category = 'mongodb_connection_failure';
  if (['ENOTFOUND', 'EAI_AGAIN', 'ESERVFAIL'].includes(code)) category = 'dns_resolution_failure';
  else if (code === 'ECONNREFUSED') category = 'connection_refused';
  else if (['ETIMEOUT', 'ETIMEDOUT'].includes(code) || /ServerSelection|Timeout/i.test(name)) category = 'timeout';
  else if (code && /TLS|SSL|CERT/.test(code) || /TLS|SSL/i.test(name)) category = 'tls_failure';
  else if (safeCodes.some((value) => value === 18 || value === 8000)) category = 'authentication_or_authorization_failure';

  return { category, errorName: name, errorCode: code || null };
}

const config = {
  PORT: 0,
  CORS_ORIGIN: 'http://localhost:5173',
  JWT_SECRET: 'integration-only-secret-with-at-least-32-characters',
};

test('MONGODB_TEST_URI diagnostic (value redacted)', () => {
  console.info('MONGODB_TEST_URI diagnostic', testUriDiagnostic);
});

test('JSON request helper puts content type in headers and preserves auth headers', () => {
  const options = jsonRequestOptions({ name: 'Pulse Test' }, { authorization: 'Bearer test-token' });
  assert.deepEqual(options.headers, {
    authorization: 'Bearer test-token',
    'content-type': 'application/json',
  });
  assert.equal(options.body, '{"name":"Pulse Test"}');
});

test('registration trims name and normalizes email', () => {
  const result = registerSchema.parse({ name: ' Pulse User ', email: 'USER@EXAMPLE.COM', password: 'a-good-password-123' });
  assert.equal(result.name, 'Pulse User');
  assert.equal(result.email, 'user@example.com');
  assert.equal(registerSchema.safeParse({
    name: 'Pulse Test',
    email: 'pulse-123-abc@example.test',
    password: 'test-password-123',
  }).success, true);
});

test('auth schemas reject unknown fields and bcrypt-oversized passwords', () => {
  assert.equal(registerSchema.safeParse({
    name: 'Pulse User', email: 'user@example.com', password: 'x'.repeat(73),
  }).success, false);
  assert.equal(loginSchema.safeParse({
    email: 'user@example.com', password: 'a-good-password-123', passwordHash: 'must-not-be-accepted',
  }).success, false);
});

test('authentication middleware rejects missing, invalid and wrong-secret bearer tokens', () => {
  const secret = config.JWT_SECRET;
  const wrongSecretToken = jwt.sign({}, 'another-secret-with-more-than-32-characters', {
    subject: '507f1f77bcf86cd799439011', algorithm: 'HS256',
  });
  for (const authorization of [undefined, 'Bearer not-a-token', `Bearer ${wrongSecretToken}`]) {
    let received;
    authenticate(config)({ get: () => authorization }, {}, (error) => { received = error; });
    assert.equal(received.statusCode, 401);
    assert.equal(received.code, 'UNAUTHENTICATED');
  }
  assert.ok(secret.length >= 32);
});

test('authentication middleware accepts a valid HS256 token and sets userId', () => {
  const token = jwt.sign({}, config.JWT_SECRET, {
    subject: '507f1f77bcf86cd799439011', expiresIn: '1h', algorithm: 'HS256',
  });
  const req = { get: () => `Bearer ${token}` };
  let nextCalled = false;
  authenticate(config)(req, {}, (error) => {
    assert.equal(error, undefined);
    nextCalled = true;
  });
  assert.equal(nextCalled, true);
  assert.equal(req.userId, '507f1f77bcf86cd799439011');
});

test('protected monitor routes reject requests without a token before database access', async () => {
  const server = createServer(createApp({ ...config, MONGODB_URI: undefined }));
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/monitors`);
    assert.equal(response.status, 401);
    assert.equal((await response.json()).error.code, 'UNAUTHENTICATED');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('authentication and owner-scoped monitor CRUD integration', {
  skip: !runDatabaseIntegration
    ? 'Run with npm run test:integration to enable database integration'
    : false,
}, async () => {
  assert.equal(testUriDiagnostic.present, true, 'MONGODB_TEST_URI must be configured for integration tests');
  assert.equal(testUriDiagnostic.syntacticallyValid, true, 'MONGODB_TEST_URI must be a syntactically valid MongoDB URI');
  assert.equal(testUriDiagnostic.databaseNameIsPulseopsTest, true, 'MONGODB_TEST_URI must target the isolated pulseops_test database');

  try {
    await mongoose.connect(testUri, { serverSelectionTimeoutMS: 5000 });
  } catch (error) {
    console.error('MongoDB integration connection category', getMongoConnectionErrorCategory(error));
    throw new Error('Could not connect to the configured test MongoDB URI; connection details were redacted.');
  }
  const server = createServer(createApp(config));
  const createdUserIds = [];
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const request = (path, options = {}) => fetch(`${baseUrl}${path}`, options);
  try {
    const suffix = randomUUID();
    const firstEmail = `pulse-${suffix}@example.test`;
    const secondEmail = `other-${suffix}@example.test`;
    const register = (email) => {
      const body = { name: 'Pulse Test', email, password: 'test-password-123' };
      return request('/api/auth/register', {
        method: 'POST',
        ...jsonRequestOptions(body),
      });
    };

    const firstRegistration = await register(firstEmail);
    const firstRegistrationBody = await firstRegistration.json();
    const safeRegistrationError = firstRegistrationBody?.error
      ? JSON.stringify({ code: firstRegistrationBody.error.code, message: firstRegistrationBody.error.message })
      : 'Registration response did not include an error object.';
    assert.equal(firstRegistration.status, 201, safeRegistrationError);
    const firstAccount = firstRegistrationBody;
    assert.ok(firstAccount.token);
    assert.equal('passwordHash' in firstAccount.user, false);
    createdUserIds.push(firstAccount.user.id);

    assert.equal((await register(firstEmail)).status, 409);
    assert.equal((await request('/api/auth/login', {
      method: 'POST',
      ...jsonRequestOptions({ email: firstEmail, password: 'wrong-password-123' }),
    })).status, 401);

    const loginResponse = await request('/api/auth/login', {
      method: 'POST',
      ...jsonRequestOptions({ email: firstEmail.toUpperCase(), password: 'test-password-123' }),
    });
    assert.equal(loginResponse.status, 200);
    const login = await loginResponse.json();
    assert.equal('passwordHash' in login.user, false);
    assert.equal((await request('/api/auth/me')).status, 401);
    const auth = { authorization: `Bearer ${login.token}` };
    const meResponse = await request('/api/auth/me', { headers: auth });
    assert.equal(meResponse.status, 200);
    assert.equal('passwordHash' in (await meResponse.json()).user, false);

    const secondResponse = await register(secondEmail);
    assert.equal(secondResponse.status, 201);
    const secondAccount = await secondResponse.json();
    createdUserIds.push(secondAccount.user.id);
    const otherAuth = { authorization: `Bearer ${secondAccount.token}` };

    const createMonitor = (tier) => request('/api/monitors', {
      method: 'POST',
      ...jsonRequestOptions({
        name: `Test ${tier} monitor`,
        url: 'http://93.184.216.34/health',
        type: 'api',
        provider: 'render',
        tier,
        expectedStatusCodes: [200, 204],
      }, auth),
    });
    const freeResponse = await createMonitor('free');
    assert.equal(freeResponse.status, 201);
    const free = (await freeResponse.json()).monitor;
    assert.equal(free.policy.intervalSeconds, 300);
    assert.equal(free.method, 'GET');
    const freeDetail = await request(`/api/monitors/${free.id}`, { headers: auth });
    assert.equal(freeDetail.status, 200);
    assert.equal((await freeDetail.json()).monitor.id, free.id);
    const paidResponse = await createMonitor('paid');
    assert.equal(paidResponse.status, 201);
    const paid = (await paidResponse.json()).monitor;
    assert.equal(paid.policy.intervalSeconds, 60);
    assert.equal((await request(`/api/monitors/${free.id}`, { headers: otherAuth })).status, 404);
    assert.equal((await request(`/api/monitors/${free.id}`, {
      method: 'PATCH', ...jsonRequestOptions({ name: 'stolen' }, otherAuth),
    })).status, 404);

    const listResponse = await request('/api/monitors', { headers: auth });
    assert.equal(listResponse.status, 200);
    assert.equal((await listResponse.json()).monitors.length, 2);

    const historyRecord = await HealthCheck.create({
      monitorId: free.id,
      userId: firstAccount.user.id,
      checkedAt: new Date(),
      outcome: 'success',
      status: 'UP',
      responseTimeMs: 125,
      statusCode: 200,
      expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    });
    const historyResponse = await request(`/api/monitors/${free.id}/checks?limit=10`, { headers: auth });
    assert.equal(historyResponse.status, 200);
    assert.equal((await historyResponse.json()).healthChecks[0]._id, historyRecord.id);
    assert.equal((await request(`/api/monitors/${free.id}/checks`, { headers: otherAuth })).status, 404);

    const incident = await Incident.create({
      monitorId: free.id,
      userId: firstAccount.user.id,
      title: 'Monitor is unavailable',
      status: 'OPEN',
      failureCategory: 'timeout',
      failureReason: 'The target request timed out.',
      openedAt: new Date(),
    });
    const incidentList = await request('/api/incidents?status=OPEN&page=1&limit=10', { headers: auth });
    assert.equal(incidentList.status, 200);
    assert.equal((await incidentList.json()).incidents[0]._id, incident.id);
    assert.equal((await request(`/api/incidents/${incident.id}`, { headers: otherAuth })).status, 404);
    assert.equal((await request(`/api/monitors/${free.id}/incidents`, { headers: auth })).status, 200);
    assert.equal((await request('/api/incidents?status=INVALID', { headers: auth })).status, 400);
    const intervalOverrideResponse = await request('/api/monitors', {
      method: 'POST',
      ...jsonRequestOptions({ name: 'not allowed', url: 'http://93.184.216.34', type: 'website', provider: 'other', tier: 'free', intervalSeconds: 1 }, auth),
    });
    assert.equal(intervalOverrideResponse.status, 400);

    const updateResponse = await request(`/api/monitors/${free.id}`, {
      method: 'PATCH', ...jsonRequestOptions({ name: 'Renamed free monitor', tier: 'paid' }, auth),
    });
    assert.equal(updateResponse.status, 200);
    const updated = (await updateResponse.json()).monitor;
    assert.equal(updated.name, 'Renamed free monitor');
    assert.equal(updated.policy.intervalSeconds, 60);
    const pauseResponse = await request(`/api/monitors/${free.id}/pause`, { method: 'POST', headers: auth });
    assert.equal(pauseResponse.status, 200);
    assert.equal((await pauseResponse.json()).monitor.status, 'PAUSED');
    const resumeResponse = await request(`/api/monitors/${free.id}/resume`, { method: 'POST', headers: auth });
    assert.equal(resumeResponse.status, 200);
    assert.equal((await resumeResponse.json()).monitor.status, 'UNKNOWN');
    assert.equal((await request(`/api/monitors/${paid.id}`, { method: 'DELETE', headers: otherAuth })).status, 404);
    assert.equal((await request(`/api/monitors/${paid.id}`, { method: 'DELETE', headers: auth })).status, 204);
    assert.equal((await request(`/api/monitors/${paid.id}`, { headers: auth })).status, 404);

    assert.equal((await request(`/api/monitors/${free.id}`, { method: 'DELETE', headers: auth })).status, 204);
    assert.equal(await HealthCheck.countDocuments({ monitorId: free.id }), 0);
  } finally {
    if (createdUserIds.length) {
      await HealthCheck.deleteMany({ userId: { $in: createdUserIds } });
      await Incident.deleteMany({ userId: { $in: createdUserIds } });
      await Monitor.deleteMany({ userId: { $in: createdUserIds } });
      await User.deleteMany({ _id: { $in: createdUserIds } });
    }
    await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
  }
});
