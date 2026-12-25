import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveSafeMonitorTarget, validateMonitorUrl } from '../src/utils/urlSafety.js';

const publicDns = async () => [{ address: '93.184.216.34', family: 4 }];

test('accepts an HTTP URL only when DNS resolves publicly', async () => {
  assert.equal(await validateMonitorUrl('https://example.com/health', publicDns), 'https://example.com/health');
});

test('returns the exact validated IPv4 and IPv6 DNS answers for connection pinning', async () => {
  const addresses = [
    { address: '93.184.216.34', family: 4 },
    { address: '2606:4700:4700::1111', family: 6 },
  ];
  const target = await resolveSafeMonitorTarget('https://example.com/health', async () => addresses);
  assert.equal(target.hostname, 'example.com');
  assert.equal(target.url, 'https://example.com/health');
  assert.deepEqual(target.addresses, addresses);
  assert.equal(Object.isFrozen(target), true);
  assert.equal(Object.isFrozen(target.addresses), true);
});

test('rejects non-HTTP schemes, credentials and local hostnames', async () => {
  for (const url of [
    'file:///etc/passwd',
    'https://user:password@example.com/',
    'http://localhost/',
    'http://service.local/',
    'http://metadata.google.internal/',
  ]) {
    await assert.rejects(validateMonitorUrl(url, publicDns), { code: 'UNSAFE_URL' });
  }
});

test('rejects private, loopback, link-local and cloud metadata IP literals', async () => {
  for (const url of [
    'http://127.0.0.1/',
    'http://10.0.0.2/',
    'http://172.20.1.2/',
    'http://192.168.1.2/',
    'http://192.0.0.42/',
    'http://192.88.99.1/',
    'http://169.254.169.254/',
    'http://[::1]/',
    'http://[fe80::1]/',
    'http://[fd00::1]/',
    'http://[::ffff:127.0.0.1]/',
    'http://[2001:db8::1]/',
  ]) {
    await assert.rejects(validateMonitorUrl(url, publicDns), { code: 'UNSAFE_URL' });
  }
});

test('rejects DNS results that include private or link-local addresses', async () => {
  await assert.rejects(validateMonitorUrl('https://mixed.example', async () => [
    { address: '93.184.216.34', family: 4 },
    { address: '10.1.2.3', family: 4 },
  ]), { code: 'UNSAFE_URL' });
  await assert.rejects(validateMonitorUrl('https://private.example', async () => [
    { address: '169.254.10.2', family: 4 },
  ]), { code: 'UNSAFE_URL' });
});

test('rejects DNS lookup failures and empty answers', async () => {
  await assert.rejects(validateMonitorUrl('https://unknown.example', async () => { throw new Error('dns'); }), {
    code: 'UNSAFE_URL',
  });
  await assert.rejects(validateMonitorUrl('https://empty.example', async () => []), { code: 'UNSAFE_URL' });
});
