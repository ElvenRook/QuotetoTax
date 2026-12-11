import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { writeEnvFile } from "./config.mjs";
import { ensureRuntime } from "./download.mjs";
import { DB_NAME, DB_USER, ensureDatabase, initCluster, isClusterInitialised, readClusterPort, startCluster, waitForPostgres } from "./postgres.mjs";
import { run, spawnDetached } from "./process.mjs";
import { ensureDir, findFreePort, isPortFree } from "./platform.mjs";
import { runtimeSpec } from "./runtime-manifest.mjs";

/**
 * Install/start orchestration shared by the setup UI, the CLI and CI smoke
 * tests. No UI imports here - this module only moves files and runs processes.
 */

export const DEFAULT_MODELS = {
  openai: "gpt-4o-mini",
  openrouter: "openai/gpt-4o-mini",
  anthropic: "claude-3-5-haiku-latest",
};

export const PROVIDERS = ["none", "openai", "anthropic", "openrouter"];

export class SetupInputError extends Error {}

export function aiEnv({ provider = "none", apiKey = "", model = "" }) {
  if (!provider || provider === "none") return {};
  if (!PROVIDERS.includes(provider)) throw new SetupInputError(`Unknown AI provider: ${provider}`);
  const key = String(apiKey ?? "").trim();
  if (!key) throw new SetupInputError("An API key is required for the selected AI provider.");
  if (key.length < 8) throw new SetupInputError("That API key looks too short - check it was pasted completely.");
  const chosen = String(model ?? "").trim() || DEFAULT_MODELS[provider];
  if (provider === "openai") {
    return { OPENAI_API_KEY: key, OPENAI_BASE_URL: "https://api.openai.com/v1", AI_MODEL: chosen };
  }
  if (provider === "openrouter") {
    return { OPENAI_API_KEY: key, OPENAI_BASE_URL: "https://openrouter.ai/api/v1", AI_MODEL: chosen };
  }
  return { ANTHROPIC_API_KEY: key, ANTHROPIC_BASE_URL: "https://api.anthropic.com", ANTHROPIC_MODEL: chosen };
}

export function databaseUrl({ password, port, host = "127.0.0.1" }) {
  return `postgresql://${encodeURIComponent(DB_USER)}:${encodeURIComponent(password)}@${host}:${port}/${DB_NAME}`;
}

export function normalisePort(value, fallback = 3000) {
  if (value === undefined || value === null || value === "" || value === 0 || value === "0") return fallback;
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new SetupInputError("Port must be a whole number between 1 and 65535.");
  }
  return port;
}

export function validateSetupInput(input = {}) {
  const database = input.database ?? { mode: "managed" };
  if (!["managed", "url"].includes(database.mode)) {
    throw new SetupInputError('Choose "managed" (download PostgreSQL) or "url" (use an existing database).');
  }
  let url = "";
  if (database.mode === "url") {
    url = String(database.url ?? "").trim();
    if (!/^postgres(ql)?:\/\//i.test(url)) {
      throw new SetupInputError("Database URL must start with postgres:// or postgresql://.");
    }
    try {
      new URL(url);
    } catch {
      throw new SetupInputError("That database URL is not valid.");
    }
  }
  const ai = input.ai ?? { provider: "none" };
  if (!PROVIDERS.includes(ai.provider ?? "none")) {
    throw new SetupInputError(`Unknown AI provider: ${ai.provider}`);
  }
  return {
    port: normalisePort(input.port),
    database: { mode: database.mode, url },
    ai: {
      provider: ai.provider ?? "none",
      apiKey: String(ai.apiKey ?? "").trim(),
      model: String(ai.model ?? "").trim(),
    },
  };
}

export function randomSecret(bytes = 32) {
  return crypto.randomBytes(bytes).toString("base64url");
}

export function randomPassword(bytes = 18) {
  return crypto.randomBytes(bytes).toString("base64url");
}

/**
 * Generated secrets are persisted *before* provisioning so a failed install
 * can be retried without losing the password used to initialise the cluster
 * (initdb is not re-runnable against an existing data directory). The file is
 * removed once the real config is written.
 */
function pendingSecretsFile(paths) {
  return path.join(paths.dataDir, ".install-secrets.json");
}

export function loadOrCreateSecrets(paths) {
  const file = pendingSecretsFile(paths);
  try {
    const value = JSON.parse(fs.readFileSync(file, "utf8"));
    if (value.secret && value.password) return value;
  } catch {
    // Missing or corrupt - generate below.
  }
  const secrets = { secret: randomSecret(), password: randomPassword() };
  fs.mkdirSync(paths.dataDir, { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(secrets, null, 2)}\n`, { mode: 0o600 });
  return secrets;
}

export function clearPendingSecrets(paths) {
  fs.rmSync(pendingSecretsFile(paths), { force: true });
}

/**
 * Build the exact env file the installed app receives.
 *
 * Kept pure so tests can lock the mapping (OpenAI/Anthropic/OpenRouter) and the
 * managed-database URLs without touching a filesystem.
 */
export function buildConfig({
  appPort,
  databaseMode,
  databaseUrlValue,
  databaseUrlDirect,
  secret,
  storageDir,
  managed = null,
  ai = { provider: "none" },
}) {
  return {
    BETTER_AUTH_SECRET: secret,
    APP_URL: `http://localhost:${appPort}`,
    PORT: String(appPort),
    HOSTNAME: "127.0.0.1",
    STORAGE_DIR: storageDir,
    DATABASE_URL: databaseUrlValue,
    DATABASE_URL_DIRECT: databaseUrlDirect || databaseUrlValue,
    QTT_INSTALLER: "1",
    QTT_DB_MODE: databaseMode,
    ...(managed
      ? {
          QTT_PG_PORT: String(managed.port),
          QTT_PG_DATA: managed.dataDir,
          QTT_PG_PASSWORD: managed.password,
        }
      : {}),
    AI_PROVIDER: ai.provider ?? "none",
    ...aiEnv(ai),
  };
}

function nodeBinary(paths) {
  return process.platform === "win32"
    ? path.join(paths.nodeDir, "node.exe")
    : path.join(paths.nodeDir, "bin", "node");
}

export function appEnvFromConfig(config, paths) {
  const env = { ...process.env };
  for (const [key, value] of Object.entries(config)) env[key] = value;
  // Never inherit a database URL from the host shell into the installed app.
  env.DATABASE_URL = config.DATABASE_URL;
  env.STORAGE_DIR = config.STORAGE_DIR || paths.storageDir;
  // Likewise, a key exported in the user's shell must not silently enable paid
  // AI calls when they picked offline mode in setup.
  if (!config.AI_PROVIDER || config.AI_PROVIDER === "none") {
    for (const key of Object.keys(env)) {
      if (/^(OPENAI|ANTHROPIC|OLLAMA)_/.test(key) || key === "AI_PROVIDERS") delete env[key];
    }
  }
  env.NODE_ENV = "production";
  env.NEXT_TELEMETRY_DISABLED = "1";
  ensureDir(env.STORAGE_DIR);
  ensureDir(paths.logDir);
  return env;
}

/** Downloaded archives are cached in the data dir unless CI points elsewhere. */
function runtimeCacheDir(paths) {
  return process.env.QTT_CACHE_DIR
    ? path.resolve(process.env.QTT_CACHE_DIR)
    : path.join(paths.dataDir, "cache");
}

/**
 * The EDB macOS archive is Intel-only; Apple Silicon runs it through Rosetta 2.
 * Fail with instructions before downloading ~316 MB rather than mid-initdb.
 */
async function assertPostgresRuntimeUsable(manifest, target) {
  const spec = runtimeSpec(manifest, "postgres", target);
  if (process.platform !== "darwin" || process.arch !== "arm64" || !spec.requiresRosetta) return;
  try {
    await run("arch", ["-x86_64", "/usr/bin/true"]);
  } catch {
    throw new Error(
      "PostgreSQL for macOS is an Intel build and needs Rosetta 2. " +
        "Install it with: softwareupdate --install-rosetta --agree-to-license " +
        "(macOS also offers to install Rosetta automatically), then press Install again.",
    );
  }
}

/** Apply pending SQL migrations with the bundled pg client. */
export async function migrate({ paths, config, onLog = () => {} }) {
  const script = path.join(paths.appDir, "installer-migrate.mjs");
  if (!fs.existsSync(script)) throw new Error(`Migration runner missing from bundle: ${script}`);
  const env = appEnvFromConfig(config, paths);
  env.QTT_PRISMA_DIR = paths.prismaDir;
  onLog("Applying database migrations…");
  await run(nodeBinary(paths), [script], {
    cwd: paths.appDir,
    env,
    onStdout: (line) => line.trim() && onLog(line.trim()),
    onStderr: (line) => line.trim() && onLog(line.trim()),
  });
}

/** BUILD_ID of the bundle currently installed in `paths.appDir`. */
export function readInstalledBuildId(paths) {
  try {
    return fs.readFileSync(path.join(paths.appDir, ".next", "BUILD_ID"), "utf8").trim();
  } catch {
    return "";
  }
}

/**
 * Whether the healthy server on the port is a different build than the one now
 * on disk - i.e. an in-place upgrade left the previous process running.
 *
 *  - no installed BUILD_ID (older bundle layout): leave it alone
 *  - no reported buildId (server <= 0.1.2): restart once to pick up the fix
 *  - otherwise: restart whenever the ids differ
 */
export function isStaleBuild(runningBuildId, installedBuildId) {
  if (!installedBuildId) return false;
  if (!runningBuildId) return true;
  return runningBuildId !== installedBuildId;
}

async function waitForPortFree(port, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await isPortFree(port)) return true;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return isPortFree(port);
}

export function isAppRunning(paths) {
  try {
    const pid = Number(fs.readFileSync(paths.pidFile, "utf8").trim());
    if (!Number.isInteger(pid) || pid <= 0) return false;
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function rotateLog(file, maxBytes = 5 * 1024 * 1024) {
  try {
    if (fs.statSync(file).size > maxBytes) fs.renameSync(file, `${file}.1`);
  } catch {
    // No log yet, or Windows briefly holds it open.
  }
}

export async function startApp({ paths, config, onLog = () => {} }) {
  const port = Number(config.PORT);
  let staleBuild = false;
  try {
    const response = await fetch(`http://127.0.0.1:${port}/api/health`, {
      signal: AbortSignal.timeout(2500),
    });
    if (response.ok) {
      const health = await response.json().catch(() => null);
      staleBuild = isStaleBuild(health?.buildId, readInstalledBuildId(paths));
      if (!staleBuild) return { started: false, port };
    }
  } catch {
    // Not running - start it.
  }
  if (staleBuild) {
    // An upgrade replaced the files under a running server. It keeps serving
    // the build it loaded at boot, so stop it and start the new one.
    onLog("QuotetoTax was updated - restarting the app…");
    stopApp(paths);
    if (!(await waitForPortFree(port))) {
      throw new Error(
        `QuotetoTax is still running an older build on port ${port} and could not be stopped. ` +
          "Stop QuotetoTax from the Start menu, then open it again.",
      );
    }
  }
  if (isAppRunning(paths)) {
    onLog("App process exists but is not answering yet; waiting for health…");
    return { started: false, port };
  }
  if (!(await isPortFree(port))) {
    throw new Error(
      `Port ${port} is already used by another program. Close it, or set a different PORT (and APP_URL) in ${paths.configFile}.`,
    );
  }

  onLog("Starting QuotetoTax…");
  rotateLog(paths.appLog);
  const env = appEnvFromConfig(config, paths);
  const pid = spawnDetached(nodeBinary(paths), [path.join(paths.appDir, "server.js")], {
    cwd: paths.appDir,
    env,
    logFile: paths.appLog,
  });
  fs.writeFileSync(paths.pidFile, String(pid));
  return { started: true, port, pid };
}

export function stopApp(paths) {
  let stopped = false;
  try {
    const pid = Number(fs.readFileSync(paths.pidFile, "utf8").trim());
    if (Number.isInteger(pid) && pid > 0) {
      try {
        process.kill(pid);
        stopped = true;
      } catch {
        // Already gone.
      }
    }
  } catch {
    // No pid file.
  }
  fs.rmSync(paths.pidFile, { force: true });
  return stopped;
}

/**
 * Full managed install:
 * download PostgreSQL → init cluster → start → create DB → write config →
 * migrate. The caller starts the app afterwards.
 */
export async function installManagedDatabase({ manifest, target, paths, input, secret, password, onLog, onProgress }) {
  const cacheDir = runtimeCacheDir(paths);
  ensureDir(cacheDir);
  ensureDir(paths.logDir);

  const appPort = input.port;
  if (input.database.mode === "url") {
    const config = buildConfig({
      appPort,
      databaseMode: "external",
      databaseUrlValue: input.database.url,
      databaseUrlDirect: input.database.url,
      secret,
      storageDir: paths.storageDir,
      ai: input.ai,
    });
    await migrate({ paths, config, onLog });
    writeEnvFile(paths.configFile, config);
    clearPendingSecrets(paths);
    return { config, url: config.APP_URL };
  }

  await assertPostgresRuntimeUsable(manifest, target);
  const pgRoot = await ensureRuntime({
    manifest,
    name: "postgres",
    target,
    destination: paths.postgresDir,
    cacheDir,
    onProgress,
    onLog,
  });

  // A retry after a failed install reuses the existing cluster and its port:
  // re-initialising would fail and a new port would not match postgresql.conf.
  const pgPort = isClusterInitialised(paths.pgData)
    ? (readClusterPort(paths.pgData) ?? (await findFreePort(55432)))
    : await findFreePort(55432);
  onLog(`Using PostgreSQL port ${pgPort}.`);
  await initCluster({ pgRoot, dataDir: paths.pgData, password, port: pgPort, onLog });
  await startCluster({ pgRoot, dataDir: paths.pgData, logFile: paths.pgLog, onLog });
  await waitForPostgres({ pgRoot, port: pgPort, password });
  await ensureDatabase({ pgRoot, port: pgPort, password, onLog });

  const url = databaseUrl({ password, port: pgPort });
  const config = buildConfig({
    appPort,
    databaseMode: "managed",
    databaseUrlValue: url,
    databaseUrlDirect: url,
    secret,
    storageDir: paths.storageDir,
    managed: { port: pgPort, dataDir: paths.pgData, password },
    ai: input.ai,
  });
  await migrate({ paths, config, onLog });
  writeEnvFile(paths.configFile, config);
  clearPendingSecrets(paths);
  onLog("Configuration written.");
  return { config, url: config.APP_URL, pgRoot, pgPort, password };
}

/** Restart the managed cluster (upgrade/reboot path) and ensure it answers. */
export async function ensureManagedDatabaseRunning({ manifest, target, paths, config, onLog = () => {} }) {
  if (config.QTT_DB_MODE !== "managed") return;
  await assertPostgresRuntimeUsable(manifest, target);
  const pgRoot = await ensureRuntime({
    manifest,
    name: "postgres",
    target,
    destination: paths.postgresDir,
    cacheDir: runtimeCacheDir(paths),
    onLog,
  });
  await startCluster({ pgRoot, dataDir: paths.pgData, logFile: paths.pgLog, onLog });
  await waitForPostgres({ pgRoot, port: Number(config.QTT_PG_PORT), password: config.QTT_PG_PASSWORD });
  await ensureDatabase({ pgRoot, port: Number(config.QTT_PG_PORT), password: config.QTT_PG_PASSWORD, onLog });
}
