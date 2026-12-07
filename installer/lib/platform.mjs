import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";

/**
 * Per-OS locations, port helpers, health probes and browser launching.
 *
 * Everything here is dependency-free so the launcher can run on the bundled
 * Node runtime before the app's own node_modules exist.
 */

export function defaultDataDir(platform = process.platform, env = process.env, home = os.homedir()) {
  if (env.QTT_DATA_DIR) return path.resolve(env.QTT_DATA_DIR);
  if (platform === "win32") {
    return path.join(env.LOCALAPPDATA || path.join(home, "AppData", "Local"), "QuotetoTax");
  }
  if (platform === "darwin") {
    return path.join(home, "Library", "Application Support", "QuotetoTax");
  }
  return path.join(env.XDG_DATA_HOME || path.join(home, ".local", "share"), "quotetotax");
}

/** Absolute paths used by the launcher, derived from the bundle + data root. */
export function bundlePaths(bundleRoot, dataDir) {
  return {
    bundleRoot,
    dataDir,
    configFile: path.join(dataDir, "config.env"),
    logDir: path.join(dataDir, "logs"),
    appLog: path.join(dataDir, "logs", "app.log"),
    setupLog: path.join(dataDir, "logs", "setup.log"),
    pgData: path.join(dataDir, "pgdata"),
    pgLog: path.join(dataDir, "logs", "postgres.log"),
    storageDir: path.join(dataDir, "attachments"),
    pidFile: path.join(dataDir, "app.pid"),
    appDir: path.join(bundleRoot, "app"),
    launcherDir: path.join(bundleRoot, "launcher"),
    runtimeDir: path.join(bundleRoot, "runtime"),
    nodeDir: path.join(bundleRoot, "runtime", "node"),
    // PostgreSQL is downloaded on first run, so it lives with the data (writable)
    // rather than inside a possibly read-only or replaced program folder.
    postgresDir: path.join(dataDir, "runtime", "postgresql"),
    prismaDir: path.join(bundleRoot, "prisma"),
    manifestFile: path.join(bundleRoot, "runtime-manifest.json"),
    versionFile: path.join(bundleRoot, "VERSION"),
  };
}

export function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function isPortFree(port, host = "127.0.0.1") {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once("error", () => resolve(false));
    server.once("listening", () => server.close(() => resolve(true)));
    server.listen({ port, host });
  });
}

export async function findFreePort(start, host = "127.0.0.1") {
  for (let port = start; port < start + 100; port++) {
    if (await isPortFree(port, host)) return port;
  }
  throw new Error(`No free port available from ${start}.`);
}

export async function waitForHealth(port, { timeoutMs = 90_000, intervalMs = 750 } = {}) {
  const deadline = Date.now() + timeoutMs;
  let lastError = "";
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/api/health`, {
        signal: AbortSignal.timeout(5000),
      });
      if (response.ok) {
        const body = await response.json().catch(() => ({}));
        if (body.status === "ok") return body;
        lastError = `status=${body.status ?? "unknown"}`;
      } else {
        lastError = `HTTP ${response.status}`;
      }
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
  throw new Error(`App did not become healthy on port ${port} (${lastError}).`);
}

export function openBrowser(url) {
  const platform = process.platform;
  const command = platform === "win32" ? "cmd" : platform === "darwin" ? "open" : "xdg-open";
  const args = platform === "win32" ? ["/c", "start", "", url] : [url];
  return new Promise((resolve) => {
    const child = spawn(command, args, { detached: true, stdio: "ignore", windowsHide: true });
    child.on("error", () => resolve(false));
    child.on("spawn", () => {
      child.unref();
      resolve(true);
    });
  });
}
