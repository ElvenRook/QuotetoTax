#!/usr/bin/env node
/**
 * QuotetoTax launcher.
 *
 * `start`          open the app (or the setup page on first run)
 * `install`        non-interactive install (CI / portable / advanced)
 * `stop`           stop the app and the managed PostgreSQL cluster
 * `status`         print health as JSON
 *
 * Runs on the bundled Node runtime; only Node built-ins are imported.
 */
import fs from "node:fs";
import path from "node:path";
import {
  bundlePaths,
  defaultDataDir,
  ensureDir,
  findFreePort,
  openBrowser,
  waitForHealth,
} from "./lib/platform.mjs";
import { loadManifest, targetFor } from "./lib/runtime-manifest.mjs";
import { readEnvFile } from "./lib/config.mjs";
import {
  appEnvFromConfig,
  ensureManagedDatabaseRunning,
  installManagedDatabase,
  loadOrCreateSecrets,
  migrate,
  startApp,
  stopApp,
  validateSetupInput,
} from "./lib/install.mjs";
import { clusterStatus, stopCluster } from "./lib/postgres.mjs";
import { run } from "./lib/process.mjs";
import { createSetupServer } from "./setup/server.mjs";

const argv = process.argv.slice(2);
const command = argv.find((arg) => !arg.startsWith("-")) ?? "start";

function hasFlag(name) {
  return argv.includes(`--${name}`);
}

function option(name) {
  const index = argv.indexOf(`--${name}`);
  if (index === -1) return undefined;
  const value = argv[index + 1];
  return value && !value.startsWith("--") ? value : undefined;
}

const noOpen = hasFlag("no-open") || process.env.QTT_NO_BROWSER === "1";
const bundleRoot = path.resolve(import.meta.dirname, "..");
const dataDir = defaultDataDir(process.platform, process.env, undefined);
const paths = bundlePaths(bundleRoot, option("data-dir") ? path.resolve(option("data-dir")) : dataDir);

function manifestFile() {
  if (fs.existsSync(paths.manifestFile)) return paths.manifestFile;
  const repoCopy = path.join(bundleRoot, "installer", "runtime-manifest.json");
  if (fs.existsSync(repoCopy)) return repoCopy;
  throw new Error(`runtime-manifest.json is missing from the install at ${bundleRoot}.`);
}

function loadBundleManifest() {
  return loadManifest(manifestFile());
}

function requireApp() {
  if (!fs.existsSync(path.join(paths.appDir, "server.js"))) {
    throw new Error(
      `The application files are missing from ${paths.appDir}. Reinstall QuotetoTax or rebuild the bundle.`,
    );
  }
}

function readConfigOrNull() {
  const config = readEnvFile(paths.configFile);
  if (!config) return null;
  if (!config.BETTER_AUTH_SECRET || !config.DATABASE_URL) {
    throw new Error(
      `The config at ${paths.configFile} is incomplete. Delete it (your data is safe) or reinstall to run setup again.`,
    );
  }
  return config;
}

function say(message) {
  console.log(`[quotetotax] ${message}`);
}

async function openWhenReady(url) {
  if (!noOpen) await openBrowser(url);
}

async function startExisting(config, { quiet = false } = {}) {
  const manifest = loadBundleManifest();
  const target = targetFor();
  requireApp();
  ensureDir(paths.logDir);
  ensureDir(paths.storageDir);

  await ensureManagedDatabaseRunning({ manifest, target, paths, config, onLog: quiet ? () => {} : say });
  await migrate({ paths, config, onLog: quiet ? () => {} : say });
  await startApp({ paths, config, onLog: quiet ? () => {} : say });
  const port = Number(config.PORT);
  await waitForHealth(port, { timeoutMs: 180_000 });
  return { url: config.APP_URL, port };
}

async function runSetup(existingConfig) {
  const manifest = loadBundleManifest();
  const target = targetFor();
  const server = createSetupServer({
    paths,
    manifest,
    target,
    existingConfig,
    onComplete: (result) => {
      say(`Ready at ${result.url}`);
      void openWhenReady(result.url);
      // Give the page a moment to show the success panel, then exit.
      setTimeout(() => {
        server.close().finally(() => process.exit(0));
      }, 10_000);
    },
  });
  const port = await findFreePort(3333);
  await server.listen(port);
  const url = `http://127.0.0.1:${port}/`;
  say(`Setup page: ${url}`);
  await openWhenReady(url);
  say("Waiting for setup to finish…");
}

function inputFromArgs() {
  const file = option("input");
  if (file) return JSON.parse(fs.readFileSync(path.resolve(file), "utf8"));
  const inline = option("json");
  if (inline) return JSON.parse(inline);
  return {
    port: option("port") ? Number(option("port")) : undefined,
    database: option("database-url") ? { mode: "url", url: option("database-url") } : { mode: "managed" },
    ai: { provider: option("ai-provider") ?? "none", apiKey: option("ai-key") ?? "", model: option("ai-model") ?? "" },
  };
}

async function runInstall() {
  const existing = readConfigOrNull();
  if (existing) {
    // Idempotent: `install` on an already-configured data dir behaves like start.
    const { url } = await startExisting(existing);
    console.log(JSON.stringify({ ok: true, url, port: Number(existing.PORT) }));
    return;
  }
  const manifest = loadBundleManifest();
  const target = targetFor();
  requireApp();
  const input = validateSetupInput(inputFromArgs());
  const portFree = await findFreePort(input.port);
  if (portFree !== input.port) {
    say(`Port ${input.port} is busy - using ${portFree}.`);
    input.port = portFree;
  }
  const { secret, password } = loadOrCreateSecrets(paths);
  const installed = await installManagedDatabase({
    manifest,
    target,
    paths,
    input,
    secret,
    password,
    onLog: say,
    onProgress: ({ received, total }) => {
      if (total > 0 && received % (10 * 1024 * 1024) < 1024 * 1024) {
        say(`Download ${Math.round((received / total) * 100)}%`);
      }
    },
  });
  await startApp({ paths, config: installed.config, onLog: say });
  await waitForHealth(Number(installed.config.PORT), { timeoutMs: 180_000 });
  console.log(JSON.stringify({ ok: true, url: installed.config.APP_URL, port: Number(installed.config.PORT) }));
}

async function runStop() {
  const config = readConfigOrNull();
  const stopped = stopApp(paths);
  if (config?.QTT_DB_MODE === "managed" && fs.existsSync(paths.postgresDir)) {
    await stopCluster({ pgRoot: paths.postgresDir, dataDir: paths.pgData, logFile: paths.pgLog });
  }
  say(stopped ? "App stopped." : "App was not running.");
}

/**
 * Read one line from the terminal without echoing it.
 *
 * `--password-stdin` exists for scripts; interactive use never puts the
 * password in argv (visible in the process list) or shell history.
 */
function promptHidden(label) {
  if (!process.stdin.isTTY) {
    throw new Error("Run this in a terminal, or pipe the password with --password-stdin.");
  }
  process.stderr.write(label);
  process.stdin.setRawMode(true);
  process.stdin.resume();
  return new Promise((resolve) => {
    let value = "";
    const finish = (result) => {
      process.stdin.setRawMode(false);
      process.stdin.pause();
      process.stdin.off("data", onData);
      process.stderr.write("\n");
      resolve(result);
    };
    const onData = (chunk) => {
      for (const char of chunk.toString("utf8")) {
        if (char === "\r" || char === "\n") return finish(value);
        if (char === "\u0003") {
          // Ctrl+C
          process.stdin.setRawMode(false);
          process.stderr.write("\n");
          process.exit(130);
        }
        if (char === "\u007f" || char === "\b") {
          value = value.slice(0, -1);
          continue;
        }
        value += char;
      }
    };
    process.stdin.on("data", onData);
  });
}

function readStdin() {
  return new Promise((resolve, reject) => {
    const chunks = [];
    process.stdin.on("data", (chunk) => chunks.push(chunk));
    process.stdin.on("end", () => resolve(Buffer.concat(chunks).toString("utf8").replace(/\r?\n$/, "")));
    process.stdin.on("error", reject);
  });
}

async function runResetPassword() {
  const config = readConfigOrNull();
  if (!config) {
    throw new Error("QuotetoTax is not set up yet - run `start` first.");
  }
  const email = option("email");
  if (!email) {
    throw new Error("Pass the account email: reset-password --email you@example.com");
  }

  const fromStdin = hasFlag("password-stdin");
  const password = fromStdin ? await readStdin() : await promptHidden("New password: ");
  if (password.length < 12) throw new Error("The new password must be at least 12 characters.");
  if (!fromStdin) {
    const confirm = await promptHidden("Confirm new password: ");
    if (confirm !== password) throw new Error("The passwords did not match.");
  }

  requireApp();
  const manifest = loadBundleManifest();
  const target = targetFor();
  await ensureManagedDatabaseRunning({
    manifest,
    target,
    paths,
    config,
    onLog: (line) => say(line),
  });
  const script = path.join(paths.appDir, "installer-reset-password.mjs");
  if (!fs.existsSync(script)) {
    throw new Error(`The recovery script is missing from ${paths.appDir}. Reinstall QuotetoTax.`);
  }
  await run(process.execPath, [script], {
    cwd: paths.appDir,
    env: {
      ...appEnvFromConfig(config, paths),
      QTT_RESET_EMAIL: email,
      QTT_RESET_PASSWORD: password,
      QTT_RESET_MFA: hasFlag("reset-mfa") ? "1" : "",
    },
    onStdout: (line) => line.trim() && say(line.trim()),
    onStderr: (line) => line.trim() && say(line.trim()),
  });
  say("Password reset. Sign in with the new password (MFA still applies unless --reset-mfa was used).");
}

async function runStatus() {
  const config = readConfigOrNull();
  let app = { running: false, health: null };
  if (config?.PORT) {
    try {
      const response = await fetch(`http://127.0.0.1:${config.PORT}/api/health`, {
        signal: AbortSignal.timeout(4000),
      });
      app = { running: response.ok, health: await response.json().catch(() => null) };
    } catch {
      // Leave as not running.
    }
  }
  let postgres = { managed: config?.QTT_DB_MODE === "managed", running: false };
  if (postgres.managed && fs.existsSync(paths.postgresDir)) {
    postgres.running = await clusterStatus(paths.postgresDir, paths.pgData);
  }
  console.log(
    JSON.stringify(
      { ok: true, app, postgres, dataDir: paths.dataDir, configFile: paths.configFile },
      null,
      2,
    ),
  );
}

async function main() {
  if (hasFlag("help") || command === "help") {
    console.log(
      [
        "QuotetoTax launcher",
        "",
        "  node launcher/main.mjs            start the app (setup on first run)",
        "  node launcher/main.mjs install    non-interactive install",
        "        [--input setup.json | --json '{...}' | --port 3000 --database-url postgres://...]",
        "        [--ai-provider none|openai|anthropic|openrouter --ai-key KEY --ai-model MODEL]",
        "  node launcher/main.mjs stop       stop the app + managed PostgreSQL",
        "  node launcher/main.mjs status     print JSON health",
        "  node launcher/main.mjs reset-password --email you@example.com",
        "        [--password-stdin] [--reset-mfa]   recover a local account (no email needed)",
        "",
        "Common flags: --data-dir DIR, --no-open",
      ].join("\n"),
    );
    return;
  }

  if (command === "install") {
    await runInstall();
    return;
  }
  if (command === "stop") {
    await runStop();
    return;
  }
  if (command === "status") {
    await runStatus();
    return;
  }
  if (command === "reset-password") {
    await runResetPassword();
    return;
  }
  if (command !== "start") {
    throw new Error(`Unknown command "${command}". Try --help.`);
  }

  const config = readConfigOrNull();
  if (!config) {
    await runSetup(null);
    return;
  }
  const { url } = await startExisting(config);
  say(`QuotetoTax is running at ${url}`);
  await openWhenReady(url);
}

main().catch((error) => {
  console.error(`[quotetotax] ${error instanceof Error ? error.message : String(error)}`);
  if (process.env.QTT_DEBUG === "1" && error instanceof Error) console.error(error.stack);
  process.exit(1);
});
