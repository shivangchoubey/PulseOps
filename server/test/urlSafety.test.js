import assert from 'node:assert/strict';
import test from 'node:test';
import { validateMonitorUrl } from '../src/utils/urlSafety.js';

const publicDns = async () => [{ address: '93.184.216.34', family: 4 }];

test('accepts an HTTP URL only when DNS resolves publicly', async () => {
  assert.equal(await validateMonitorUrl('https://example.com/health', publicDns), 'https://example.com/health');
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
    'http://169.254.169.254/',
    'http://[::1]/',
    'http://[fe80::1]/',
    'http://[fd00::1]/',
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
