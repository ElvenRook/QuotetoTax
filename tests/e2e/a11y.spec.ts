import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { expectNoHorizontalOverflow, gotoStable, signIn, gotoNewQuote, stamp } from "./helpers";
import { APP_SCREENS } from "./screens";

/**
 * WCAG 2.2 Level AA regression guard. Scans key routes with axe-core using
 * the WCAG 2.1/2.2 A + AA rule tags and fails on any `critical` or `serious`
 * violation. `moderate`/`minor` findings (and `heading-order`, a best-practice
 * rule) are tracked in docs/accessibility-plan.md rather than gating CI.
 *
 * Theme coverage: every app route is scanned in BOTH light and dark mode
 * (localStorage `theme` + `colorScheme`). The client portal is largely
 * light-only, so its routes are scanned once (light).
 *
 * Run standalone: `npm run test:a11y` (chromium only).
 * Runs as part of `npm run test:e2e` across every project.
 */

const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const THEMES = ["light", "dark"] as const;
type Theme = (typeof THEMES)[number];

async function scanPage(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(WCAG_TAGS)
    // SC 2.5.3 Label in Name (the voice-control criterion) is tagged
    // `wcag21a` + `experimental` — axe disables experimental rules by
    // default even when their tags match, so enable it explicitly.
    // Impact is `serious`, so violations gate like the rest.
    .options({ rules: { "label-content-name-mismatch": { enabled: true } } })
    .analyze();
  return results.violations.filter((v) => v.impact === "critical" || v.impact === "serious");
}

function formatViolations(violations: Awaited<ReturnType<typeof scanPage>>) {
  return violations.map((v) => ({
    id: v.id,
    impact: v.impact,
    help: v.help,
    nodes: v.nodes.slice(0, 3).map((n) => n.target.join(" ")),
  }));
}

/** next-themes applies the `dark` class on hydration from localStorage (set in
 *  beforeEach before any navigation), but a slow engine can still be mid-apply
 *  when the scan runs — assert-or-force keeps the axe result deterministic and
 *  mirrors the manual axe-scan tooling. */
async function ensureTheme(page: Page, theme: Theme) {
  const dark = theme === "dark";
  await page
    .waitForFunction(
      (wantDark) => document.documentElement.classList.contains("dark") === wantDark,
      dark,
      { timeout: 10_000 },
    )
    .catch(() => {});
  await page.evaluate((wantDark) => {
    document.documentElement.classList.toggle("dark", wantDark);
    localStorage.setItem("theme", wantDark ? "dark" : "light");
  }, dark);
}

async function expectNoSeriousViolations(page: Page, theme: Theme) {
  await ensureTheme(page, theme);
  expect(formatViolations(await scanPage(page)), "axe critical/serious violations").toEqual([]);
}

/** The e2e EMAIL_PROVIDER=e2e stub only console.logs magic links — read the
 *  token row straight from the shared DB instead. Strips the pooled host the
 *  same way playwright.config.ts does for the webServer env. */
async function newestPortalToken(email: string): Promise<string> {
  const { createPrismaClient } = await import("../../src/server/prisma-client");
  // undefined → createPrismaClient falls back to the DATABASE_URL env var
  // (dotenv-loaded by playwright.config.ts).
  const url = process.env.DATABASE_URL?.replace("-pooler.", ".");
  const db = createPrismaClient(url);
  try {
    const row = await db.clientPortalToken.findFirst({
      where: { email },
      orderBy: { createdAt: "desc" },
    });
    expect(row, `ClientPortalToken row for ${email}`).not.toBeNull();
    return row!.token;
  } finally {
    await db.$disconnect();
  }
}

test.describe("Accessibility (axe, WCAG 2.2 AA)", () => {
  for (const theme of THEMES) {
    test.describe(`${theme} theme`, () => {
      test.use({ colorScheme: theme });

      test.beforeEach(async ({ page }) => {
        await page.addInitScript((t) => {
          localStorage.setItem("theme", t);
          localStorage.setItem("qtt.cookie-banner-dismissed", "1");
        }, theme);
      });

      test("sign-in page", async ({ page }) => {
        test.setTimeout(60_000);
        await gotoStable(page, "/auth/signin");
        await expect(page.locator("#email")).toBeVisible();
        await expectNoSeriousViolations(page, theme);
      });

      // The second-factor challenge is reachable while signed out (password
      // sign-in creates no session — the challenge rides a short-lived
      // two_factor cookie), so it scans like any other public auth screen.
      test("two-factor challenge page", async ({ page }) => {
        test.setTimeout(60_000);
        await gotoStable(page, "/auth/two-factor");
        await expect(page.locator("#mfa-code")).toBeVisible();
        await expectNoSeriousViolations(page, theme);
      });

      // Public legal / docs pages — no auth, static content, scanned in both themes.
      const publicRoutes: readonly string[] = [
        "/terms",
        "/privacy",
        "/cookies",
        "/accessibility",
        "/legal",
        "/legal/dpa",
        "/legal/governance",
        "/legal/security",
        "/legal/incident-response",
        "/legal/breach",
        "/docs/api",
      ];

      test("public legal and docs routes", async ({ page }) => {
        test.setTimeout(240_000);
        await page.addInitScript(() => {
          localStorage.setItem("qtt.cookie-banner-dismissed", "1");
        });
        for (const route of publicRoutes) {
          await gotoStable(page, route);
          await expect(page.getByRole("heading", { level: 1 }), `h1 on ${route}`).toBeVisible();
          await expectNoSeriousViolations(page, theme);
        }
      });

      // High-traffic signed-in routes from the shared responsive list. Quotation
      // editor, invoice editor, share pages and the credit-note picker are
      // setup-heavy and keep their own dedicated tests below.
      const signedInRoutes: readonly string[] = [
        "/dashboard",
        "/quotations",
        "/invoices",
        "/clients",
        "/workers",
        "/calendar",
        "/expenses",
        "/mileage",
        "/jobs",
        "/time-tracking",
        "/bank-imports",
        "/receipts",
        "/certificates",
        "/purchase-orders",
        "/suppliers",
        "/self-assessment",
        "/cis",
        "/vat",
        "/settings",
        "/settings/email",
        "/settings/security",
        "/dashboard/tax-quarters",
      ].filter((r) => (APP_SCREENS as readonly string[]).includes(r));

      test.describe("signed-in routes", () => {
        test.beforeEach(async ({ page }) => {
          await signIn(page);
        });

        test("quotation editor", async ({ page }) => {
          test.setTimeout(120_000);
          await gotoNewQuote(page);
          await expectNoSeriousViolations(page, theme);
        });

        test("invoice editor", async ({ page }) => {
          test.setTimeout(90_000);
          await gotoStable(page, "/invoices/new");
          await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
          await expectNoSeriousViolations(page, theme);
        });

        test("workers/new", async ({ page }) => {
          test.setTimeout(90_000);
          await gotoStable(page, "/workers/new");
          await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
          await expectNoSeriousViolations(page, theme);
        });

        test("recurring-invoices", async ({ page }) => {
          test.setTimeout(90_000);
          await gotoStable(page, "/recurring-invoices");
          await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
          await expectNoSeriousViolations(page, theme);
        });

        test("credit note picker", async ({ page }) => {
          test.setTimeout(90_000);
          await gotoStable(page, "/credit-notes/new");
          await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
          await expectNoSeriousViolations(page, theme);
        });

        test("signed-in route list", async ({ page }) => {
          test.setTimeout(600_000);
          for (const route of signedInRoutes) {
            await gotoStable(page, route);
            await expectNoSeriousViolations(page, theme);
          }
        });

        test("public share page", async ({ page }) => {
          test.setTimeout(120_000);
          await gotoNewQuote(page);
          const quoteId = new URL(page.url()).pathname.split("/").pop()!;
          const shareRes = await page.request.post(`/api/quotations/${quoteId}/share`);
          expect(shareRes.ok()).toBe(true);
          const shareBody = await shareRes.json();
          const shareUrl = new URL(shareBody.data.share.url, "http://localhost:3100").href;
          await gotoStable(page, shareUrl);
          await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
          await expectNoSeriousViolations(page, theme);
        });

        test("public invoice share page", async ({ page }) => {
          test.setTimeout(180_000);
          const s = stamp();
          const clientRes = await page.request.post("/api/clients", {
            data: { name: `A11y share invoice ${s}`, email: `a11y-share-${s}@example.test` },
          });
          expect(clientRes.ok(), await clientRes.text()).toBe(true);
          const clientId = (await clientRes.json()).data.client.id;

          const invoiceRes = await page.request.post("/api/invoices", {
            data: {
              clientId,
              title: `A11y share invoice ${s}`,
              lineItems: [{ description: "A11y scan works", quantity: 1, unitCostPence: 25_000 }],
            },
          });
          expect(invoiceRes.ok(), await invoiceRes.text()).toBe(true);
          const invoiceId = (await invoiceRes.json()).data.invoice.id;
          const sendRes = await page.request.post(`/api/invoices/${invoiceId}/status`, {
            data: { status: "SENT", issuedAt: new Date().toISOString().slice(0, 10) },
          });
          expect(sendRes.ok(), await sendRes.text()).toBe(true);

          const shareRes = await page.request.post(`/api/invoices/${invoiceId}/share`);
          expect(shareRes.ok(), await shareRes.text()).toBe(true);
          const shareUrl = new URL((await shareRes.json()).data.share.url, "http://localhost:3100").href;

          await gotoStable(page, shareUrl);
          await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
          await expectNoSeriousViolations(page, theme);
        });

        test("public variation share page", async ({ page }) => {
          test.setTimeout(180_000);
          await gotoNewQuote(page);
          const quoteId = new URL(page.url()).pathname.split("/").pop()!;

          // Variations hang off JobCosting — build the accepted-quote → job path
          // via API (startDate is required before acceptance-to-job).
          const startRes = await page.request.patch(`/api/quotations/${quoteId}`, {
            data: { fields: { startDate: "2026-10-26" } },
          });
          expect(startRes.ok(), await startRes.text()).toBe(true);
          for (const status of ["SENT", "ACCEPTED"] as const) {
            const statusRes = await page.request.post(`/api/quotations/${quoteId}/status`, {
              data: { status },
            });
            expect(statusRes.ok(), await statusRes.text()).toBe(true);
          }
          const jobRes = await page.request.post(`/api/quotations/${quoteId}/accept-to-job`);
          expect(jobRes.ok(), await jobRes.text()).toBe(true);
          const jobId = (await jobRes.json()).data.job.id;

          const variationRes = await page.request.post(`/api/jobs/${jobId}/variations`, {
            data: { title: `A11y variation ${stamp()}`, amountPence: 10_000 },
          });
          expect(variationRes.ok(), await variationRes.text()).toBe(true);
          const variationId = (await variationRes.json()).data.variation.id;

          const sendRes = await page.request.post(
            `/api/jobs/${jobId}/variations/${variationId}/send`,
          );
          expect(sendRes.ok(), await sendRes.text()).toBe(true);
          const shareUrl = new URL((await sendRes.json()).data.url, "http://localhost:3100").href;

          await gotoStable(page, shareUrl);
          await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
          await expectNoSeriousViolations(page, theme);
        });
      });
    });
  }

  // The client portal is consumer-facing (EAA scope) but largely light-only —
  // scanned once, no dark pass.
  test.describe("portal (EAA, light-only)", () => {
    test("portal login page", async ({ page }) => {
      test.setTimeout(60_000);
      await gotoStable(page, "/portal/login");
      await expect(page.locator("#email")).toBeVisible();
      await expectNoSeriousViolations(page, "light");
    });

    test("signed-in portal pages", async ({ page }) => {
      test.setTimeout(240_000);
      await signIn(page);

      // Set up a portal-enabled client with a SENT quote + SENT invoice so the
      // portal lists render rows, not just empty states.
      const s = stamp();
      const email = `a11y-portal-${s}@example.test`;
      const clientRes = await page.request.post("/api/clients", {
        data: { name: `A11y Portal ${s}`, email, portalEnabled: true },
      });
      expect(clientRes.ok(), await clientRes.text()).toBe(true);
      const clientId = (await clientRes.json()).data.client.id;

      const quoteRes = await page.request.post("/api/quotations", {
        data: { clientId, title: `A11y portal quote ${s}` },
      });
      expect(quoteRes.ok(), await quoteRes.text()).toBe(true);
      const quoteId = (await quoteRes.json()).data.quote.id;
      const quoteSendRes = await page.request.post(`/api/quotations/${quoteId}/status`, {
        data: { status: "SENT" },
      });
      expect(quoteSendRes.ok(), await quoteSendRes.text()).toBe(true);

      const invoiceRes = await page.request.post("/api/invoices", {
        data: {
          clientId,
          title: `A11y portal invoice ${s}`,
          lineItems: [{ description: "A11y scan works", quantity: 1, unitCostPence: 10_000 }],
        },
      });
      expect(invoiceRes.ok(), await invoiceRes.text()).toBe(true);
      const invoiceId = (await invoiceRes.json()).data.invoice.id;
      const invoiceSendRes = await page.request.post(`/api/invoices/${invoiceId}/status`, {
        data: { status: "SENT", issuedAt: new Date().toISOString().slice(0, 10) },
      });
      expect(invoiceSendRes.ok(), await invoiceSendRes.text()).toBe(true);

      // Request a magic link (own IP bucket — the route is 5 req / 15 min / IP).
      const linkRes = await page.request.post("/api/portal/auth/request-link", {
        data: { email },
        headers: { "x-forwarded-for": `10.11.0.${Math.floor(Math.random() * 250) + 1}` },
      });
      expect(linkRes.ok(), await linkRes.text()).toBe(true);
      const token = await newestPortalToken(email);

      // The verify page POSTs the token, sets the portal session cookie and
      // client-redirects to /portal (VerifyHandler → router.replace).
      await gotoStable(page, `/portal/verify?token=${encodeURIComponent(token)}`);
      await page.waitForURL(/\/portal\/?$/, { timeout: 30_000 });

      await gotoStable(page, "/portal");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expectNoSeriousViolations(page, "light");

      await gotoStable(page, "/portal/quotes");
      await expectNoSeriousViolations(page, "light");
      await gotoStable(page, `/portal/quotes/${quoteId}`);
      await expectNoSeriousViolations(page, "light");

      await gotoStable(page, "/portal/invoices");
      await expectNoSeriousViolations(page, "light");
      await gotoStable(page, `/portal/invoices/${invoiceId}`);
      await expectNoSeriousViolations(page, "light");

      await gotoStable(page, "/portal/jobs");
      await expectNoSeriousViolations(page, "light");
    });
  });

  // WCAG 1.4.12 (Text Spacing): user style overrides (bookmarklet/user stylesheet)
  // must not clip content or drop controls. Injects the technique's canonical
  // overrides with !important and asserts the page still reflows and renders.
  test.describe("WCAG 1.4.12 text spacing", () => {
    const TEXT_SPACING_CSS = `
      :where(p, li, dt, dd, label, legend, figcaption, blockquote, h1, h2, h3, h4, h5, h6) {
        line-height: 1.5 !important;
        letter-spacing: 0.12em !important;
        word-spacing: 0.16em !important;
      }
      :where(p, li, dt, dd) { margin-block: 2em !important; }
    `;

    test("key routes survive user text-spacing overrides", async ({ page }) => {
      test.setTimeout(120_000);

      // Public sign-in first (signed-in visits redirect away from /auth/signin).
      await page.addInitScript(() => {
        localStorage.setItem("qtt.cookie-banner-dismissed", "1");
      });
      await gotoStable(page, "/auth/signin");
      await expect(page.locator("#email")).toBeVisible();
      await page.addStyleTag({ content: TEXT_SPACING_CSS });
      await page.waitForTimeout(400);
      await expectNoHorizontalOverflow(page);
      // The auth layout renders a marketing h1 alongside the card h1 — scope by name.
      await expect(page.getByRole("heading", { name: "Sign in", level: 1 })).toBeVisible();
      await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeVisible();

      await signIn(page);
      for (const route of ["/dashboard", "/clients", "/settings"]) {
        await gotoStable(page, route);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await page.addStyleTag({ content: TEXT_SPACING_CSS });
        await page.waitForTimeout(400);
        await expectNoHorizontalOverflow(page);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      }
    });
  });
});
