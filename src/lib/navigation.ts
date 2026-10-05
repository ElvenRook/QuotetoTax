/**
 * Full-document navigation — bypasses the client router so no SPA state or
 * bfcache form data survives the transition. Sign-out uses this: the next
 * page load is a fresh document, and the sign-in form can clear any
 * credentials the browser silently autofills (`?signedOut=1`).
 *
 * Exported as a module so tests can mock it (jsdom's `window.location` is
 * unforgeable — `vi.spyOn(location, "assign")` throws).
 */
export function hardNavigate(path: string): void {
  window.location.assign(path);
}
