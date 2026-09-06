"use client";

import { useCallback, useEffect, useState } from "react";
import { errorMessage } from "@/lib/client-api";

interface UseAsyncDataOptions {
  /** When true, the fetcher is not called and loading/error are reset. */
  disabled?: boolean;
  /** Fallback error message when the fetcher throws a non-Error. */
  errorFallback?: string;
}

/**
 * Shared data-fetching hook. Replaces the cancelledRef + useState + useEffect
 * + try/catch + clientApi boilerplate repeated across 10+ components.
 *
 * @param fetcher  Async function that receives an AbortSignal and returns data.
 * @param deps     Dependency array — the fetcher re-runs when these change.
 * @param opts     Optional: disabled flag, custom error fallback.
 *
 * @returns { data, error, loading, refetch }
 *   - data:    The result (or null before first successful load).
 *   - error:   Error message string (or null).
 *   - loading: True while a fetch is in flight.
 *   - refetch: Call to manually re-trigger the fetcher.
 */
export function useAsyncData<T>(
  fetcher: (signal: AbortSignal) => Promise<T>,
  deps: unknown[],
  opts?: UseAsyncDataOptions,
) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!opts?.disabled);
  const [tick, setTick] = useState(0);

  // Stable refetch identity — increments a counter to re-trigger the effect.
  const refetch = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    if (opts?.disabled) return;

    const controller = new AbortController();
    let cancelled = false;

    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true);
    setError(null);

    void (async () => {
      try {
        const result = await fetcher(controller.signal);
        if (cancelled) return;
        setData(result);
        setError(null);
      } catch (e) {
        if (cancelled) return;
        if (controller.signal.aborted) return;
        setError(errorMessage(e, opts?.errorFallback ?? "Failed to load"));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick, ...deps]);

  return { data, error, loading, refetch, setData };
}
