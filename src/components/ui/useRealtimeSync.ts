"use client";

import { useEffect, useMemo, useRef } from "react";

interface RealtimeEvent {
  type: string;
  domain?: string;
  id?: string;
}

/**
 * Subscribes to the server-sent events stream via fetch() and calls `refetch`
 * when data-change events arrive. Auto-reconnects on error with exponential backoff.
 *
 * Uses fetch() + ReadableStream instead of EventSource to avoid CSP issues —
 * EventSource is governed by connect-src in a way that can conflict with
 * Turbopack's dev server response handling.
 *
 * @param refetch  The refetch function from useAsyncData or similar.
 * @param domains  Optional filter — only refetch for these domains (e.g. ["quotations", "invoices"]).
 *                 If omitted, refetches on every data-changed event.
 */
export function useRealtimeSync(
  refetch: () => void,
  domains?: string[],
) {
  const reconnectTimeout = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const backoff = useRef(1000);
  const abortRef = useRef<AbortController | null>(null);

  // Stable string key for the domains array so the effect doesn't re-run
  // when the caller passes a new array literal with the same contents.
  const domainsKey = useMemo(
    () => (domains && domains.length > 0 ? [...domains].sort().join(",") : ""),
    [domains],
  );

  useEffect(() => {
    let unmounted = false;

    // Parse the stable key back into an array for filtering
    const domainSet = domainsKey ? domainsKey.split(",") : [];

    async function connect() {
      if (unmounted) return;

      // Cancel any pending reconnect — we're connecting now
      if (reconnectTimeout.current) {
        clearTimeout(reconnectTimeout.current);
        reconnectTimeout.current = undefined;
      }

      const controller = new AbortController();
      abortRef.current = controller;

      try {
        // eslint-disable-next-line no-console
        console.log("[sse-client] connecting to /api/events via fetch...");
        const res = await fetch("/api/events", {
          signal: controller.signal,
          headers: { Accept: "text/event-stream" },
        });

        if (!res.ok) {
          // eslint-disable-next-line no-console
          console.log("[sse-client] non-OK status:", res.status);
          throw new Error(`SSE ${res.status}`);
        }

        if (!res.body) {
          throw new Error("SSE response has no body");
        }

        // eslint-disable-next-line no-console
        console.log("[sse-client] connected via fetch");
        backoff.current = 1000;

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });

          // SSE messages are separated by double newlines
          const messages = buffer.split("\n\n");
          buffer = messages.pop() ?? "";

          for (const raw of messages) {
            const trimmed = raw.trim();
            if (!trimmed || trimmed.startsWith(":")) continue; // skip empty or comments

            // Parse "data: {...}" lines
            const dataLine = trimmed.split("\n").find((l) => l.startsWith("data: "));
            if (!dataLine) continue;

            try {
              const event: RealtimeEvent = JSON.parse(dataLine.slice(6));
              // eslint-disable-next-line no-console
              console.log("[sse-client] received:", event.type, event.domain ?? "");
              if (event.type === "connected") continue;
              if (event.type === "data-changed") {
                if (domainSet.length === 0 || (event.domain && domainSet.includes(event.domain))) {
                  // eslint-disable-next-line no-console
                  console.log("[sse-client] refetching for domain:", event.domain);
                  refetch();
                }
              }
            } catch {
              // Malformed event — ignore
            }
          }
        }

        // Stream ended normally — reconnect
        // eslint-disable-next-line no-console
        console.log("[sse-client] stream ended, reconnecting...");
      } catch (err: unknown) {
        if (unmounted || (err instanceof DOMException && err.name === "AbortError")) {
          // eslint-disable-next-line no-console
          console.log("[sse-client] connection aborted (cleanup)");
          return;
        }
        // eslint-disable-next-line no-console
        console.log("[sse-client] error:", err instanceof Error ? err.message : err);
      }

      if (unmounted) return;

      // Exponential backoff: 1s, 2s, 4s, max 30s
      // eslint-disable-next-line no-console
      console.log("[sse-client] reconnecting in", backoff.current, "ms");
      reconnectTimeout.current = setTimeout(() => {
        backoff.current = Math.min(backoff.current * 2, 30_000);
        connect();
      }, backoff.current);
    }

    connect();

    // Force immediate reconnect when the user returns to the tab.
    // Mobile Chrome kills SSE connections when the tab is backgrounded;
    // this ensures we reconnect instantly instead of waiting for backoff.
    function onFocus() {
      if (unmounted) return;
      // eslint-disable-next-line no-console
      console.log("[sse-client] tab focused, forcing reconnect");
      abortRef.current?.abort();
      connect();
    }
    window.addEventListener("focus", onFocus);

    return () => {
      window.removeEventListener("focus", onFocus);
      unmounted = true;
      abortRef.current?.abort();
      if (reconnectTimeout.current) clearTimeout(reconnectTimeout.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refetch, domainsKey]);
}
