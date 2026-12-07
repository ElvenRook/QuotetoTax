/**
 * Prune the standalone build output after `next build`.
 *
 * Why this exists: Turbopack's file tracer follows the statically-resolvable
 * STORAGE_DIR default (`<project>/data/attachments`) and copies every runtime
 * attachment into `.next/standalone/data`; it also carries the root `.env*`
 * files and the raw `src/**` TypeScript sources into the artifact.
 *
 * None of that belongs in a distributable:
 *   - `data/` is runtime user data (privacy leak + megabytes of dead weight),
 *   - `.env*` files are secrets,
 *   - the compiled server only reads `src/content/legal/*.md` and
 *     `docs/getting-started.md` from disk, never the `.ts` sources.
 *
 * Docker builds are unaffected (`data/` and `.env` are already dockerignored);
 * this keeps locally-built installers equally clean. Deletions are
 * idempotent and the script is a no-op when standalone output is absent.
 */
import fs from "node:fs";
import path from "node:path";

const distDir = process.env.NEXT_E2E_DIST ? ".next-e2e" : ".next";
const standalone = path.resolve(process.cwd(), distDir, "standalone");

if (!fs.existsSync(standalone)) {
  console.log(`[prune-standalone] no standalone output at ${standalone} - nothing to do`);
  process.exit(0);
}

let removedBytes = 0;
let removedEntries = 0;

function sizeOf(target) {
  let total = 0;
  const stack = [target];
  while (stack.length) {
    const current = stack.pop();
    let stat;
    try {
      stat = fs.lstatSync(current);
    } catch {
      continue;
    }
    if (stat.isDirectory()) {
      for (const entry of fs.readdirSync(current)) stack.push(path.join(current, entry));
    } else {
      total += stat.size;
    }
  }
  return total;
}

function exists(target) {
  try {
    fs.lstatSync(target);
    return true;
  } catch {
    return false;
  }
}

function remove(target) {
  if (!exists(target)) return;
  const bytes = sizeOf(target);
  fs.rmSync(target, { recursive: true, force: true });
  removedBytes += bytes;
  removedEntries += 1;
  console.log(
    `[prune-standalone] removed ${path.relative(standalone, target)} (${(bytes / 1024 / 1024).toFixed(2)} MB)`,
  );
}

// Runtime data and local artifacts the tracer may have pulled in.
for (const entry of [
  "data",
  "backups",
  "certificates",
  "qa-artifacts",
  "test-results",
  "playwright-report",
  "strix_runs",
  "scratch",
  ".next-dev",
  ".next-e2e",
]) {
  remove(path.join(standalone, entry));
}

// Secrets - env vars are supplied by the service/installer at runtime.
for (const entry of fs.readdirSync(standalone)) {
  if (entry === ".env" || entry.startsWith(".env.")) remove(path.join(standalone, entry));
}

// Raw sources: keep only the markdown read at request time.
const srcDir = path.join(standalone, "src");
if (fs.existsSync(srcDir)) {
  const keep = path.join(srcDir, "content", "legal");
  for (const entry of fs.readdirSync(srcDir)) {
    const target = path.join(srcDir, entry);
    if (entry === "content") {
      for (const child of fs.readdirSync(target)) {
        const childTarget = path.join(target, child);
        if (childTarget !== keep) remove(childTarget);
      }
    } else {
      remove(target);
    }
  }
}

console.log(
  `[prune-standalone] done - ${removedEntries} path(s), ${(removedBytes / 1024 / 1024).toFixed(2)} MB removed`,
);
