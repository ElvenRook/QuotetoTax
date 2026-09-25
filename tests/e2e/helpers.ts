import { expect, type Locator, type Page } from "@playwright/test";

export const OWNER_EMAIL = "owner@example.com";
export const OWNER_PASSWORD = "Passw0rd!2026";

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
  await page.goto(path);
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
 *  the #settings-section <select> switcher instead (Settings.tsx lg:hidden),
 *  so pick whichever control exists at the current viewport. */
export async function openSettingsSection(page: Page, label: string) {
  const sectionButton = page.getByRole("button", { name: label, exact: true });
  if (await sectionButton.isVisible()) {
    await sectionButton.click();
  } else {
    await page.locator("#settings-section").selectOption({ label });
  }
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

export async function signIn(page: Page) {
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
  await page.getByRole("button", { name: "Sign in" }).click();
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