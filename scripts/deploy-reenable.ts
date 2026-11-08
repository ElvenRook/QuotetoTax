/**
 * Deploy-time re-enable — one shot for everything paused before production.
 *
 *   npm run deploy:reenable                    # re-enable both, verify, warn if Ollama is down
 *   npx tsx scripts/deploy-reenable.ts --status  # report only; never changes anything
 *
 * What is paused (see "Paused until deploy" in docs/production-runbook.md):
 *   1. Ops agent fleet — `ops/logs/STOPPED` marker set + all four QTT-Ops-*
 *      Windows scheduled tasks deleted (local machine state; marker is
 *      gitignored, so nothing in the repo remembers it — this script does).
 *   2. strix.yml — disabled via `gh workflow disable strix.yml` (GitHub shows
 *      state `disabled_manually`).
 *
 * Re-enable does both, then verifies each step actually took effect instead of
 * trusting exit codes (the lesson from disable-agents.sh reporting success
 * while every task survived). It also probes local Ollama on :11434 — the
 * fleet fails every run (rc=1 ConnectionRefused) until Ollama is started.
 */
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { connect } from "node:net";
import path from "node:path";

const ROOT = path.join(import.meta.dirname ?? process.cwd(), "..");
const STOPPED_MARKER = path.join(ROOT, "ops", "logs", "STOPPED");
const ENABLE_SH = path.join(ROOT, "ops", "bin", "enable-agents.sh");
const TASK_NAMES = [
  "QTT-Ops-Watchdog",
  "QTT-Ops-BackupVerifier",
  "QTT-Ops-SecuritySentinel",
  "QTT-Ops-MaintenanceSteward",
] as const;
const OLLAMA_PORT = 11434;

type CmdResult = { ok: boolean; out: string };

/** Run a native command, capturing stdout+stderr. Never throws. */
function run(file: string, args: string[]): CmdResult {
  try {
    const out = execFileSync(file, args, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });
    return { ok: true, out: out ?? "" };
  } catch (e) {
    const err = e as { status?: number; stdout?: string; stderr?: string; message?: string };
    return { ok: false, out: `${err.stdout ?? ""}${err.stderr ?? err.message ?? ""}`.trim() };
  }
}

/** Git Bash location — `bash` is on PATH in Git's own shells but not always in npm's. */
function resolveBash(): string | null {
  for (const candidate of ["bash", "C:\\Program Files\\Git\\bin\\bash.exe", "C:\\Program Files (x86)\\Git\\bin\\bash.exe"]) {
    if (candidate !== "bash" && !existsSync(candidate)) continue;
    const probe = run(candidate, ["--version"]);
    if (probe.ok) return candidate;
  }
  return null;
}

/** Which QTT-Ops-* tasks are currently scheduled (null = query failed). */
function scheduledTasks(): string[] | null {
  const r = run("schtasks", ["/Query", "/FO", "CSV"]);
  if (!r.ok) return null;
  return r.out.split(/\r?\n/).filter((line) => TASK_NAMES.some((t) => line.includes(t)));
}

/** strix.yml workflow state via gh (`active`, `disabled_manually`, …; null = gh failed). */
function strixState(): string | null {
  const r = run("gh", ["workflow", "list", "--all", "--json", "name,path,state"]);
  if (!r.ok) return null;
  try {
    const list = JSON.parse(r.out) as Array<{ path?: string; name: string; state: string }>;
    const strix = list.find((w) => w.path === ".github/workflows/strix.yml" || w.name === "Pentest (Strix)");
    return strix?.state ?? null;
  } catch {
    return null;
  }
}

/** Is the local Ollama server accepting connections? */
function probeOllama(timeoutMs = 1500): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect({ port: OLLAMA_PORT, host: "127.0.0.1" });
    const done = (up: boolean) => {
      socket.destroy();
      resolve(up);
    };
    socket.setTimeout(timeoutMs);
    socket.once("connect", () => done(true));
    socket.once("timeout", () => done(false));
    socket.once("error", () => done(false));
  });
}

type Status = {
  stopped: boolean;
  tasks: string[] | null;
  strix: string | null;
  ollamaUp: boolean;
};

async function readStatus(): Promise<Status> {
  const [ollamaUp] = await Promise.all([probeOllama()]);
  return {
    stopped: existsSync(STOPPED_MARKER),
    tasks: scheduledTasks(),
    strix: strixState(),
    ollamaUp,
  };
}

function printStatus(s: Status): void {
  const paused = s.stopped && (s.tasks?.length ?? -1) === 0;
  console.log("Deploy-time pause status");
  console.log(`  STOPPED marker (ops/logs/STOPPED):  ${s.stopped ? "present" : "absent"}`);
  console.log(
    `  QTT-Ops-* scheduled tasks:          ${s.tasks === null ? "QUERY FAILED" : `${s.tasks.length} of 4 scheduled`}`,
  );
  console.log(`  strix.yml workflow state:           ${s.strix ?? "UNKNOWN (gh failed / not authenticated)"}`);
  console.log(
    `  Ollama :${OLLAMA_PORT}:                       ${s.ollamaUp ? "up" : "DOWN — fleet runs fail with ConnectionRefused until started"}`,
  );
  console.log("");
  if (paused && (s.strix === "disabled_manually" || s.strix === null)) {
    console.log("State: PAUSED (expected until production deploy). Re-enable with: npm run deploy:reenable");
  } else if (!paused && s.strix === "active") {
    console.log("State: ACTIVE — fleet and Strix are enabled.");
  } else {
    console.log("State: MIXED — see lines above.");
  }
}

async function main(): Promise<number> {
  const statusOnly = process.argv.includes("--status");
  const status = await readStatus();

  if (statusOnly) {
    printStatus(status);
    return 0;
  }

  console.log("Re-enabling everything paused for production deploy...\n");
  let failed = false;

  // 1) Ops fleet: remove STOPPED marker + reinstall the four scheduled tasks.
  const bash = resolveBash();
  if (!bash) {
    console.error("FAIL  Git Bash not found — cannot run ops/bin/enable-agents.sh");
    failed = true;
  } else {
    const r = run(bash, [ENABLE_SH]);
    console.log(`${r.ok ? "OK   " : "FAIL "} ops fleet: bash ops/bin/enable-agents.sh`);
    if (!r.ok) console.error(`      ${r.out}`);
    failed ||= !r.ok;
  }

  // 2) Strix: re-enable the GitHub workflow.
  const strix = run("gh", ["workflow", "enable", "strix.yml"]);
  console.log(`${strix.ok ? "OK   " : "FAIL "} strix: gh workflow enable strix.yml`);
  if (!strix.ok) console.error(`      ${strix.out}`);
  failed ||= !strix.ok;

  // 3) Verify — trust nothing until re-read from the system.
  console.log("");
  const after = await readStatus();
  const markerGone = !after.stopped;
  const allTasks = after.tasks !== null && after.tasks.length === TASK_NAMES.length;
  const strixActive = after.strix === "active";

  console.log(`${markerGone ? "OK   " : "FAIL "} verify: STOPPED marker removed`);
  console.log(
    `${allTasks ? "OK   " : "FAIL "} verify: all 4 QTT-Ops-* tasks scheduled (${after.tasks?.length ?? "?"} found)`,
  );
  console.log(
    `${strixActive ? "OK   " : after.strix === null ? "WARN " : "FAIL "} verify: strix.yml state = ${after.strix ?? "unknown"}`,
  );
  failed ||= !markerGone || !allTasks || (after.strix !== null && !strixActive);

  // 4) Ollama caveat — the fleet is useless without its local model server.
  if (!after.ollamaUp) {
    console.log(`\nWARNING: Ollama is not listening on :${OLLAMA_PORT}.`);
    console.log("  The watchdog/sentinel/verifier/steward will fail every run until Ollama is started");
    console.log("  (see docs/ops/agents.md — agents run ollama/gpt-oss:20b locally, no API key).");
  }

  console.log(failed ? "\nDONE WITH FAILURES — see FAIL lines above." : "\nDONE — fleet and Strix re-enabled and verified.");
  return failed ? 1 : 0;
}

main().then(
  (code) => process.exit(code),
  (err: unknown) => {
    console.error(err);
    process.exit(1);
  },
);
