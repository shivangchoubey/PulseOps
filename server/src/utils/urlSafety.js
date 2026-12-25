import { lookup as dnsLookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { HttpError } from './httpError.js';

const blockedHostnames = new Set([
  'metadata',
  'metadata.google.internal',
  'metadata.azure.internal',
  'instance-data.ec2.internal',
]);

function ipv4Octets(address) {
  return address.split('.').map(Number);
}

function isUnsafeIpv4(address) {
  const [a, b, c] = ipv4Octets(address);
  return a === 0 || a === 10 || a === 127 || a >= 224
    || (a === 100 && b >= 64 && b <= 127)
    || (a === 169 && b === 254)
    || (a === 172 && b >= 16 && b <= 31)
    || (a === 192 && (b === 168 || b === 0 || (b === 88 && c === 99)))
    || (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100)))
    || (a === 203 && b === 0 && c === 113)
    || a === 255;
}

function ipv6Groups(address) {
  const withoutZone = address.split('%')[0].toLowerCase();
  const halves = withoutZone.split('::');
  if (halves.length > 2) return null;
  const parseHalf = (half) => half ? half.split(':').filter(Boolean) : [];
  let left = parseHalf(halves[0]);
  let right = halves.length === 2 ? parseHalf(halves[1]) : [];

  const last = right.length ? right.at(-1) : left.at(-1);
  if (last?.includes('.')) {
    const bytes = ipv4Octets(last);
    if (bytes.length !== 4 || bytes.some((value) => !Number.isInteger(value) || value < 0 || value > 255)) return null;
    const mapped = [((bytes[0] << 8) | bytes[1]).toString(16), ((bytes[2] << 8) | bytes[3]).toString(16)];
    if (right.length) right = [...right.slice(0, -1), ...mapped];
    else left = [...left.slice(0, -1), ...mapped];
  }

  if (halves.length === 1) return left.length === 8 ? left.map((group) => Number.parseInt(group, 16)) : null;
  const missing = 8 - left.length - right.length;
  if (missing < 1) return null;
  return [...left, ...Array(missing).fill('0'), ...right].map((group) => Number.parseInt(group, 16));
}

function isUnsafeIpv6(address) {
  const groups = ipv6Groups(address);
  if (!groups || groups.some((group) => !Number.isInteger(group))) return true;
  const allZeroPrefix = groups.slice(0, 5).every((group) => group === 0);
  if (allZeroPrefix && groups[5] === 0xffff) {
    const mappedIpv4 = `${groups[6] >> 8}.${groups[6] & 255}.${groups[7] >> 8}.${groups[7] & 255}`;
    return isUnsafeIpv4(mappedIpv4);
  }
  const first = groups[0];
  const isGlobalUnicast = (first & 0xe000) === 0x2000;
  const isDocumentation = groups[0] === 0x2001 && groups[1] === 0x0db8;
  return !isGlobalUnicast || isDocumentation;
}

function isUnsafeAddress(address) {
  const family = isIP(address);
  if (family === 4) return isUnsafeIpv4(address);
  if (family === 6) return isUnsafeIpv6(address);
  return true;
}

export async function resolveSafeMonitorTarget(input, resolve = dnsLookup) {
  let url;
  try {
    url = new URL(input);
  } catch {
    throw new HttpError(422, 'UNSAFE_URL', 'A valid public HTTP or HTTPS URL is required.');
  }

  const hostname = url.hostname.toLowerCase().replace(/\.$/, '').replace(/^\[|\]$/g, '');
  const localName = hostname === 'localhost' || hostname.endsWith('.localhost')
    || hostname.endsWith('.local') || hostname.endsWith('.internal');
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password
    || localName || blockedHostnames.has(hostname) || (isIP(hostname) && isUnsafeAddress(hostname))) {
    throw new HttpError(422, 'UNSAFE_URL', 'A valid public HTTP or HTTPS URL is required.');
  }

  let addresses;
  try {
    addresses = await resolve(hostname, { all: true, verbatim: true });
  } catch {
    throw new HttpError(422, 'UNSAFE_URL', 'The monitor URL must resolve to a public address.');
  }
  if (!Array.isArray(addresses) || addresses.length === 0 || addresses.some(({ address }) => isUnsafeAddress(address))) {
    throw new HttpError(422, 'UNSAFE_URL', 'The monitor URL must resolve only to public addresses.');
  }

  return Object.freeze({
    url: url.toString(),
    hostname,
    addresses: Object.freeze(addresses.map(({ address, family }) => Object.freeze({ address, family }))),
  });
}

export async function validateMonitorUrl(input, resolve = dnsLookup) {
  const target = await resolveSafeMonitorTarget(input, resolve);
  return target.url;
}
