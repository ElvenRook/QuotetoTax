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
  ensureManagedDatabaseRunning,
  installManagedDatabase,
  loadOrCreateSecrets,
  migrate,
  startApp,
  stopApp,
  validateSetupInput,
} from "./lib/install.mjs";
import { clusterStatus, stopCluster } from "./lib/postgres.mjs";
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
