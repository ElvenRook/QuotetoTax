/* QuotetoTax service worker — v1 read-only offline cache (roadmap D.3).
 * Vanilla by design (no build step): cache/URL rules are mirrored from
 * src/lib/pwa.ts — keep the two in sync; tests/unit/pwa.test.ts guards the
 * TS copy, tests/e2e/pwa.spec.ts exercises this file end to end.
 *
 * Never caches: /auth, /api/auth, /portal, /offline, non-GET, cross-origin,
 * non-200, SSE streams (text/event-stream — intercepting an infinite stream
 * stalls the worker pipeline and every other fetch behind it hangs).
 *
 * Cache identity: runtime pages are cached ONLY under a signed-in user's
 * per-user cache (name derived from the user id the page posts in a SESSION
 * message). We never cache into a shared/anon bucket — on a shared machine
 * that could serve one user's pages to the next person before their own
 * SESSION lands. Signed-out users get no offline page caching in v1 (the
 * shell cache still holds /offline + icons). Switching users purges the
 * previous user's runtime cache. */

const VERSION = "v1";
const SHELL_CACHE = "qtt-shell-" + VERSION;
// Persists the signed-in user id across service-worker restarts. The browser
// terminates idle workers; on restart the OWNER_USER_ID global resets to null
// and, without this, the offline cache lookup would silently find nothing.
const SESSION_CACHE = "qtt-session-" + VERSION;
const SESSION_KEY = "/__qtt_session";
const OFFLINE_URL = "/offline";
const PRECACHE = [
  OFFLINE_URL,
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-maskable-512.png",
];

// Real user id that owns the current runtime cache (null = signed out / no
// SESSION received yet — nothing is cached in that state).
let OWNER_USER_ID = null;

const NEVER_CACHE_PREFIXES = ["/auth", "/api/auth", "/portal", "/offline"];

// Inline last-resort offline shell (used only if the /offline route was not
// precached — e.g. first install on a cold dev server). Deliberately plain.
const OFFLINE_FALLBACK_HTML =
  '<!doctype html><html lang="en-GB"><head><meta charset="utf-8">' +
  '<meta name="viewport" content="width=device-width,initial-scale=1">' +
  "<title>You're offline</title></head>" +
  '<body style="font-family:system-ui;display:grid;place-items:center;min-height:100vh;margin:0">' +
  "<main><h1>You're offline</h1><p>This page isn't cached yet. Reconnect and try again.</p>" +
  "</main></body></html>";

function isValidUserId(id) {
  return typeof id === "string" && /^[\w-]{1,64}$/.test(id);
}

// Per-user runtime cache name, or null when signed out / id invalid.
function runtimeCacheFor(userId) {
  if (!isValidUserId(userId)) return null;
  return "qtt-runtime-" + userId + "-" + VERSION;
}

// Current runtime cache name, or null when we must not cache.
function currentRuntimeCache() {
  return runtimeCacheFor(OWNER_USER_ID);
}

// Persist the owner id so a restarted worker can find the runtime cache
// again. Best-effort: a failed write must never break the SESSION handling.
function persistOwner(userId) {
  return caches
    .open(SESSION_CACHE)
    .then(function (cache) {
      return cache.put(SESSION_KEY, new Response(userId || "", { status: 200 }));
    })
    .catch(function () {});
}

// Restore the owner id after a worker restart (global state was reset). Once
// resolved, OWNER_USER_ID is set again so currentRuntimeCache() works. No-op
// when already known.
function restoreOwner() {
  if (OWNER_USER_ID !== null) return Promise.resolve();
  return caches
    .open(SESSION_CACHE)
    .then(function (cache) {
      return cache.match(SESSION_KEY);
    })
    .then(function (response) {
      if (!response) return null;
      return response.text().then(function (text) {
        if (isValidUserId(text)) OWNER_USER_ID = text;
        return OWNER_USER_ID;
      });
    })
    .catch(function () {
      return null;
    });
}

function isCacheable(method, url, status, response) {
  if (method !== "GET" || status !== 200) return false;
  if (url.origin !== self.location.origin) return false;
  var ct = (response.headers.get("content-type") || "").toLowerCase();
  if (ct.indexOf("text/event-stream") !== -1) return false;
  var path = url.pathname;
  for (var i = 0; i < NEVER_CACHE_PREFIXES.length; i++) {
    var p = NEVER_CACHE_PREFIXES[i];
    if (path === p || path.indexOf(p + "/") === 0) return false;
  }
  return true;
}

// Best-effort precache: a single failed URL (cold dev server, transient 5xx)
// must never abort the whole install and get the registration discarded.
function precacheAll(cache) {
  return Promise.all(
    PRECACHE.map(function (url) {
      return fetch(url, { credentials: "same-origin" })
        .then(function (response) {
          if (response && response.ok) return cache.put(url, response);
        })
        .catch(function () {
          /* skip this asset */
        });
    }),
  );
}

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then(precacheAll)
      .then(function () {
        return self.skipWaiting();
      }),
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches
      .keys()
      .then(function (keys) {
        // Purge only qtt-* caches from OLDER SW versions (name doesn't end in
        // the current VERSION). Keep the shell cache and any live per-user
        // runtime caches for this version — they are cleaned up on SESSION
        // user-switch, not here.
        var suffix = "-" + VERSION;
        return Promise.all(
          keys
            .filter(function (key) {
              return (
                key.indexOf("qtt-") === 0 &&
                key !== SHELL_CACHE &&
                key.slice(-suffix.length) !== suffix
              );
            })
            .map(function (key) {
              return caches.delete(key);
            }),
        );
      })
      .then(function () {
        return self.clients.claim();
      }),
  );
});

self.addEventListener("message", function (event) {
  var data = event.data;
  if (!data || data.type !== "SESSION") return;
  var prevOwner = OWNER_USER_ID;
  OWNER_USER_ID = isValidUserId(data.userId) ? data.userId : null;
  persistOwner(OWNER_USER_ID);
  // Purge the previous user's runtime cache on a user switch (shared machine).
  if (prevOwner && prevOwner !== OWNER_USER_ID) {
    var prevCache = runtimeCacheFor(prevOwner);
    if (prevCache) caches.delete(prevCache);
  }
  // Materialise the (possibly empty) runtime cache immediately so the page /
  // tests can await its existence as a "SESSION landed" signal before the
  // first post-sign-in navigation — otherwise that document races the async
  // SESSION post and isn't cached.
  var own = currentRuntimeCache();
  if (own) caches.open(own);
});

self.addEventListener("fetch", function (event) {
  var request = event.request;
  if (request.method !== "GET") return;
  // SSE/streams (/api/events realtime sync) must bypass the SW entirely:
  // intercepting an infinite stream stalls the worker's response pipeline
  // and every other fetch behind it hangs.
  var accept = (request.headers.get("accept") || "").toLowerCase();
  if (accept.indexOf("text/event-stream") !== -1) return;
  var url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    // Restore the owner after a worker restart before touching the runtime
    // cache — otherwise a restarted worker (global reset to null) would find
    // no cache and serve nothing offline.
    restoreOwner()
      .then(function () {
        return fetch(request)
          .then(function (response) {
            // Cache only into the signed-in user's private runtime cache. No
            // SESSION yet (or signed out) => no page caching (see header note).
            var target = currentRuntimeCache();
            if (target && isCacheable(request.method, url, response.status, response)) {
              var copy = response.clone();
              caches.open(target).then(function (cache) {
                cache.put(request, copy);
              });
            }
            return response;
          })
          .catch(function () {
            // Offline / network error. Serve from the signed-in user's own cache
            // first (never another user's), then the shell, then the inline
            // fallback. We deliberately do NOT call caches.match() globally here:
            // that would search every cache including other users' runtime caches
            // and the shared shell, which could leak cross-user data.
            var own = currentRuntimeCache();
            var lookup = own
              ? caches.open(own).then(function (cache) {
                  return cache.match(request, { ignoreSearch: true });
                })
              : Promise.resolve(null);
            return lookup.then(function (hit) {
              if (hit) return hit;
              if (request.mode === "navigate") {
                return caches.match(OFFLINE_URL, { cacheName: SHELL_CACHE }).then(function (fallback) {
                  if (fallback) return fallback;
                  return new Response(OFFLINE_FALLBACK_HTML, {
                    status: 503,
                    headers: { "Content-Type": "text/html; charset=utf-8" },
                  });
                });
              }
              return Response.error();
            });
          });
      }),
  );
});
