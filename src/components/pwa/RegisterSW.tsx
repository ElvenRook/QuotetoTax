"use client";

import { useEffect } from "react";

/**
 * Registers the offline service worker (production only) and scopes its
 * runtime cache to the signed-in user: the SW never caches /auth, /api/auth
 * or /portal, and a SESSION message switches (and purges) cache identity so
 * a shared machine can't serve one user's pages to another.
 *
 * See src/lib/pwa.ts for the cache rules and public/sw.js for the worker.
 */
export function RegisterSW() {
  useEffect(() => {
    // Prod only by default — a dev-server SW caches Turbopack payloads and
    // causes stale-module pain. The e2e webServer (dev locally, start in CI)
    // sets NEXT_PUBLIC_PWA_E2E=1 so the offline suite can exercise the SW.
    const enabled =
      process.env.NODE_ENV === "production" || process.env.NEXT_PUBLIC_PWA_E2E === "1";
    if (!enabled) return;
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
    if (!window.isSecureContext) return;

    let cancelled = false;
    let postedUserId: string | null | undefined;

    const postSession = async () => {
      let userId: string | null = null;
      try {
        const res = await fetch("/api/auth/get-session", { credentials: "same-origin" });
        if (res.ok) {
          const json = (await res.json()) as { user?: { id?: string } };
          userId = json?.user?.id ?? null;
        }
      } catch {
        // Offline or signed out — nothing to cache (shell only).
      }
      if (cancelled) return;
      // Only (re)post when the identity actually changed. Sign-in is often a
      // client-side navigation, so the root layout never remounts and this
      // effect won't re-run — focus/online/retry handlers below re-invoke this
      // to pick up the session after auth completes.
      if (userId === postedUserId) return;
      postedUserId = userId;
      const target = navigator.serviceWorker.controller;
      target?.postMessage({ type: "SESSION", userId });
    };

    navigator.serviceWorker
      .register("/sw.js")
      .then(() => {
        if (cancelled) return;
        void postSession();
        // Re-check when the tab regains focus / comes online (covers the
        // client-side sign-in navigation that happens while uncontrolled).
        window.addEventListener("focus", () => void postSession());
        window.addEventListener("online", () => void postSession());
        navigator.serviceWorker.addEventListener("controllerchange", () => {
          void postSession();
        });
        // Retry briefly while signed out: auth may complete a moment after
        // mount (client-side redirect), and we must post SESSION then.
        let attempts = 0;
        const retry = window.setInterval(() => {
          if (cancelled || postedUserId || ++attempts > 15) {
            window.clearInterval(retry);
            return;
          }
          void postSession();
        }, 1_000);
      })
      .catch(() => {
        // Registration failure must never break the app — offline just won't work.
      });

    return () => {
      cancelled = true;
    };
  }, []);

  return null;
}
