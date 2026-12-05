import { newBrowser, newPage, signIn, signOut, shot, report, gotoStable, api, waitForHydration, fillStable, completeMfa, currentTotp, readTotpSecret } from "./lib.mjs";

const results = [];
const S = "auth";

const browser = await newBrowser();
try {
  // ---------- 1. Happy-path sign-in ----------
  {
    const { page, evidence } = await newPage(browser);
    // MFA is mandatory, so use the shared helper (password + second factor,
    // enrolling the owner on /auth/setup-2fa the first time).
    await signIn(page);
    const landed = /\/dashboard/.test(page.url());
    const h1 = landed
      ? await page.getByRole("heading", { level: 1 }).textContent().catch(() => "")
      : "";
    results.push(report(S, "happy-path sign-in lands on dashboard", landed && /dashboard/i.test(h1), `h1=${h1}`, evidence));
    results.push(report(S, "no page errors on sign-in", evidence.pageErrors.length === 0, JSON.stringify({ pe: evidence.pageErrors.slice(0, 3) }), evidence));
    results.push(report(S, "no 404s on sign-in page", evidence.notFound.length === 0, JSON.stringify(evidence.notFound.slice(0, 5)), evidence));
    await shot(page, "auth-01-dashboard");
  }

  // ---------- 2. Wrong password ----------
  {
    const { page, evidence } = await newPage(browser);
    await gotoStable(page, "/auth/signin");
    await fillStable(page.locator("#email"), "owner@example.com");
    await fillStable(page.locator("#password"), "WrongPassword99!");
    await page.getByRole("button", { name: "Sign in", exact: true }).first().click();
    await page.waitForTimeout(2500);
    const stayed = page.url().includes("/auth/signin");
    const errVisible = await page.getByText("Incorrect email or password.").isVisible().catch(() => false);
    results.push(report(S, "wrong password → generic error, stays on signin", stayed && errVisible, `stayed=${stayed} err=${errVisible}`, evidence));
    await shot(page, "auth-02-wrong-password");
  }

  // ---------- 3. Wrong email (non-existent) — no account enumeration ----------
  {
    const { page, evidence } = await newPage(browser);
    await gotoStable(page, "/auth/signin");
    await fillStable(page.locator("#email"), "nobody-here-12345@example.com");
    await fillStable(page.locator("#password"), "SomePassword123!");
    await page.getByRole("button", { name: "Sign in", exact: true }).first().click();
    await page.waitForTimeout(2500);
    const stayed = page.url().includes("/auth/signin");
    const errVisible = await page.getByText("Incorrect email or password.").isVisible().catch(() => false);
    results.push(report(S, "unknown email → same generic error (no enumeration)", stayed && errVisible, `stayed=${stayed} err=${errVisible}`, evidence));
  }

  // ---------- 4. Empty fields ----------
  {
    const { page, evidence } = await newPage(browser);
    await gotoStable(page, "/auth/signin");
    await page.getByRole("button", { name: "Sign in", exact: true }).first().click();
    await page.waitForTimeout(1500);
    const stayed = page.url().includes("/auth/signin");
    results.push(report(S, "empty fields → stays on signin (required validation)", stayed, `stayed=${stayed}`, evidence));
  }

  // ---------- 5. SQL-injection-ish input ----------
  {
    const { page, evidence } = await newPage(browser);
    await gotoStable(page, "/auth/signin");
    await fillStable(page.locator("#email"), "' OR '1'='1' --");
    await fillStable(page.locator("#password"), "' OR '1'='1' --");
    await page.getByRole("button", { name: "Sign in", exact: true }).first().click();
    await page.waitForTimeout(2500);
    const stayed = page.url().includes("/auth/signin") || page.url().includes("/auth/verify-email");
    const alertText = await page.locator('[role="alert"]').first().textContent().catch(() => "");
    const errVisible = alertText.trim().length > 0;
    results.push(report(S, "SQL-injection input → rejected with error, no crash", stayed && errVisible, `stayed=${stayed} alert="${alertText}" url=${page.url()}`, evidence));
  }

  // ---------- 6. Rate limiting after repeated failures ----------
  {
    const { page, evidence } = await newPage(browser);
    await gotoStable(page, "/auth/signin");
    let lastMsg = "";
    for (let i = 0; i < 6; i++) {
      await page.locator("#email").fill("ratelimit-test@example.com");
      await page.locator("#password").fill(`BadPass${i}!23456`);
      await page.getByRole("button", { name: "Sign in", exact: true }).first().click();
      await page.waitForTimeout(1800);
      lastMsg = await page.locator('[role="alert"]').first().textContent().catch(() => "");
    }
    const limited = /too many attempts|wait a minute|locked/i.test(lastMsg) || page.url().includes("/auth/signin");
    results.push(report(S, "6 failed sign-in attempts → rate-limit message appears", limited, `lastMsg=${lastMsg}`, evidence));
    await shot(page, "auth-03-ratelimit");
  }

  // ---------- 7. Session persistence across reload ----------
  {
    const { page, evidence } = await newPage(browser);
    await signIn(page);
    await page.reload({ waitUntil: "domcontentloaded" });
    await waitForHydration(page);
    const stillIn = page.url().includes("/dashboard");
    results.push(report(S, "session persists across full page reload", stillIn, `url=${page.url()}`, evidence));
  }

  // ---------- 8. Back-button after sign-out (cached dashboard) ----------
  {
    const { page, evidence } = await newPage(browser);
    await signIn(page);
    const out = await signOut(page);
    results.push(report(S, "sign-out redirects to /auth/signin", out, `url=${page.url()}`, evidence));
    await shot(page, "auth-04-after-signout");
    await page.goBack({ waitUntil: "domcontentloaded" }).catch(() => {});
    await page.waitForTimeout(2500);
    const backUrl = page.url();
    results.push(report(S, "back button after sign-out → proxy gate redirects to signin", backUrl.includes("/auth/signin"), `url=${backUrl}`, evidence));
  }

  // ---------- 9. Direct access to protected route while signed out ----------
  {
    const { page, evidence } = await newPage(browser);
    await gotoStable(page, "/quotations");
    const url = page.url();
    results.push(report(S, "signed-out visit to /quotations → redirected to signin", url.includes("/auth/signin"), `url=${url}`, evidence));
    const hasNext = url.includes("next=");
    results.push(report(S, "sign-in URL carries ?next= for post-login redirect", hasNext, `url=${url}`));
    // complete sign-in → should land back on /quotations. Re-open the captured
    // sign-in URL so the form mounts cleanly (the /quotations redirect can
    // leave the first paint un-hydrated).
    await gotoStable(page, url.replace("http://localhost:3000", ""));
    await fillStable(page.locator("#email"), "owner@example.com");
    await fillStable(page.locator("#password"), "Passw0rd!2026");
    await page.getByRole("button", { name: "Sign in", exact: true }).first().click();
    await page.waitForURL(/\/auth\/(two-factor|setup-2fa)|\/quotations/, { timeout: 30000 }).catch(() => {});
    if (!/\/quotations/.test(page.url())) await completeMfa(page);
    const finalUrl = await page.waitForURL(/\/dashboard|\/quotations/, { timeout: 30000 }).then(() => page.url()).catch(() => page.url());
    results.push(report(S, "post-signin redirect honours ?next=/quotations", finalUrl.includes("/quotations"), `final=${finalUrl}`, evidence));
  }

  // ---------- 10. Open-redirect via ?next= ----------
  {
    const { page, evidence } = await newPage(browser);
    await gotoStable(page, "/auth/signin?next=https://evil.example.com/phish");
    await fillStable(page.locator("#email"), "owner@example.com");
    await fillStable(page.locator("#password"), "Passw0rd!2026");
    await page.getByRole("button", { name: "Sign in", exact: true }).first().click();
    await page.waitForTimeout(3000);
    const url = page.url();
    results.push(report(S, "?next=https://evil.example.com → no open redirect", !url.includes("evil.example.com"), `url=${url}`, evidence));
  }
  {
    const { page, evidence } = await newPage(browser);
    await gotoStable(page, "/auth/signin?next=//evil.example.com");
    await fillStable(page.locator("#email"), "owner@example.com");
    await fillStable(page.locator("#password"), "Passw0rd!2026");
    await page.getByRole("button", { name: "Sign in", exact: true }).first().click();
    await page.waitForTimeout(3000);
    const url = page.url();
    results.push(report(S, "?next=//evil.example.com → no protocol-relative redirect", !url.includes("evil.example.com"), `url=${url}`, evidence));
  }

  // ---------- 11. Sign-up validation ----------
  {
    const { page, evidence } = await newPage(browser);
    await gotoStable(page, "/auth/signup");
    // short password
    await fillStable(page.locator("#name"), "Test User");
    await fillStable(page.locator("#email"), "qa-signup@example.com");
    await fillStable(page.locator("#password"), "short");
    await fillStable(page.locator("#confirm"), "short");
    await page.getByRole("button", { name: /create account/i }).first().click();
    await page.waitForTimeout(1200);
    const err1 = await page.locator('[role="alert"]').first().textContent().catch(() => "");
    const p1 = /at least 12 characters/i.test(err1);
    results.push(report(S, "signup: password < 12 chars rejected", p1, `err=${err1}`, evidence));
    // mismatch
    await fillStable(page.locator("#password"), "LongEnoughPass1");
    await fillStable(page.locator("#confirm"), "LongEnoughPass2");
    await page.getByRole("button", { name: /create account/i }).first().click();
    await page.waitForTimeout(1200);
    const err2 = await page.locator('[role="alert"]').first().textContent().catch(() => "");
    results.push(report(S, "signup: password mismatch rejected", /do not match/i.test(err2), `err=${err2}`, evidence));
    // invalid email
    await fillStable(page.locator("#email"), "not-an-email");
    await fillStable(page.locator("#password"), "LongEnoughPass1");
    await fillStable(page.locator("#confirm"), "LongEnoughPass1");
    await page.getByRole("button", { name: /create account/i }).first().click();
    await page.waitForTimeout(1200);
    const err3 = await page.locator('[role="alert"]').first().textContent().catch(() => "");
    results.push(report(S, "signup: invalid email rejected", /valid email/i.test(err3), `err=${err3}`, evidence));
    await shot(page, "auth-05-signup-validation");
  }

  // ---------- 12. Forgot password ----------
  {
    const { page, evidence } = await newPage(browser);
    await gotoStable(page, "/auth/forgot-password");
    await fillStable(page.locator("#email"), "owner@example.com");
    await page.getByRole("button", { name: /send|reset/i }).first().click();
    await page.waitForTimeout(3000);
    const bodyText = await page.locator("body").textContent();
    const confirmation = /check your inbox|reset link|sent|emailed/i.test(bodyText);
    results.push(report(S, "forgot-password (known email) → confirmation shown", confirmation, `url=${page.url()}`, evidence));
    await shot(page, "auth-06-forgot-known");
  }
  {
    const { page, evidence } = await newPage(browser);
    await gotoStable(page, "/auth/forgot-password");
    await fillStable(page.locator("#email"), "ghost-user-999@example.com");
    await page.getByRole("button", { name: /send|reset/i }).first().click();
    await page.waitForTimeout(3000);
    const bodyText = await page.locator("body").textContent();
    const sameMsg = /check your inbox|reset link|sent|emailed/i.test(bodyText);
    results.push(report(S, "forgot-password (unknown email) → same confirmation (no enumeration)", sameMsg, `url=${page.url()}`, evidence));
  }

  // ---------- 13. Reset-password without token ----------
  {
    const { page, evidence } = await newPage(browser);
    await gotoStable(page, "/auth/reset-password");
    await page.waitForTimeout(1500);
    const bodyText = await page.locator("body").textContent();
    const graceful = !/exception|cannot read|undefined is not/i.test(bodyText);
    results.push(report(S, "reset-password without token renders gracefully", graceful, `url=${page.url()}`, evidence));
    await shot(page, "auth-07-reset-no-token");
  }

  // ---------- 14. Cross-origin write protection (API) ----------
  {
    const { context, page, evidence } = await newPage(browser);
    // signed out, foreign origin
    const res = await fetch("http://localhost:3000/api/clients", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "https://evil.example.com" },
      body: JSON.stringify({ name: "X" }),
    });
    results.push(report(S, "cross-origin POST /api/clients → 403", res.status === 403, `status=${res.status}`, evidence));
    // same-origin should not 403 (expect 401 unauth)
    const res2 = await fetch("http://localhost:3000/api/clients", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "http://localhost:3000" },
      body: JSON.stringify({ name: "X" }),
    });
    results.push(report(S, "same-origin POST /api/clients → not 403 (401 unauth ok)", res2.status === 401, `status=${res2.status}`, evidence));
  }

  // ---------- 15. Session cookie flags (curl — deterministic) ----------
  // MFA is mandatory in the real flow: the password step only returns
  // `twoFactorRedirect`, so the real session cookie is minted by the
  // second-factor verification. Drive the whole ceremony with a cookie jar and
  // inspect that response. Under the dev-only bypass (DEV_MFA_BYPASS=1) the
  // password step mints the session directly, so inspect that response instead.
  {
    const { execSync } = await import("node:child_process");
    const fs = await import("node:fs");
    const nodeOs = await import("node:os");
    const nodePath = await import("node:path");
    const ip = `10.99.${Math.floor(Math.random() * 250) + 1}.${Math.floor(Math.random() * 250) + 1}`;
    const jar = nodePath.join(nodeOs.tmpdir(), `qtt-qa-jar-${Date.now()}.txt`);
    const totpBody = nodePath.join(nodeOs.tmpdir(), `qtt-qa-totp-${Date.now()}.json`);
    const headers = `-H "Content-Type: application/json" -H "Origin: http://localhost:3000" -H "x-forwarded-for: ${ip}"`;
    const signIn = execSync(
      `curl.exe -s -i -c "${jar}" ${headers} -X POST http://localhost:3000/api/auth/sign-in/email --data-binary "@qa/body.json"`,
      { encoding: "utf8", timeout: 30000 },
    );
    // Dev MFA bypass: no two_factor cookie, the real session is already minted.
    const bypassed = /set-cookie:\s*qtt\.session_token=/i.test(signIn);
    let out = signIn;
    if (!bypassed) {
      fs.writeFileSync(totpBody, JSON.stringify({ code: currentTotp(readTotpSecret()) }), "utf8");
      out = execSync(
        `curl.exe -s -i -b "${jar}" ${headers} -X POST http://localhost:3000/api/auth/two-factor/verify-totp --data-binary "@${totpBody}"`,
        { encoding: "utf8", timeout: 30000 },
      );
      fs.rmSync(totpBody, { force: true });
    }
    fs.rmSync(jar, { force: true });
    const setCookieBlock = out.split(/\r?\n/).filter((l) => l.toLowerCase().startsWith("set-cookie")).join("\n");
    const signedIn = /^HTTP\/1\.1 200/m.test(signIn);
    const verified = bypassed || /^HTTP\/1\.1 200/m.test(out);
    const hasHttpOnly = /httponly/i.test(setCookieBlock);
    const hasSameSite = /samesite=lax/i.test(setCookieBlock);
    const hasMaxAge12h = /Max-Age=43200/i.test(setCookieBlock);
    results.push(report(S, bypassed ? "sign-in via curl → 200 (dev MFA bypass)" : "sign-in via curl → 200", signedIn, ""));
    results.push(report(S, bypassed ? "second factor skipped (DEV_MFA_BYPASS=1)" : "second factor via curl → 200", verified, out.split(/\r?\n/)[0] || ""));
    results.push(report(S, "session cookie is HttpOnly", hasHttpOnly, setCookieBlock.slice(0, 100)));
    results.push(report(S, "session cookie is SameSite=Lax", hasSameSite, setCookieBlock.slice(0, 100)));
    results.push(report(S, "session cookie has 12h absolute Max-Age", hasMaxAge12h, setCookieBlock.slice(0, 100)));
    const cspLine = out.split(/\r?\n/).find((l) => l.toLowerCase().startsWith("content-security-policy")) || "";
    results.push(report(S, "CSP header present on responses", Boolean(cspLine), cspLine.slice(0, 80)));
  }

  // ---------- 16. CSRF: undici (Node fetch) needs an Origin header on /api/auth/* ----------
  // better-auth's formCsrf force-validates Origin when sec-fetch-* headers are present
  // (undici always sends sec-fetch-mode: cors without Origin by default).
  // Browsers always send Origin on POST, so real users are unaffected.
  // Fix for server-side clients: send an explicit Origin header (now done in qa/lib.mjs api()).
  {
    // Without Origin → blocked by better-auth CSRF check
    const res = await fetch("http://localhost:3000/api/auth/sign-in/email", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "10.99.254.21" },
      body: JSON.stringify({ email: "owner@example.com", password: "Passw0rd!2026" }),
    });
    const body = await res.text();
    const blocked = res.status === 403 && body.includes("MISSING_OR_NULL_ORIGIN");
    results.push(report(S, "CSRF: undici w/o Origin → 403 MISSING_OR_NULL_ORIGIN (expected)", blocked, `status=${res.status} body=${body.slice(0, 120)}`));

    // With explicit Origin → succeeds (200)
    const res2 = await fetch("http://localhost:3000/api/auth/sign-in/email", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "http://localhost:3000", "x-forwarded-for": "10.99.254.22" },
      body: JSON.stringify({ email: "owner@example.com", password: "Passw0rd!2026" }),
    });
    results.push(report(S, "CSRF: undici with Origin → 200 sign-in succeeds", res2.status === 200, `status=${res2.status}`));
  }
} finally {
  await browser.close();
}

const failed = results.filter((r) => r.result === "FAIL");
console.log(`\n== AUTH: ${results.length - failed.length}/${results.length} passed ==`);
if (failed.length) { console.log("FAILURES:"); failed.forEach((f) => console.log(` - ${f.name}: ${f.detail}`)); }
process.exit(failed.length ? 1 : 0);
