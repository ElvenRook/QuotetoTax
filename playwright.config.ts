import { defineConfig, devices } from "@playwright/test";
import { config as loadDotenv } from "dotenv";
import path from "node:path";

// Load .env before resolving webServer env. dotenv does NOT override
// already-set vars, so CI job env and any shell-set values still win.
// Next.js also loads .env when it spawns the webServer, but Next gives
// existing process env precedence over .env — so without this load the
// e2e BETTER_AUTH_SECRET below would be baked in as the process default.
//
// Path order mirrors Next.js's own precedence (.env.local wins over .env).
// The e2e setup script pushes + seeds TEST_DATABASE_URL (qtt_dev), so the
// runner and webServer must prefer that too — otherwise they hit the dev
// server's DATABASE_URL (qtt_dev_clean) while the schema push/seed went to a
// different database, and the developer's real data leaks into tests.
// BETTER_AUTH_SECRET is still loaded from the same files; TOTP secrets and
// OAuth tokens are encrypted with it, so it must match the value the setup
// script uses for the seed hash.
loadDotenv({
  path: [
    path.resolve(__dirname, ".env.local"),
    path.resolve(__dirname, ".env"),
  ],
});

const BASE_URL = "http://localhost:3100";

const E2E_AUTH_SECRET =
  "e2e-only-secret-not-for-production-use-0123456789";

// Local: inherit .env secret so seed-hashed passwords verify.
// CI: job may set e2e secret; fall back if neither is present.
const authSecret =
  process.env.BETTER_AUTH_SECRET || E2E_AUTH_SECRET;

const rawDatabaseUrl = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL;
if (!rawDatabaseUrl) {
  throw new Error(
    "DATABASE_URL is required for e2e (set it in .env or the CI job environment)."
  );
}
// Bypass Neon's pooler: it leaks session search_path across clients, which
// breaks Prisma's schema resolution (queries/DDL land in the wrong schema).
const databaseUrl = rawDatabaseUrl.includes("-pooler.")
  ? rawDatabaseUrl.replace("-pooler.", ".")
  : rawDatabaseUrl;
// globalSetup, a11y's newestPortalToken() and test helpers read DATABASE_URL
// straight from the process env — point them at the same database as the
// webServer (CI sets DATABASE_URL directly and has no TEST_DATABASE_URL).
process.env.DATABASE_URL = databaseUrl;

export default defineConfig({
  testDir: "./tests/e2e",
  globalSetup: "./tests/e2e/global-setup.ts",
  // Snapshot/restore the seed owner's enrolled authenticator around each run so
  // a local `npm run test:e2e` never invalidates the developer's Google
  // Authenticator entry (the dev server shares DATABASE_URL locally).
  globalTeardown: "./tests/e2e/global-teardown.ts",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 2 : undefined,
  // CI budgets absorb shared-Neon stalls, not healthy-path latency (a green
  // run resolves every wait in seconds; the ceiling only costs time when a
  // wait is already failing). Run 36322349784 burned the whole 45s/180s
  // budget on data fetches (tax-quarters timeline, /api/auth/change-password)
  // and on tests whose own 300s cap expired mid-journey, so both ceilings
  // move up one notch: 240s per test, 90s per assertion.
  timeout: process.env.CI ? 240_000 : 120_000,
  expect: { timeout: process.env.CI ? 90_000 : 15_000 },
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: BASE_URL,
    trace: "on-first-retry",
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "firefox", use: { ...devices["Desktop Firefox"] } },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
    { name: "pixel-7", use: { ...devices["Pixel 7"] } },
    { name: "galaxy-s8", use: { ...devices["Galaxy S8"] } },
    { name: "iphone-15", use: { ...devices["iPhone 15"] } },
  ],
  webServer: {
    command: process.env.CI ? "npm run start -- -p 3100" : "next dev -p 3100",
    url: BASE_URL,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
    env: {
      DATABASE_URL: databaseUrl,
      // Non-Prisma consumers (pg-boss) read DATABASE_URL_DIRECT directly —
      // same stripped URL so they never hit the pooler either.
      DATABASE_URL_DIRECT: databaseUrl,
      BETTER_AUTH_SECRET: authSecret,
      APP_URL: BASE_URL,
      // Blank the Turnstile keys so the e2e server neither renders the widget
      // (client gates submit on a token it can't get in headless browsers) nor
      // verifies tokens server-side. CI never has a .env, so this only matters
      // locally where .env is loaded.
      NEXT_PUBLIC_TURNSTILE_SITE_KEY: "",
      TURNSTILE_SECRET_KEY: "",
      // EMAIL_PROVIDER=e2e selects an in-process stub transport: signup/resend
      // flows see email as configured and send() succeeds with no network I/O,
      // so no real mail can ever leave the machine. Blank real credentials too
      // so a mis-set provider can't hit a live host.
      EMAIL_PROVIDER: "e2e",
      RESEND_API_KEY: "",
      EMAIL_USER: "",
      EMAIL_PASS: "",
      // Enable the offline service worker under the e2e server (the prod-only
      // RegisterSW gate otherwise skips it on the local `next dev` server).
      NEXT_PUBLIC_PWA_E2E: "1",
      // The E2E server must always exercise the real mandatory-MFA flow. The
      // local :3000 dev server may set DEV_MFA_BYPASS=1 in .env.local; an
      // explicit blank here wins over Next's .env loading (process env has
      // precedence), so the bypass can never leak into these runs.
      DEV_MFA_BYPASS: "",
      // Locally, the :3000 dev server holds `.next`, so the e2e dev server
      // builds into its own dist dir. In CI there is no :3000 conflict, and
      // the production build must use the default distDir that `next start`
      // serves, so NEXT_E2E_DIST is omitted.
      ...(process.env.CI ? {} : { NEXT_E2E_DIST: "1" }),
    },
  },
});
