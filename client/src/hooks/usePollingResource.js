import { useCallback, useEffect, useRef, useState } from 'react';

const POLL_INTERVAL_MS = 5000;

export function usePollingResource(fetcher, initialValue, { intervalMs = POLL_INTERVAL_MS, enabled = true } = {}) {
  const [data, setData] = useState(initialValue);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const fetcherRef = useRef(fetcher);
  const requestRef = useRef(0);
  const inFlightRef = useRef(false);
  const mountedRef = useRef(true);
  fetcherRef.current = fetcher;

  const refresh = useCallback(async () => {
    if (!enabled || inFlightRef.current || document.visibilityState === 'hidden') return;
    inFlightRef.current = true;
    const requestId = ++requestRef.current;
    try {
      const next = await fetcherRef.current();
      if (mountedRef.current && requestId === requestRef.current) {
        setData(next);
        setError('');
      }
    } catch (nextError) {
      if (mountedRef.current && requestId === requestRef.current) setError(nextError.message || 'Could not refresh data.');
    } finally {
      inFlightRef.current = false;
      if (mountedRef.current && requestId === 1) setLoading(false);
    }
  }, [enabled]);

  useEffect(() => {
    mountedRef.current = true;
    if (!enabled) { setLoading(false); return () => { mountedRef.current = false; }; }
    refresh();
    const interval = window.setInterval(refresh, intervalMs);
    const onVisibilityChange = () => { if (document.visibilityState === 'visible') refresh(); };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      mountedRef.current = false;
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [enabled, intervalMs, refresh]);

  return { data, loading, error, refresh };
}
