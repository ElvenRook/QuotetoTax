import "server-only";

import fs from "node:fs";
import path from "node:path";

/**
 * The build this process was started from.
 *
 * Desktop installs upgrade in place: the installer replaces the bundle while
 * the old server keeps running, so the previous process goes on serving its
 * in-memory build (stale UI, and potentially mixed chunks). The launcher
 * compares this value with the BUILD_ID on disk and restarts the app when they
 * differ.
 *
 * The value is captured once at boot (instrumentation.register) and cached in
 * `QTT_BUILD_ID`, never re-read per request: after an upgrade the new bundle is
 * already on disk, and a lazy read would let an old process claim to be new.
 */
export function captureBuildId(): string | null {
  if (process.env.QTT_BUILD_ID) return process.env.QTT_BUILD_ID;
  for (const distDir of [".next", ".next-dev", ".next-e2e"]) {
    try {
      const value = fs.readFileSync(path.join(process.cwd(), distDir, "BUILD_ID"), "utf8").trim();
      if (value) {
        process.env.QTT_BUILD_ID = value;
        return value;
      }
    } catch {
      // Not this dist directory (dev builds into .next-dev, Playwright .next-e2e).
    }
  }
  return null;
}

/** Build id of the running process; falls back to a read if boot missed it. */
export function runningBuildId(): string | null {
  return process.env.QTT_BUILD_ID || captureBuildId();
}
