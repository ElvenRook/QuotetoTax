"use client";

import { useEffect } from "react";

interface UseRefreshOnFocusOptions {
  /** Poll interval in ms. Omit or 0 to disable polling. */
  pollMs?: number;
}

/**
 * Calls `refetch` whenever the window regains focus (pageshow + focus)
 * and optionally on a fixed interval.
 *
 * Designed to pair with `useAsyncData` — pass its `refetch` function.
 */
export function useRefreshOnFocus(
  refetch: () => void,
  opts?: UseRefreshOnFocusOptions,
) {
  useEffect(() => {
    const onRefresh = () => refetch();

    window.addEventListener("pageshow", onRefresh);
    window.addEventListener("focus", onRefresh);

    let interval: ReturnType<typeof setInterval> | undefined;
    if (opts?.pollMs && opts.pollMs > 0) {
      interval = setInterval(onRefresh, opts.pollMs);
    }

    return () => {
      window.removeEventListener("pageshow", onRefresh);
      window.removeEventListener("focus", onRefresh);
      if (interval) clearInterval(interval);
    };
  }, [refetch, opts?.pollMs]);
}
