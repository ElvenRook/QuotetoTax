#!/usr/bin/env node
/**
 * Headless end-to-end check of a staged bundle.
 *
 * Performs a real managed install in a throwaway data directory (downloads
 * PostgreSQL from the pinned URL, initdb, migrations), boots the app, checks
 * `/api/health` and the sign-in page, then stops everything and removes the
 * temp data. CI runs this on every release build.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { findFreePort } from "./lib/platform.mjs";
import { run } from "./lib/process.mjs";
import { targetFor } from "./lib/runtime-manifest.mjs";

const repoRoot = path.resolve(import.meta.dirname, "..");
function arg(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  return index !== -1 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}

const target = arg("target", targetFor());
const keep = process.argv.includes("--keep");
const staged = path.join(repoRoot, "installer", "build", target, "bundle");
const nodeBin =
  process.platform === "win32"
    ? path.join(staged, "runtime", "node", "node.exe")
    : path.join(staged, "runtime", "node", "bin", "node");
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), `qtt-smoke-${target}-`));

function fail(message) {
  console.error(`[smoke] FAIL: ${message}`);
  if (fs.existsSync(dataDir)) {
    for (const file of ["logs/app.log", "logs/postgres.log", "logs/setup.log"]) {
      const full = path.join(dataDir, file);
      if (!fs.existsSync(full)) continue;
      console.error(`--- ${file} (tail) ---`);
      console.error(fs.readFileSync(full, "utf8").split("\n").slice(-40).join("\n"));
    }
    console.error(`[smoke] data dir kept at ${dataDir}`);
  }
  process.exit(1);
}

async function main() {
  if (!fs.existsSync(path.join(staged, "app", "server.js"))) {
    throw new Error(`No staged bundle at ${staged}. Run installer/stage.mjs first.`);
  }
  if (!fs.existsSync(nodeBin)) throw new Error(`Bundled Node runtime missing: ${nodeBin}`);

  const port = await findFreePort(39200);
  const inputFile = path.join(dataDir, "setup.json");
  fs.writeFileSync(
    inputFile,
    JSON.stringify({ port, database: { mode: "managed" }, ai: { provider: "none" } }, null, 2),
  );

  console.log(`[smoke] installing ${target} in ${dataDir} on port ${port}…`);
  const result = await run(nodeBin, ["launcher/main.mjs", "install", "--input", inputFile, "--data-dir", dataDir], {
    cwd: staged,
    env: {
      ...process.env,
      QTT_NO_BROWSER: "1",
      QTT_CACHE_DIR: path.join(repoRoot, "installer", ".cache"),
    },
    onStdout: (line) => process.stdout.write(line),
    onStderr: (line) => process.stderr.write(line),
  });

  const jsonLine = result.stdout
    .split(/\r?\n/)
    .reverse()
    .find((line) => line.trim().startsWith("{\"ok\":true"));
  if (!jsonLine) throw new Error("install did not print its result JSON");
  const installed = JSON.parse(jsonLine);
  if (installed.port !== port) throw new Error(`expected port ${port}, got ${installed.port}`);

  const health = await fetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(15_000) });
  const body = await health.json();
  if (!health.ok || body.status !== "ok") {
    throw new Error(`health check failed: HTTP ${health.status} ${JSON.stringify(body)}`);
  }
  console.log(`[smoke] health OK: ${JSON.stringify(body)}`);

  // Upgrade detection: an in-place upgrade replaces the bundle while the old
  // server keeps running. `start` must notice the changed BUILD_ID, stop the
  // stale process and serve the new build instead of the one it booted from.
  const buildIdFile = path.join(staged, "app", ".next", "BUILD_ID");
  const originalBuildId = fs.readFileSync(buildIdFile, "utf8").trim();
  if (body.buildId !== originalBuildId) {
    throw new Error(`health buildId ${JSON.stringify(body.buildId)} does not match the bundle (${originalBuildId})`);
  }
  const pidBefore = fs.readFileSync(path.join(dataDir, "app.pid"), "utf8").trim();
  const upgradedBuildId = `smoke-upgrade-${Date.now()}`;
  fs.writeFileSync(buildIdFile, `${upgradedBuildId}\n`);
  let restart;
  try {
    restart = await run(nodeBin, ["launcher/main.mjs", "start", "--data-dir", dataDir], {
      cwd: staged,
      env: { ...process.env, QTT_NO_BROWSER: "1", QTT_CACHE_DIR: path.join(repoRoot, "installer", ".cache") },
    });
  } finally {
    fs.writeFileSync(buildIdFile, `${originalBuildId}\n`);
  }
  if (!/restarting the app/i.test(restart.stdout)) {
    throw new Error(`upgrade start did not restart the app:\n${restart.stdout}`);
  }
  const upgradedHealth = await fetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(15_000) });
  const upgradedBody = await upgradedHealth.json();
  if (upgradedBody.buildId !== upgradedBuildId) {
    throw new Error(`restarted app still reports build ${JSON.stringify(upgradedBody.buildId)}`);
  }
  const pidAfter = fs.readFileSync(path.join(dataDir, "app.pid"), "utf8").trim();
  if (pidAfter === pidBefore) throw new Error("the app was not restarted (pid unchanged) after an upgrade");
  console.log(`[smoke] upgrade restart verified (${pidBefore} -> ${pidAfter})`);

  const signin = await fetch(`http://127.0.0.1:${port}/auth/signin`, { signal: AbortSignal.timeout(20_000) });
  if (!signin.ok) throw new Error(`/auth/signin returned ${signin.status}`);
  const html = await signin.text();
  if (!/sign in/i.test(html)) throw new Error("/auth/signin did not render a sign-in page");

  // First-run sign-up must work without email configuration: desktop installs
  // skip verification. This is the regression that blocked a v0.1.x install.
  const email = "smoke@example.com";
  const origin = `http://localhost:${port}`;
  const jsonHeaders = { "Content-Type": "application/json", Origin: origin };
  const signUp = await fetch(`${origin}/api/auth/sign-up/email`, {
    method: "POST",
    headers: jsonHeaders,
    body: JSON.stringify({ name: "Smoke Test", email, password: "SmokeTestP@ss123" }),
    signal: AbortSignal.timeout(20_000),
  });
  const signUpBody = await signUp.json().catch(() => ({}));
  if (!signUp.ok) throw new Error(`sign-up failed: HTTP ${signUp.status} ${JSON.stringify(signUpBody)}`);
  if (signUpBody?.user?.emailVerified !== true) {
    throw new Error(`desktop sign-up did not mark the account verified: ${JSON.stringify(signUpBody)}`);
  }
  console.log("[smoke] first-run sign-up works without email verification");

  // Local recovery: reset the password through the shipped launcher command,
  // then prove the new credential is accepted and the old one is refused.
  const newPassword = "RecoveredP@ss456";
  await run(
    nodeBin,
    ["launcher/main.mjs", "reset-password", "--email", email, "--password-stdin", "--data-dir", dataDir],
    { cwd: staged, env: process.env, input: `${newPassword}\n` },
  );
  const signIn = (password) =>
    fetch(`${origin}/api/auth/sign-in/email`, {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({ email, password }),
      signal: AbortSignal.timeout(20_000),
    });
  const withNew = await signIn(newPassword);
  if (!withNew.ok) throw new Error(`sign-in with the reset password failed: HTTP ${withNew.status}`);
  const withOld = await signIn("SmokeTestP@ss123");
  if (withOld.ok) throw new Error("the old password still signs in after a reset");
  console.log("[smoke] password recovery works");

  const config = fs.readFileSync(path.join(dataDir, "config.env"), "utf8");
  for (const required of ["BETTER_AUTH_SECRET=", "DATABASE_URL=", "STORAGE_DIR="]) {
    if (!config.includes(required)) throw new Error(`config.env is missing ${required}`);
  }
  if (!fs.existsSync(path.join(dataDir, "pgdata", "PG_VERSION"))) {
    throw new Error("managed PostgreSQL cluster was not initialised");
  }
  if (!fs.existsSync(path.join(staged, "app", "docs", "getting-started.md"))) {
    throw new Error("the help guide was not bundled");
  }
  console.log("[smoke] config + database + static assets verified");

  await run(nodeBin, ["launcher/main.mjs", "stop", "--data-dir", dataDir], { cwd: staged });
  console.log("[smoke] stopped cleanly");
}

main()
  .then(() => {
    if (keep) {
      console.log(`[smoke] kept data dir at ${dataDir}`);
      return;
    }
    fs.rmSync(dataDir, { recursive: true, force: true });
    console.log("[smoke] PASS");
  })
  .catch((error) => fail(error instanceof Error ? error.message : String(error)));
