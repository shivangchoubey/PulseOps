const POLICY_VERSION = '1.0.0';
const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_DEGRADED_THRESHOLD_MS = 3_000;

const providerOverrides = Object.freeze({
  render: Object.freeze({}),
  vercel: Object.freeze({}),
  railway: Object.freeze({}),
  other: Object.freeze({}),
});

export function getMonitoringPolicy(provider, tier) {
  const intervalSeconds = providerOverrides[provider]?.[tier]
    ?? (tier === 'free' ? 300 : 60);

  return Object.freeze({
    intervalSeconds,
    timeoutMs: DEFAULT_TIMEOUT_MS,
    degradedThresholdMs: DEFAULT_DEGRADED_THRESHOLD_MS,
    policyVersion: POLICY_VERSION,
  });
}
