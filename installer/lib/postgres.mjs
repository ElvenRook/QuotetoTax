import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { run } from "./process.mjs";

/**
 * Managed PostgreSQL lifecycle (the default first-install path).
 *
 * Binaries come from the verified EDB archive in the runtime manifest, the
 * cluster lives in the user's data directory, and it listens on loopback only.
 * No Windows service / launchd daemon is required for v1: `pg_ctl` runs the
 * server in the background and the launcher stops it with `stop`.
 */

const DB_USER = "quotetotax";
const DB_NAME = "quotetotax";
const PG_MAJOR = 17;

export { DB_USER, DB_NAME, PG_MAJOR };

export function pgTool(pgRoot, tool, platform = process.platform) {
  return path.join(pgRoot, "bin", `${tool}${platform === "win32" ? ".exe" : ""}`);
}

export function isClusterInitialised(dataDir) {
  return fs.existsSync(path.join(dataDir, "PG_VERSION"));
}

/** Port recorded in postgresql.conf (used when retrying a partial install). */
export function readClusterPort(dataDir) {
  try {
    const conf = fs.readFileSync(path.join(dataDir, "postgresql.conf"), "utf8");
    const match = conf.match(/^\s*port\s*=\s*'?(\d+)'?\s*$/m);
    return match ? Number(match[1]) : null;
  } catch {
    return null;
  }
}

function localEnv(password) {
  return {
    ...process.env,
    PGPASSWORD: password,
    PGSSLMODE: "disable",
    PGCONNECT_TIMEOUT: "10",
  };
}

/**
 * Create a fresh cluster. `initdb` refuses a non-empty directory, so this is
 * only called when `isClusterInitialised` is false (fresh data dir).
 */
export async function initCluster({ pgRoot, dataDir, password, port, onLog = () => {} }) {
  if (isClusterInitialised(dataDir)) return { created: false };
  if (fs.existsSync(dataDir) && fs.readdirSync(dataDir).length > 0) {
    throw new Error(`Refusing to initialise PostgreSQL in a non-empty directory: ${dataDir}`);
  }
  fs.mkdirSync(dataDir, { recursive: true });

  const passwordFile = path.join(os.tmpdir(), `qtt-pg-password-${process.pid}-${Date.now()}`);
  fs.writeFileSync(passwordFile, password, { mode: 0o600 });
  const initdb = pgTool(pgRoot, "initdb");
  const baseArgs = [
    "-D",
    dataDir,
    "-U",
    DB_USER,
    "--auth=scram-sha-256",
    `--pwfile=${passwordFile}`,
    "--encoding=UTF8",
  ];
  try {
    try {
      await run(initdb, [...baseArgs, "--locale=C"], { onStdout: onLog, onStderr: onLog });
    } catch (error) {
      // Some Windows builds reject the C locale name; --no-locale is the
      // portable equivalent (still UTF8, binary-safe collation).
      onLog("Retrying initdb with the portable locale…");
      await run(initdb, [...baseArgs, "--no-locale"], { onStdout: onLog, onStderr: onLog });
      void error;
    }
  } finally {
    fs.rmSync(passwordFile, { force: true });
  }

  fs.appendFileSync(
    path.join(dataDir, "postgresql.conf"),
    [
      "",
      "# --- QuotetoTax managed cluster ---",
      "listen_addresses = '127.0.0.1'",
      `port = ${port}`,
      "password_encryption = 'scram-sha-256'",
      "max_connections = 50",
      "",
    ].join("\n"),
  );
  return { created: true };
}

export async function clusterStatus(pgRoot, dataDir) {
  try {
    await run(pgTool(pgRoot, "pg_ctl"), ["-D", dataDir, "status"]);
    return true;
  } catch {
    return false;
  }
}

/**
 * pg_ctl daemonises PostgreSQL on start. If its output were piped, the server
 * would inherit the pipe and Node would wait for an EOF that never comes, so
 * pg_ctl's own output goes to a separate control log. It cannot share the
 * server log passed via `-l`: Windows refuses the second open.
 */
async function runPgCtl(pgRoot, args, logFile) {
  fs.mkdirSync(path.dirname(logFile), { recursive: true });
  const ctlLog = logFile.replace(/\.log$/i, "") + "-ctl.log";
  const fd = fs.openSync(ctlLog, "a");
  try {
    await run(pgTool(pgRoot, "pg_ctl"), args, { stdio: ["ignore", fd, fd] });
  } catch (error) {
    let tail = "";
    for (const file of [ctlLog, logFile]) {
      try {
        tail += `\n--- ${path.basename(file)} ---\n${fs.readFileSync(file, "utf8").split(/\r?\n/).slice(-15).join("\n")}`;
      } catch {
        // No readable log.
      }
    }
    throw new Error(`${error.message}${tail}`);
  } finally {
    fs.closeSync(fd);
  }
}

export async function startCluster({ pgRoot, dataDir, logFile }) {
  if (await clusterStatus(pgRoot, dataDir)) return { started: false };
  await runPgCtl(pgRoot, ["-D", dataDir, "-l", logFile, "-w", "-t", "90", "start"], logFile);
  return { started: true };
}

export async function stopCluster({ pgRoot, dataDir, logFile = path.join(dataDir, "postgres.log") }) {
  if (!(await clusterStatus(pgRoot, dataDir))) return { stopped: false };
  await runPgCtl(pgRoot, ["-D", dataDir, "-m", "fast", "-w", "-t", "90", "stop"], logFile);
  return { stopped: true };
}

async function databaseExists({ pgRoot, port, password }) {
  try {
    const { stdout } = await run(
      pgTool(pgRoot, "psql"),
      [
        "-h",
        "127.0.0.1",
        "-p",
        String(port),
        "-U",
        DB_USER,
        "-d",
        "postgres",
        "-tAc",
        `SELECT 1 FROM pg_database WHERE datname = '${DB_NAME}'`,
      ],
      { env: localEnv(password) },
    );
    return stdout.trim() === "1";
  } catch {
    return false;
  }
}

export async function ensureDatabase({ pgRoot, port, password, onLog = () => {} }) {
  if (await databaseExists({ pgRoot, port, password })) return { created: false };
  onLog(`Creating database "${DB_NAME}"…`);
  await run(
    pgTool(pgRoot, "createdb"),
    ["-h", "127.0.0.1", "-p", String(port), "-U", DB_USER, "--encoding=UTF8", DB_NAME],
    { env: localEnv(password) },
  );
  return { created: true };
}

/** Wait until the server accepts connections (pg_ctl -w covers most of it). */
export async function waitForPostgres({ pgRoot, port, password, timeoutMs = 60_000 }) {
  const deadline = Date.now() + timeoutMs;
  let lastError = "";
  while (Date.now() < deadline) {
    try {
      await run(
        pgTool(pgRoot, "pg_isready"),
        ["-h", "127.0.0.1", "-p", String(port), "-U", DB_USER, "-t", "5"],
        { env: localEnv(password) },
      );
      return;
    } catch (error) {
      lastError = error.message;
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
  throw new Error(`PostgreSQL did not become ready: ${lastError}`);
}
