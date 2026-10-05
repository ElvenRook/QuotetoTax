import { createHash } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..", "..");
const WATCH_DIR = join(ROOT, "docs", "hmrc-watch");
const SOURCES_FILE = join(WATCH_DIR, "sources.json");
const SNAPSHOT_FILE = join(WATCH_DIR, "snapshot.json");
const UPDATES_DIR = join(WATCH_DIR, "updates");
const CONTENT_API = "https://www.gov.uk/api/content";
const SEARCH_API = "https://www.gov.uk/api/search.json";
const USER_AGENT = "quotetotax-hmrc-watch/1.0 (+https://github.com/ElvenRook/QuotetoTax)";

/** sha256 hex of a UTF-8 string — the canonical page-identity hash. */
export function hashContent(text) {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

/**
 * Extract the hashable content payload from a GOV.UK Content API document.
 * `answer` pages carry `details.body`; `guide` pages carry `details.parts`
 * (each with its own body). Returns null when neither holds usable content
 * (page moved / schema changed) so the caller can fail loudly.
 */
export function extractContentPayload(doc) {
  const details = doc && typeof doc === "object" ? doc.details : undefined;
  if (!details || typeof details !== "object") return null;
  if (typeof details.body === "string" && details.body.length > 0) {
    return { payload: details.body, hashMode: "details.body" };
  }
  if (Array.isArray(details.parts) && details.parts.length > 0) {
    const parts = details.parts.filter(
      (p) => p && typeof p === "object" && typeof p.body === "string" && p.body.length > 0,
    );
    if (parts.length === 0) return null;
    const payload = JSON.stringify(parts.map((p) => [p.slug ?? null, p.title ?? null, p.body]));
    return { payload, hashMode: "details.parts" };
  }
  return null;
}

/**
 * UK tax-year key (6 Apr-based): the ending year of the tax year containing
 * `date` — 6 Apr 2026 – 5 Apr 2027 → 2027. Matches the TAX_RATES map keys.
 */
export function currentTaxYearKey(date = new Date()) {
  const y = date.getFullYear();
  const m = date.getMonth() + 1;
  const d = date.getDate();
  return m > 4 || (m === 4 && d >= 6) ? y + 1 : y;
}

/**
 * Parse the year keys out of the TAX_RATES map in self-assessment.ts.
 * Keys sit at exactly two-space indent (`  2027: {`); nested student-loan
 * objects are four-space indented and never numeric. Returns [] if the
 * TAX_RATES declaration cannot be found (schema drift → caller warns).
 */
export function parseTaxRateYears(sourceText) {
  const start = sourceText.search(/const\s+TAX_RATES\s*:/);
  if (start === -1) return [];
  const end = sourceText.indexOf("\n};", start);
  const block = sourceText.slice(start, end === -1 ? undefined : end);
  const years = [];
  for (const m of block.matchAll(/^\s{2}(\d{4}):\s*\{$/gm)) years.push(Number(m[1]));
  return [...new Set(years)].sort((a, b) => a - b);
}

/**
 * Synthetic WARN: the current tax year is absent from TAX_RATES (or the map
 * could not be parsed). Returns a markdown warning string, or null when safe.
 */
export function taxYearWarning(years, date = new Date()) {
  if (!years || years.length === 0) {
    return "Could not parse any year keys from `TAX_RATES` in `src/server/self-assessment.ts` — the map structure may have changed; verify `parseTaxRateYears()` still matches it.";
  }
  const key = currentTaxYearKey(date);
  if (years.includes(key)) return null;
  const label = `${key - 1}/${String(key).slice(-2)}`;
  return `Current UK tax year **${label}** (TAX_RATES key \`${key}\`) is missing from \`TAX_RATES\` in \`src/server/self-assessment.ts\` — \`getTaxRates()\` will silently reuse the latest known year (${Math.max(...years)}).`;
}

/**
 * Diff a live fetch result against the committed snapshot.
 * `changed` = existing source whose hash or document_type moved,
 * `added` = source in manifest but not yet in snapshot,
 * `removed` = source in snapshot but no longer in the manifest,
 * `newAnnouncements` = fetched announcements not present in the snapshot.
 */
export function diffSnapshots(oldSnapshot, newState) {
  const oldSources = (oldSnapshot && oldSnapshot.sources) || {};
  const changed = [];
  const added = [];
  for (const [id, next] of Object.entries(newState.sources)) {
    const prev = oldSources[id];
    if (!prev) {
      added.push(id);
      continue;
    }
    if (prev.hash !== next.hash || prev.documentType !== next.documentType) changed.push(id);
  }
  const removed = Object.keys(oldSources).filter((id) => !(id in newState.sources));
  const oldLinks = new Set(
    ((oldSnapshot && oldSnapshot.announcements) || []).map((a) => a && a.link),
  );
  const newAnnouncements = (newState.announcements || []).filter(
    (a) => a && !oldLinks.has(a.link),
  );
  return { changed, added, removed, newAnnouncements };
}

/** Render the issue/digest markdown for a change-detected run. */
export function renderDigest({ month, generatedAt, changedSources, newAnnouncements, warnings }) {
  const lines = [];
  lines.push(`# HMRC update detected — ${month}`, "");
  lines.push(
    `> Automated digest from \`scripts/hmrc-watch/check.mjs\` · run ${generatedAt}`,
    "> Scope: tax rates & thresholds, deadlines & guidance. Issue-only — a human reviews; nothing is auto-installed.",
    "",
  );
  if (changedSources.length > 0) {
    lines.push("## Changed GOV.UK pages", "");
    for (const s of changedSources) {
      lines.push(`### ${s.label} (\`${s.path}\`)`);
      lines.push(`- https://www.gov.uk${s.path}`);
      lines.push(`- content hash changed (document type: \`${s.documentType}\`)`);
      if (s.affected && s.affected.length > 0) {
        lines.push("- Review:");
        for (const a of s.affected) lines.push(`  - \`${a}\``);
      }
      lines.push("");
    }
  }
  if (newAnnouncements.length > 0) {
    lines.push("## New HMRC announcements since last snapshot", "");
    for (const a of newAnnouncements) {
      const date = typeof a.publicTimestamp === "string" ? a.publicTimestamp.slice(0, 10) : "";
      lines.push(`- [${a.title}](https://www.gov.uk${a.link})${date ? ` — ${date}` : ""}`);
    }
    lines.push("");
  }
  if (warnings.length > 0) {
    lines.push("## ⚠️ Warnings", "");
    for (const w of warnings) lines.push(`- ${w}`);
    lines.push("");
  }
  lines.push("## Next steps", "");
  lines.push("1. Compare each linked page against the current constants (this watcher never edits code).");
  lines.push("2. Update the listed files/tests if rates, thresholds or deadlines changed.");
  lines.push(
    "3. Refresh the baseline: `node scripts/hmrc-watch/check.mjs --write` and commit `docs/hmrc-watch/**`.",
  );
  lines.push("4. Close this issue when done.", "");
  return lines.join("\n");
}

/** Render the issue markdown for a source failure (page moved / no baseline). */
export function renderSourceFailure({ month, generatedAt, failures, hint }) {
  const lines = [];
  lines.push(`# HMRC watcher source failure — ${month}`, "");
  lines.push(
    `> \`scripts/hmrc-watch/check.mjs\` failed at ${generatedAt}.`,
    "> The page may have moved or GOV.UK may have changed its content schema.",
    "",
  );
  lines.push("| Source | Problem |", "| --- | --- |");
  for (const f of failures) {
    const name = f.path && f.path.startsWith("/") ? `\`${f.id}\` — https://www.gov.uk${f.path}` : `\`${f.id}\``;
    lines.push(`| ${name} | ${f.problem} |`);
  }
  lines.push("", `**Action:** ${hint}`, "");
  return lines.join("\n");
}

function readOption(argv, name) {
  const eq = argv.find((a) => a.startsWith(`${name}=`));
  if (eq) return eq.slice(name.length + 1);
  const i = argv.indexOf(name);
  if (i !== -1 && argv[i + 1]) return argv[i + 1];
  return null;
}

function writeGhOutput(status) {
  const file = process.env.GITHUB_OUTPUT;
  if (!file) return;
  try {
    appendFileSync(file, `status=${status}\n`, "utf8");
  } catch {
    // Never fail the run because of output plumbing.
  }
}

async function fetchJson(url) {
  return fetch(url, { headers: { "user-agent": USER_AGENT, accept: "application/json" } });
}

async function run(argv) {
  const write = argv.includes("--write");
  const digestOut = readOption(argv, "--digest-out");
  const generatedAt = new Date().toISOString();
  const month = generatedAt.slice(0, 7);
  const manifest = JSON.parse(readFileSync(SOURCES_FILE, "utf8"));

  const failures = [];
  const transient = [];
  const sources = {};

  for (const src of manifest.contentSources) {
    let res;
    try {
      res = await fetchJson(`${CONTENT_API}${src.path}`);
    } catch (e) {
      transient.push(`${src.id}: ${e.message}`);
      continue;
    }
    if (res.status === 404 || res.status === 410) {
      failures.push({ id: src.id, path: src.path, problem: `HTTP ${res.status} — page moved or removed` });
      continue;
    }
    if (res.status !== 200) {
      transient.push(`${src.id}: HTTP ${res.status}`);
      continue;
    }
    let doc;
    try {
      doc = await res.json();
    } catch {
      transient.push(`${src.id}: invalid JSON from Content API`);
      continue;
    }
    const extracted = extractContentPayload(doc);
    if (!extracted) {
      failures.push({
        id: src.id,
        path: src.path,
        problem: "HTTP 200 but no usable content (missing details.body and details.parts)",
      });
      continue;
    }
    sources[src.id] = {
      hash: hashContent(extracted.payload),
      hashMode: extracted.hashMode,
      documentType: typeof doc.document_type === "string" ? doc.document_type : "unknown",
      fetchedAt: generatedAt,
    };
  }

  let announcements = [];
  const annCfg = manifest.announcements || {};
  if (annCfg.enabled !== false) {
    const params = new URLSearchParams({
      count: String(annCfg.count ?? 15),
      filter_organisations: annCfg.filterOrganisations ?? "hm-revenue-customs",
      order: annCfg.order ?? "-public_timestamp",
    });
    try {
      const res = await fetchJson(`${SEARCH_API}?${params}`);
      if (!res.ok) {
        transient.push(`announcements: HTTP ${res.status}`);
      } else {
        const json = await res.json();
        const seen = new Set();
        for (const r of Array.isArray(json.results) ? json.results : []) {
          if (!r || typeof r.link !== "string" || seen.has(r.link)) continue;
          seen.add(r.link);
          announcements.push({
            link: r.link,
            title: typeof r.title === "string" && r.title ? r.title : r.link,
            publicTimestamp: typeof r.public_timestamp === "string" ? r.public_timestamp : "",
          });
        }
      }
    } catch (e) {
      transient.push(`announcements: ${e.message}`);
    }
  }

  if (failures.length > 0) {
    const body = renderSourceFailure({
      month,
      generatedAt,
      failures,
      hint: "Verify the page in a browser, then fix or remove the entry in `docs/hmrc-watch/sources.json` and re-run `node scripts/hmrc-watch/check.mjs --write`. Nothing was written.",
    });
    if (digestOut) writeFileSync(digestOut, `${body}\n`, "utf8");
    console.log(body);
    writeGhOutput("source_failed");
    process.exitCode = 2;
    return;
  }

  if (transient.length > 0) {
    console.error("[hmrc-watch] transient fetch error (retry later, no issue opened):");
    for (const t of transient) console.error(`  - ${t}`);
    writeGhOutput("fetch_error");
    process.exitCode = 1;
    return;
  }

  const snapshotExists = existsSync(SNAPSHOT_FILE);
  if (!snapshotExists && write) {
    mkdirSync(WATCH_DIR, { recursive: true });
    const snapshot = { version: 1, generatedAt, sources, announcements };
    writeFileSync(SNAPSHOT_FILE, `${JSON.stringify(snapshot, null, 2)}\n`, "utf8");
    console.log(`[hmrc-watch] baseline written: ${SNAPSHOT_FILE} (${Object.keys(sources).length} sources, ${announcements.length} announcements)`);
    writeGhOutput("unchanged");
    return;
  }
  if (!snapshotExists) {
    const body = renderSourceFailure({
      month,
      generatedAt,
      failures: [{ id: "snapshot", path: "", problem: "docs/hmrc-watch/snapshot.json missing" }],
      hint: "Run `node scripts/hmrc-watch/check.mjs --write` locally and commit the generated snapshot as the baseline.",
    });
    if (digestOut) writeFileSync(digestOut, `${body}\n`, "utf8");
    console.log(body);
    writeGhOutput("no_baseline");
    process.exitCode = 2;
    return;
  }

  const warnings = [];
  if (manifest.taxRates && manifest.taxRates.file) {
    try {
      const text = readFileSync(join(ROOT, manifest.taxRates.file), "utf8");
      const warning = taxYearWarning(parseTaxRateYears(text), new Date());
      if (warning) warnings.push(warning);
    } catch (e) {
      transient.push(`taxRates: ${e.message}`);
      console.error(`[hmrc-watch] cannot read TAX_RATES source: ${e.message}`);
      writeGhOutput("fetch_error");
      process.exitCode = 1;
      return;
    }
  }

  const oldSnapshot = JSON.parse(readFileSync(SNAPSHOT_FILE, "utf8"));
  const diff = diffSnapshots(oldSnapshot, { sources, announcements });

  const manifestById = new Map(manifest.contentSources.map((s) => [s.id, s]));
  const changedSources = [...diff.added, ...diff.changed].map((id) => {
    const s = manifestById.get(id);
    return {
      id,
      label: (s && s.label) || id,
      path: (s && s.path) || "",
      documentType: sources[id] ? sources[id].documentType : "unknown",
      affected: (s && s.affected) || [],
    };
  });

  const removedSources = diff.removed.map((id) => {
    const s = manifestById.get(id);
    return {
      id,
      label: (s && s.label) || id,
      path: (s && s.path) || "",
      documentType: "removed from manifest",
      affected: ["Snapshot entry no longer in sources.json — re-baseline with `--write`."],
    };
  });

  const changed =
    changedSources.length > 0 ||
    removedSources.length > 0 ||
    diff.newAnnouncements.length > 0 ||
    warnings.length > 0;

  if (!changed) {
    console.log("no changes");
    writeGhOutput("unchanged");
    return;
  }

  const digest = renderDigest({
    month,
    generatedAt,
    changedSources: [...changedSources, ...removedSources],
    newAnnouncements: diff.newAnnouncements,
    warnings,
  });

  if (digestOut) writeFileSync(digestOut, `${digest}\n`, "utf8");

  if (write) {
    mkdirSync(UPDATES_DIR, { recursive: true });
    const digestPath = join(UPDATES_DIR, `${month}.md`);
    writeFileSync(digestPath, `${digest}\n`, "utf8");
    const snapshot = { version: 1, generatedAt, sources, announcements };
    writeFileSync(SNAPSHOT_FILE, `${JSON.stringify(snapshot, null, 2)}\n`, "utf8");
    console.log(
      `[hmrc-watch] changes written: snapshot.json + ${digestPath} (commit docs/hmrc-watch/**)`,
    );
  } else {
    console.log(digest);
  }
  writeGhOutput("changed");
}

const invokedDirectly =
  typeof process.argv[1] === "string" && import.meta.url === pathToFileURL(process.argv[1]).href;
if (invokedDirectly) {
  run(process.argv.slice(2)).catch((err) => {
    console.error(`[hmrc-watch] fatal: ${err && err.stack ? err.stack : err}`);
    writeGhOutput("fetch_error");
    process.exitCode = 1;
  });
}
