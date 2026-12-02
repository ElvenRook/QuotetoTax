import { chromium } from "@playwright/test";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const BASE = process.env.QA_BASE || "http://localhost:3000";
export const OWNER_EMAIL = "owner@example.com";
export const OWNER_PASSWORD = "Passw0rd!2026";
export const SHOT_DIR = path.join(process.cwd(), "qa-artifacts");
// MFA is mandatory, so QA signs in with a real TOTP code. The harness enrols
// the owner the first time it lands on /auth/setup-2fa and caches the secret
// here; set QA_TOTP_SECRET to reuse a specific authenticator instead, or run
// `npm run auth:reset-mfa -- --email owner@example.com --confirm owner@example.com`
// to start over (support recovery path, audited).
export const TOTP_SECRET_FILE = process.env.QA_TOTP_FILE || path.join(os.tmpdir(), "qtt-qa-totp.txt");
fs.mkdirSync(SHOT_DIR, { recursive: true });

function base32Decode(input) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = 0;
  let value = 0;
  const out = [];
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
  return Uint8Array.from(out);
}

export function currentTotp(secret, now = Date.now()) {
  const counter = Math.floor(now / 30000);
  const buf = Buffer.alloc(8);
  buf.writeUInt32BE(Math.floor(counter / 2 ** 32), 0);
  buf.writeUInt32BE(counter >>> 0, 4);
  const hmac = crypto.createHmac("sha1", base32Decode(secret)).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    (((hmac[offset] & 0x7f) << 24) |
      (hmac[offset + 1] << 16) |
      (hmac[offset + 2] << 8) |
      hmac[offset + 3]) %
    1000000;
  return String(code).padStart(6, "0");
}

export function readTotpSecret() {
  if (process.env.QA_TOTP_SECRET) return process.env.QA_TOTP_SECRET.trim();
  return fs.readFileSync(TOTP_SECRET_FILE, "utf8").trim();
}

async function freshTotp(secret) {
  const left = 30000 - (Date.now() % 30000);
  if (left < 3000) await new Promise((r) => setTimeout(r, left + 250));
  return currentTotp(secret);
}

/** Complete the second factor at /auth/two-factor (or enrol if asked to). */
async function completeMfa(page) {
  if (/\/auth\/setup-2fa/.test(page.url())) {
    const enable = await page.request.post(`${BASE}/api/auth/two-factor/enable`, {
      headers: { Origin: BASE },
      data: { password: OWNER_PASSWORD },
    });
    if (!enable.ok()) throw new Error(`QA MFA enrolment failed: ${enable.status()} ${await enable.text()}`);
    const { totpURI } = await enable.json();
    const secret = new URL(totpURI).searchParams.get("secret");
    fs.writeFileSync(TOTP_SECRET_FILE, secret, "utf8");
    const verify = await page.request.post(`${BASE}/api/auth/two-factor/verify-totp`, {
      headers: { Origin: BASE },
      data: { code: await freshTotp(secret) },
    });
    if (!verify.ok()) throw new Error(`QA MFA verification failed: ${verify.status()} ${await verify.text()}`);
    return;
  }
  if (!/\/auth\/two-factor/.test(page.url())) {
    throw new Error(`QA sign-in stopped at ${page.url()} (not the MFA challenge)`);
  }
  const secret = readTotpSecret();
  for (let attempt = 0; attempt < 3; attempt++) {
    await page.locator("#mfa-code").fill(await freshTotp(secret));
    await page.getByRole("button", { name: "Verify", exact: true }).click();
    const landed = await page
      .waitForURL(/\/dashboard/, { timeout: 30000 })
      .then(() => true)
      .catch(() => false);
    if (landed) return;
    await page.waitForTimeout(1000);
  }
  throw new Error(
    `QA MFA challenge failed. The cached secret (${TOTP_SECRET_FILE}) may be stale — run the auth:reset-mfa script.`,
  );
}

export async function newBrowser() {
  return chromium.launch({ args: ["--disable-dev-shm-usage"] });
}

export async function newPage(browser, opts = {}) {
  const context = await browser.newContext({
    viewport: opts.viewport || { width: 1280, height: 900 },
    ignoreHTTPSErrors: true,
  });
  const ip = `10.37.${Math.floor(Math.random() * 250) + 1}.${Math.floor(Math.random() * 250) + 1}`;
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ip });
  const page = await context.newPage();
  const evidence = { consoleErrors: [], pageErrors: [], failedRequests: [], apiResponses: [], notFound: [] };
  page.on("console", (msg) => {
    if (msg.type() === "error") evidence.consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => evidence.pageErrors.push(String(err)));
  page.on("requestfailed", (req) => {
    evidence.failedRequests.push(`${req.method()} ${req.url()} :: ${req.failure()?.errorText}`);
  });
  page.on("response", (res) => {
    const url = res.url();
    if (res.status() === 404) {
      evidence.notFound.push(`${res.request().method()} ${url}`);
    }
    if (url.includes("/api/") && res.status() >= 400) {
      evidence.apiResponses.push(`${res.status()} ${res.request().method()} ${url}`);
    }
  });
  if (opts.cookieBanner !== false) {
    await context.addInitScript(() => {
      try { localStorage.setItem("qtt.cookie-banner-dismissed", "1"); } catch {}
    });
  }
  return { context, page, evidence };
}

export async function signIn(page, email = OWNER_EMAIL, password = OWNER_PASSWORD) {
  await page.goto(`${BASE}/auth/signin`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForFunction(
    () => Array.from(document.querySelectorAll("input, button")).every((el) =>
      Object.getOwnPropertyNames(el).some((k) => k.startsWith("__react")),
    ),
    { timeout: 45000 },
  ).catch(() => {});
  await page.locator("#email").fill(email);
  await page.locator("#password").fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).first().click();
  await page.waitForURL(/\/dashboard|\/auth\/two-factor|\/auth\/setup-2fa/, { timeout: 30000 });
  if (!/\/dashboard/.test(page.url())) await completeMfa(page);
  await page.waitForURL(/\/dashboard/, { timeout: 30000 });
  await page.waitForTimeout(1200);
}

export async function signOut(page) {
  // user menu → sign out. Two variants exist (sidebar/topbar); pick the visible one.
  try {
    await page.locator('button[aria-label^="Account menu"]:visible').first().click({ timeout: 8000 });
    await page.getByRole("menuitem", { name: /sign out/i }).first().click({ timeout: 8000 });
    await page.waitForURL(/\/auth\/signin/, { timeout: 15000 });
    return true;
  } catch {
    return false;
  }
}

export async function shot(page, name) {
  const file = path.join(SHOT_DIR, `${name}.png`);
  await page.screenshot({ path: file, fullPage: false }).catch(() => {});
  return file;
}

export async function api(context, pathname, { method = "GET", body, raw = false } = {}) {
  const cookies = await context.cookies();
  const cookieHeader = cookies.map((c) => `${c.name}=${c.value}`).join("; ");
  const res = await fetch(`${BASE}${pathname}`, {
    method,
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      Cookie: cookieHeader,
      // undici (Node fetch) sends sec-fetch-mode without Origin, which triggers
      // better-auth's CSRF check on /api/auth/* (403 MISSING_OR_NULL_ORIGIN).
      // Browsers always send Origin; send it here so the harness matches.
      Origin: BASE,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  let json = null;
  const text = await res.text();
  try { json = JSON.parse(text); } catch { json = text; }
  return { status: res.status, body: json, text, headers: res.headers };
}

export function report(scenario, name, pass, detail, evidence = null) {
  const row = {
    scenario, name, result: pass ? "PASS" : "FAIL",
    detail, evidence,
    at: new Date().toISOString(),
  };
  console.log(`${pass ? "PASS" : "FAIL"} [${scenario}] ${name}${detail ? " — " + detail : ""}`);
  return row;
}

export async function waitForHydration(page, timeout = 45000) {
  await page
    .waitForFunction(
      () =>
        Array.from(document.querySelectorAll("input, button, select, a")).every((el) =>
          Object.getOwnPropertyNames(el).some((k) => k.startsWith("__react")),
        ),
      { timeout },
    )
    .catch(() => {});
}

export async function fillStable(locator, value) {
  const page = locator.page();
  for (let i = 0; i < 4; i++) {
    await locator.fill(value);
    await page.waitForTimeout(350);
    if ((await locator.inputValue()) === value) return true;
  }
  return (await locator.inputValue()) === value;
}

export async function gotoStable(page, url, timeout = 60000) {
  const full = url.startsWith("http") ? url : `${BASE}${url}`;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await page.goto(full, { waitUntil: "domcontentloaded", timeout });
      break;
    } catch (e) {
      if (attempt === 2) throw e;
      await page.waitForTimeout(750);
    }
  }
  await page.waitForLoadState("networkidle", { timeout: 5000 }).catch(() => {});
  await waitForHydration(page);
}
