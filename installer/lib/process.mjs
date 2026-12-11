import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

/** Run a command to completion, capturing output and rejecting on non-zero. */
export function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: options.cwd,
      env: options.env,
      windowsHide: true,
      // Daemonising tools (pg_ctl) can leave a grandchild holding inherited
      // pipes, so callers may pass file descriptors instead of "pipe".
      stdio: options.stdio ?? [options.input !== undefined ? "pipe" : "ignore", "pipe", "pipe"],
    });
    if (options.input !== undefined) child.stdin?.end(String(options.input));
    let stdout = "";
    let stderr = "";
    child.stdout?.on("data", (chunk) => {
      stdout += String(chunk);
      options.onStdout?.(String(chunk));
    });
    child.stderr?.on("data", (chunk) => {
      stderr += String(chunk);
      options.onStderr?.(String(chunk));
    });
    child.on("error", (error) => {
      reject(Object.assign(error, { stdout, stderr, command, args }));
    });
    child.on("close", (code) => {
      if (code === 0) {
        resolve({ code, stdout, stderr });
        return;
      }
      reject(
        Object.assign(new Error(`${command} ${args.join(" ")} exited with ${code}\n${stderr.trim() || stdout.trim()}`), {
          code,
          stdout,
          stderr,
          command,
          args,
        }),
      );
    });
  });
}

/** Spawn a detached process with output redirected to a file; returns its pid. */
export function spawnDetached(command, args, { cwd, env, logFile }) {
  fs.mkdirSync(path.dirname(logFile), { recursive: true });
  const fd = fs.openSync(logFile, "a");
  try {
    const child = spawn(command, args, {
      cwd,
      env,
      detached: true,
      windowsHide: true,
      stdio: ["ignore", fd, fd],
    });
    child.unref();
    return child.pid;
  } finally {
    fs.closeSync(fd);
  }
}
