import { expect, type Locator, type Page } from "@playwright/test";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const OWNER_EMAIL = "owner@example.com";
export const OWNER_PASSWORD = "Passw0rd!2026";

/* --------------------------------------------------------------------------
 * Mandatory TOTP MFA in E2E
 * --------------------------------------------------------------------------
 * There is no bypass: the seed owner enrols a real authenticator through the
 * real API in global-setup, and every signIn() enters a real TOTP code. The
 * shared secret lives in a temp file (like the credentials lock) because
 * global-setup runs once in the runner process while the tests run in workers. */

const OWNER_TOTP_FILE = path.join(os.tmpdir(), "qtt-e2e-owner-totp.txt");
const TOTP_PERIOD_MS = 30_000;

function base32Decode(input: string): Buffer {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of input.replace(/=+$/, "").toUpperCase()) {
    const idx = alphabet.indexOf(ch);
    if (idx < 0) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** RFC 6238 TOTP (sha1, 6 digits, 30s) — what every authenticator app produces. */
export function currentTotp(secret: string, now = Date.now()): string {
  const counter = Math.floor(now / TOTP_PERIOD_MS);
  const buf = Buffer.alloc(8);
  buf.writeUInt32BE(Math.floor(counter / 2 ** 32), 0);
  buf.writeUInt32BE(counter >>> 0, 4);
  const hmac = crypto.createHmac("sha1", base32Decode(secret)).update(buf).digest();
  const offset = hmac[hmac.length - 1]! & 0x0f;
  const code =
    (((hmac[offset]! & 0x7f) << 24) |
      (hmac[offset + 1]! << 16) |
      (hmac[offset + 2]! << 8) |
      hmac[offset + 3]!) %
    1_000_000;
  return String(code).padStart(6, "0");
}

/** `otpauth://totp/QuotetoTax:me@x.com?secret=JBSWY3DPEHPK3PXP...` → the secret. */
export function secretFromOtpauthUri(uri: string): string {
  return new URL(uri).searchParams.get("secret") ?? "";
}

export function writeOwnerTotpSecret(secret: string): string {
  fs.writeFileSync(OWNER_TOTP_FILE, secret.trim(), "utf8");
  return OWNER_TOTP_FILE;
}

export function readOwnerTotpSecret(): string {
  return fs.readFileSync(OWNER_TOTP_FILE, "utf8").trim();
}

export function ownerTotpFilePath(): string {
  return OWNER_TOTP_FILE;
}

/** Sleep until the next code window, never submitting a code that is about to
 *  expire mid-request (a boundary race otherwise looks like a wrong code). */
async function freshTotp(secret: string): Promise<string> {
  const msLeft = TOTP_PERIOD_MS - (Date.now() % TOTP_PERIOD_MS);
  if (msLeft < 3_000) await new Promise((r) => setTimeout(r, msLeft + 250));
  return currentTotp(secret);
}

/** Enter a TOTP code on /auth/two-factor and wait for the app. A rejected code
 *  (clock skew, window boundary) retries once with the next window. */
export async function completeTotpChallenge(page: Page): Promise<void> {
  const secret = readOwnerTotpSecret();
  await expect(page.locator("#mfa-code")).toBeVisible({ timeout: 30_000 });
  for (let attempt = 0; attempt < 3; attempt++) {
    await fillStable(page.locator("#mfa-code"), await freshTotp(secret));
    await page.getByRole("button", { name: "Verify", exact: true }).click();
    const landed = await page
      .waitForURL(/\/dashboard/, { timeout: 30_000 })
      .then(() => true)
      .catch(() => false);
    if (landed) return;
    await page.waitForTimeout(1_000);
  }
  throw new Error(
    `TOTP challenge did not pass (still at ${page.url()}). Ensure global-setup enrolled the owner.`,
  );
}

/** Cross-worker lock guarding the shared owner credentials. user-profile.spec
 *  changes the seed account's password mid-run (seed → temp → seed); until it
 *  restores the seed, every concurrent signIn() gets "Incorrect email or
 *  password." and stalls on /auth/signin — both RC3 failures in the baseline
 *  CI run overlapped a user-profile run to the second. Playwright has no
 *  built-in cross-worker mutex, so a file in the OS temp dir stands in. */
const OWNER_CREDENTIALS_LOCK = path.join(os.tmpdir(), "qtt-e2e-owner-credentials.lock");
/** user-profile.test.setTimeout is 480s (slow-engine slack + the restore-seed
 *  best-effort in its finally) — a lock older than that means its worker died
 *  without running finally, so treat it as abandoned. */
const LOCK_STALE_MS = 660_000;
/** Fail-open ceiling: never block a sign-in on a lock longer than this. */
const LOCK_WAIT_MS = 90_000;

/** Pid of the worker holding the lock, or null if free/stale. Clears stale
 *  locks as a side effect. */
function ownerLockHolder(): number | null {
  try {
    const lockPath = OWNER_CREDENTIALS_LOCK;
    if (Date.now() - fs.statSync(lockPath).mtimeMs > LOCK_STALE_MS) {
      fs.unlinkSync(lockPath);
      return null;
    }
    return parseInt(fs.readFileSync(lockPath, "utf8"), 10) || null;
  } catch {
    return null;
  }
}

/** Wait until no other worker is mid password-change. Bounded and fail-open:
 *  a broken lock must never wedge every sign-in in the run. */
async function waitForOwnerCredentials(): Promise<void> {
  const deadline = Date.now() + LOCK_WAIT_MS;
  for (;;) {
    const holder = ownerLockHolder();
    if (holder === null || holder === process.pid) return;
    if (Date.now() > deadline) return;
    await new Promise((r) => setTimeout(r, 250));
  }
}

/** Take the credentials lock around the password-change window. Returns the
 *  release function — always call it from a finally. Acquire is atomic
 *  (O_EXCL), so concurrent user-profile runs serialise against each other and
 *  sign-ins wait instead of racing the change. */
export async function acquireOwnerCredentials(): Promise<() => void> {
  const deadline = Date.now() + LOCK_WAIT_MS;
  for (;;) {
    try {
      const fd = fs.openSync(OWNER_CREDENTIALS_LOCK, "wx");
      fs.writeSync(fd, String(process.pid));
      fs.closeSync(fd);
      return () => {
        try {
          fs.unlinkSync(OWNER_CREDENTIALS_LOCK);
        } catch {
          /* already gone */
        }
      };
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
      ownerLockHolder(); // clears a stale lock so the next attempt can win
      // Fail-open, but with a no-op release: on timeout somebody else still
      // owns the lock and we must not unlink theirs.
      if (Date.now() > deadline) return () => {};
      await new Promise((r) => setTimeout(r, 250));
    }
  }
}

export function stamp() {
  return Date.now().toString(36);
}

/** Navigate and wait until the page's resources settle AND React has
 *  hydrated. The dev server streams SSR HTML before Turbopack has finished
 *  compiling the page's chunk; React hydration then lands long after the
 *  document loads, and controlled inputs reset anything filled before it.
 *  Waiting for network idle covers the chunk fetches; waiting for a React
 *  fiber on an interactive element covers hydration itself. */
export async function gotoStable(page: Page, path: string) {
  // A client-side navigation already in flight — most often the
  // router.refresh() a settings save fires — aborts this goto with
  // "interrupted by another navigation" (or NS_BINDING_ABORTED on Firefox).
  // Let the interrupting navigation land, then retry a bounded number of times.
  let attempt = 0;
  for (;;) {
    try {
      await page.goto(path);
      break;
    } catch (e) {
      if (++attempt >= 3) throw e;
      await page.waitForTimeout(750);
    }
  }
  // Bounded, not 60s: authenticated pages hold a permanent SSE stream open
  // (/api/events via useRealtimeSync), so networkidle may never fire there —
  // an uncapped wait used to burn the entire test budget on every
  // authenticated navigation. Short window still gives non-streaming pages
  // (auth/help) their quiescent settle; the hydration wait below is the
  // real correctness gate either way.
  await page.waitForLoadState("networkidle", { timeout: 3_000 }).catch(() => {});
  await page
    .waitForFunction(
      () =>
        // Whole-tree hydration signal: every interactive element carries a
        // React fiber once the tree is fully hydrated, so handlers can no
        // longer attach later and drop an input event.
        Array.from(document.querySelectorAll("input, button, select, a")).every((el) =>
          Object.getOwnPropertyNames(el).some((k) => k.startsWith("__react")),
        ),
      { timeout: 45_000 },
    )
    .catch(() => {});
}

/** Open a Settings section. Desktop renders section buttons; mobile renders
 *  the #settings-section <select> switcher instead (Settings.tsx lg:hidden).
 *  The whole nav only exists after the settings skeleton resolves
 *  (`/api/business` load), so wait for the loaded DOM first — otherwise a
 *  pre-load check finds no button, falls through to the select, and the select
 *  then appears CSS-hidden at desktop widths (element is not visible forever). */
export async function openSettingsSection(page: Page, label: string) {
  const sectionButton = page.getByRole("button", { name: label, exact: true });
  // The select is rendered in the loaded state at every viewport (visibility
  // is viewport-dependent, attachment is not) — toBeAttached is the load gate.
  await expect(page.locator("#settings-section")).toBeAttached();
  if (await sectionButton.isVisible()) {
    await sectionButton.click();
  } else {
    await page.locator("#settings-section").selectOption({ label });
  }
}

/** Navigate to the new-quotation editor and wait until the draft exists and
 *  the create→edit redirect has landed. QuoteEditor keeps the "Preparing…"
 *  spinner up until then (awaitingNavigation) because typing during the
 *  redirect is discarded by the route-segment remount — filling any earlier
 *  would target state that is about to be thrown away. */
export async function gotoNewQuote(page: Page) {
  await gotoStable(page, "/quotations/new");
  // 90s: the draft-creation POST + RSC redirect burned the previous 60s on
  // phone-flow's iphone-15 run (36322349784) and landed on retry only.
  await page.waitForURL((url) => !url.pathname.endsWith("/new"), { timeout: 90_000 });
  await expect(page.locator("#q-title")).toBeVisible({ timeout: 90_000 });
}

/** Fill a field, verifying the value survives a quiescent window. Slow engines
 *  (WebKit) can still be hydrating when fill() runs; React drops the input
 *  event and resets the controlled field to its initial state. First wait for
 *  the target element itself to be hydrated (React attaches its fiber during
 *  hydration, which wires up onChange), then fill, wait, and only trust the
 *  value if it still holds after the wait — otherwise retry. */
export async function fillStable(locator: Locator, value: string) {
  const sel = (locator as unknown as { selector?: string }).selector;
  if (typeof sel === "string") {
    await locator
      .page()
      .waitForFunction(
        (s) => {
          const el = document.querySelector(s.replace(/^css=/, ""));
          // Hydration is whole-tree and synchronous per root: when every
          // interactive element carries a React fiber, no onChange/onSubmit
          // can attach afterwards and lose a fill.
          return (
            !!el &&
            Object.getOwnPropertyNames(el).some((k) => k.startsWith("__react")) &&
            Array.from(document.querySelectorAll("input, button, select, a")).every((e) =>
              Object.getOwnPropertyNames(e).some((k) => k.startsWith("__react")),
            )
          );
        },
        sel,
        { timeout: 45_000 },
      )
      .catch(() => {});
  }
  for (let i = 0; i < 5; i++) {
    await locator.fill(value);
    if ((await locator.inputValue()) !== value) {
      await locator.page().waitForTimeout(400);
      continue;
    }
    await locator.page().waitForTimeout(400);
    if ((await locator.inputValue()) === value) return;
  }
  await expect(locator).toHaveValue(value);
}

/** Wait until the quotation editor's autosave has persisted a line item
 *  whose PATCH body contains `bodyMarker` (e.g. '"unitCostPence":5000').
 *  MoneyInput commits only on blur (inputs.tsx), so the final money field is
 *  still buffered when fill() returns — blur the focused element first, which
 *  starts the 900ms debounce, then wait for that flush's response. Without
 *  this, a fast status blitz (Mark as sent → Accept to job) can reach
 *  accept-to-job before the flush lands server-side, snapshotting a quotation
 *  with no persisted lines → a job with zero cost entries and no
 *  "Create invoice" button (RC4). Waiting on the response body marker (not
 *  the save-state text) also ignores any older in-flight PATCH whose success
 *  could mark the header "saved" without the money field in it. */
export async function awaitQuoteAutosave(page: Page, bodyMarker: string) {
  const saved = page.waitForResponse(
    (r) =>
      r.request().method() === "PATCH" &&
      /^\/api\/quotations\/[^/]+$/.test(new URL(r.url()).pathname) &&
      r.ok() &&
      (r.request().postData() ?? "").includes(bodyMarker),
    // 90s in CI: the 30s ceiling expired on the iphone-15 money-flow and
    // invoice-share runs (36322349784) while the PATCH was still queued
    // behind a stalled server, not because the marker never matched.
    { timeout: process.env.CI ? 90_000 : 30_000 },
  );
  // Commit whatever MoneyInput is still buffering (blur → onChange → patch).
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur?.());
  await saved;
}

export async function signIn(page: Page) {
  // If another worker is mid password-change on the shared owner account,
  // wait it out — otherwise the submit below is rejected as wrong-password
  // and the URL never leaves /auth/signin (the RC3 CI flake).
  await waitForOwnerCredentials();
  // Give every test its own client address so the per-IP sign-in lockout
  // (5 attempts / 15 min) and behavioural guard never bleed across tests.
  await page
    .context()
    .setExtraHTTPHeaders({ "x-forwarded-for": `10.10.0.${Math.floor(Math.random() * 250) + 1}` });
  // Dismiss the cookie banner for the whole session — it is a fixed bottom
  // overlay that would intercept pointer events on small screens.
  await page.addInitScript(() => {
    localStorage.setItem("qtt.cookie-banner-dismissed", "1");
  });
  await gotoStable(page, "/auth/signin");
  await fillStable(page.locator("#email"), OWNER_EMAIL);
  await fillStable(page.locator("#password"), OWNER_PASSWORD);
  // The wait above only holds as a snapshot: the page load and fills take a
  // few seconds, during which another worker can acquire the lock and flip
  // the shared password. Re-check immediately before each submit, and if we
  // still lost that race (server answered wrong-password), back off and try
  // again — the password-change window is ~25s, so a couple of retries ride
  // it out. Cap total attempts below the 5-per-15-min per-address lockout,
  // and never retry on anything other than the credential-rejection alert.
  for (let attempt = 0; ; attempt++) {
    await waitForOwnerCredentials();
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    // Two possible outcomes: the second-factor challenge (MFA is mandatory)
    // or straight through to the app. Anything else is a credential rejection.
    const leftSignin = await page
      .waitForURL(/\/auth\/two-factor|\/dashboard/, { timeout: 30_000 })
      .then(() => true)
      .catch(() => false);
    if (leftSignin) {
      if (/\/auth\/two-factor/.test(page.url())) await completeTotpChallenge(page);
      break;
    }
    const rejected = await page
      .getByText("Incorrect email or password.")
      .first()
      .isVisible()
      .catch(() => false);
    if (!rejected || attempt >= 3) break;
    await page.waitForTimeout(3_000);
  }
  await expect(page).toHaveURL(/\/dashboard/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
}

export async function expectNoHorizontalOverflow(page: Page) {
  const { scrollWidth, innerWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(
    scrollWidth,
    `horizontal overflow: scrollWidth ${scrollWidth} > innerWidth ${innerWidth}`,
  ).toBeLessThanOrEqual(innerWidth);
}

export async function expectTapTargets(page: Page) {
  const offenders = await page.evaluate(() => {
    const selectors = 'a, button, input, select, textarea, [role="button"], summary';
    const bad: string[] = [];
    for (const el of document.querySelectorAll(selectors)) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      // Visually-hidden (sr-only) elements: 1px stubs that carry focus for
      // styled controls (e.g. file pickers) — they are not touch surfaces.
      if (r.width < 4 && r.height < 4) continue;
      if (r.top >= window.innerHeight || r.bottom <= 0 || r.left >= window.innerWidth || r.right <= 0) continue;
      const cs = getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden") continue;
      if (cs.display === "inline") continue;
      if (
        el.tagName === "INPUT" &&
        (el.getAttribute("type") === "checkbox" || el.getAttribute("type") === "radio") &&
        el.closest("label")
      ) {
        continue;
      }
      const cls = typeof el.className === "string" ? el.className : "";
      const explicitlySized = /\b(size|h)-\d/.test(cls);
      const isControl =
        ["BUTTON", "INPUT", "SELECT", "TEXTAREA", "SUMMARY"].includes(el.tagName) ||
        el.getAttribute("role") === "button";
      if ((r.width < 44 || r.height < 44) && (isControl || explicitlySized)) {
        const label =
          el.getAttribute("aria-label") ||
          (el.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 40) ||
          el.tagName;
        bad.push(`${el.tagName} ${Math.round(r.width)}x${Math.round(r.height)}px ${label}`);
      }
    }
    return bad;
  });
  expect(offenders, `undersized tap targets: ${offenders.join("; ")}`).toEqual([]);
}