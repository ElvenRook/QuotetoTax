import { defineConfig, devices } from "@playwright/test";

const BASE_URL = "http://localhost:3100";

export default defineConfig({
  testDir: "./tests/e2e",
  globalSetup: "./tests/e2e/global-setup.ts",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 2 : undefined,
  timeout: 60_000,
  expect: { timeout: 15_000 },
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
      DATABASE_URL:
        "postgresql://neondb_owner:npg_l3xiby5JAuLH@ep-rapid-waterfall-zapfciel-pooler.c-2.eu-west-2.aws.neon.tech/neondb?channel_binding=require&sslmode=require",
      BETTER_AUTH_SECRET: "e2e-only-secret-not-for-production-use-0123456789",
      APP_URL: BASE_URL,
      // Blank the Turnstile keys so the e2e server neither renders the widget
      // (client gates submit on a token it can't get in headless browsers) nor
      // verifies tokens server-side. CI never has a .env, so this only matters
      // locally where .env is loaded.
      NEXT_PUBLIC_TURNSTILE_SITE_KEY: "",
      TURNSTILE_SECRET_KEY: "",
      // Locally, the :3000 dev server holds `.next`, so the e2e dev server
      // builds into its own dist dir. In CI there is no :3000 conflict, and
      // the production build must use the default distDir that `next start`
      // serves, so NEXT_E2E_DIST is omitted.
      ...(process.env.CI ? {} : { NEXT_E2E_DIST: "1" }),
    },
  },
});