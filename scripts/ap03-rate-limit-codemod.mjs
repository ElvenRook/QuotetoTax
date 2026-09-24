/**
 * AP-03 codemod: insert a baseline rate-limit guard into mutating API route
 * handlers that currently lack `rateLimitHeaders`.
 *
 * - Only touches `export async function POST|PUT|PATCH|DELETE`
 * - Inserts after the first `authorizeOrg(` line inside that function
 *   (or after `await requireOrg()` when no authorizeOrg)
 * - Adds the rateLimitHeaders import when missing
 * - Skips files that already contain rateLimitHeaders
 * - Dry-run by default; pass --apply to write
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const apply = process.argv.includes("--apply");

const targets = [
  "src/app/api/api-keys/[id]/route.ts",
  "src/app/api/assets/[id]/dispose/route.ts",
  "src/app/api/assets/[id]/route.ts",
  "src/app/api/bank-transactions/[id]/match/route.ts",
  "src/app/api/bank-transactions/[id]/suggest/route.ts",
  "src/app/api/bank-transactions/[id]/unmatch/route.ts",
  "src/app/api/bank-transactions/bulk-match/route.ts",
  "src/app/api/business/logo/route.ts",
  "src/app/api/category-mappings/[lineItemCategoryId]/route.ts",
  "src/app/api/category-mappings/route.ts",
  "src/app/api/certificates/[id]/route.ts",
  "src/app/api/certificates/[id]/share/route.ts",
  "src/app/api/certificates/[id]/sign/route.ts",
  "src/app/api/certificates/[id]/upload/route.ts",
  "src/app/api/certificates/create/route.ts",
  "src/app/api/certificates/route.ts",
  "src/app/api/clients/[id]/route.ts",
  "src/app/api/clients/[id]/teams/route.ts",
  "src/app/api/clients/custom-fields/[id]/route.ts",
  "src/app/api/credit-notes/[id]/route.ts",
  "src/app/api/gps-logs/route.ts",
  "src/app/api/import/providers/[provider]/disconnect/route.ts",
  "src/app/api/import/providers/[provider]/import/route.ts",
  "src/app/api/invoices/[id]/pay/route.ts",
  "src/app/api/invoices/[id]/reminders/[reminderId]/route.ts",
  "src/app/api/invoices/[id]/sms/route.ts",
  "src/app/api/jobs/[id]/assets/[assetId]/route.ts",
  "src/app/api/jobs/[id]/route.ts",
  "src/app/api/notifications/preferences/route.ts",
  "src/app/api/notifications/route.ts",
  "src/app/api/portal/auth/signout/route.ts",
  "src/app/api/quotations/[id]/duplicate/route.ts",
  "src/app/api/quotations/[id]/requote/route.ts",
  "src/app/api/quotations/[id]/revisions/route.ts",
  "src/app/api/quotations/[id]/sms/route.ts",
  "src/app/api/receipts/[id]/route.ts",
  "src/app/api/recurring-invoices/[id]/route.ts",
  "src/app/api/self-assessment/[taxYear]/adjustments/route.ts",
  "src/app/api/self-assessment/[taxYear]/capital-allowances/route.ts",
  "src/app/api/self-assessment/[taxYear]/capital-gains/route.ts",
  "src/app/api/self-assessment/[taxYear]/dividends/route.ts",
  "src/app/api/self-assessment/[taxYear]/employments/route.ts",
  "src/app/api/self-assessment/[taxYear]/gift-aid/route.ts",
  "src/app/api/self-assessment/[taxYear]/pensions/route.ts",
  "src/app/api/self-assessment/[taxYear]/properties/route.ts",
  "src/app/api/self-assessment/[taxYear]/savings/route.ts",
  "src/app/api/self-assessment/[taxYear]/tax-identity/route.ts",
  "src/app/api/settings/integrations/[provider]/route.ts",
  "src/app/api/settings/sms-config/route.ts",
  "src/app/api/settings/test-sms/route.ts",
  "src/app/api/stripe/webhook/route.ts",
  "src/app/api/supplier-bills/[id]/route.ts",
  "src/app/api/supplier-bills/route.ts",
  "src/app/api/tax-quarters/[id]/expenses/[expenseId]/receipt/route.ts",
  "src/app/api/tax-quarters/[id]/expenses/[expenseId]/route.ts",
  "src/app/api/tax-quarters/[id]/expenses/route.ts",
  "src/app/api/tax-quarters/[id]/route.ts",
  "src/app/api/tax-quarters/route.ts",
  "src/app/api/team-members/[id]/permissions/route.ts",
  "src/app/api/team/active/route.ts",
  "src/app/api/team/invite/route.ts",
  "src/app/api/time-entries/[id]/route.ts",
  "src/app/api/time-entries/[id]/stop/route.ts",
  "src/app/api/time-entries/route.ts",
  "src/app/api/time-tracking/settings/route.ts",
];

const MUTATING_EXPORT =
  /export async function (POST|PUT|PATCH|DELETE)\s*(\([^)]*\)|\w+)\s*(?::\s*[^{]+)?\s*\{/g;

function ensureImport(src) {
  if (src.includes('from "@/server/rate-limit"')) return src;
  // Insert after last existing import from @/server/*
  const lines = src.split("\n");
  let lastImport = -1;
  for (let i = 0; i < lines.length; i++) {
    if (/^import .* from ["']/.test(lines[i])) lastImport = i;
  }
  const importLine =
    'import { rateLimitHeaders } from "@/server/rate-limit";';
  if (lastImport === -1) return importLine + "\n" + src;
  lines.splice(lastImport + 1, 0, importLine);
  return lines.join("\n");
}

/** Find the anchor line index inside [start, end) and build insert text. */
function buildGuard(fnBody, method) {
  const bucket = `mut:${method.toLowerCase()}`;
  // Detect the OrgContext variable name used in this function
  let memberExpr = '"anon"';
  const orgAssign = fnBody.match(/const (orgCtx|org)\s*=\s*await requireOrg\(\)/);
  if (orgAssign) {
    memberExpr = `${orgAssign[1]}.memberId`;
  } else if (/\borgCtx\b/.test(fnBody)) {
    memberExpr = "orgCtx.memberId";
  } else if (/\bconst \{[^}]*\borg\b/.test(fnBody) || /\borg\.businessId\b/.test(fnBody)) {
    memberExpr = "org.memberId";
  } else if (/\bsession\b/.test(fnBody) && /session\.user\.id/.test(fnBody)) {
    memberExpr = "session.user.id";
  }
  const insert =
    `\n    const _rl = rateLimitHeaders(\`${bucket}:\${${memberExpr}}\`, { limit: 60, windowMs: 60_000 });\n` +
    `    if (_rl) return _rl;\n`;

  if (/authorizeOrg\(/.test(fnBody)) {
    return { anchorPattern: /authorizeOrg\([^;]*\);/, insert };
  }
  if (/await requireOrg\(\)/.test(fnBody)) {
    return { anchorPattern: /await requireOrg\(\);/, insert };
  }
  return null;
}

let changed = 0;
let skipped = 0;
const problems = [];

for (const rel of targets) {
  const full = join(root, rel);
  if (!existsSync(full)) {
    problems.push(`missing: ${rel}`);
    continue;
  }
  let src = readFileSync(full, "utf8");
  if (src.includes("rateLimitHeaders")) {
    skipped++;
    continue;
  }

  // Process mutating exports from the end so indices stay valid
  const matches = [...src.matchAll(MUTATING_EXPORT)];
  if (matches.length === 0) {
    problems.push(`no mutating export: ${rel}`);
    continue;
  }

  let out = src;
  let insertedAny = false;
  for (let i = matches.length - 1; i >= 0; i--) {
    const m = matches[i];
    const method = m[1];
    const start = m.index;
    // Find matching close of function: next `export async function` or EOF
    const nextExport = out.indexOf("\nexport ", start + m[0].length);
    const end = nextExport === -1 ? out.length : nextExport;
    const fnBody = out.slice(start, end);
    const built = buildGuard(fnBody, method);
    if (!built) {
      problems.push(`no anchor in ${rel} ${method}`);
      continue;
    }
    const anchor = fnBody.match(built.anchorPattern);
    if (!anchor) {
      problems.push(`anchor miss ${rel} ${method}`);
      continue;
    }
    const anchorEnd = anchor.index + anchor[0].length;
    // Detect indentation of the anchor line
    const lineStart = fnBody.lastIndexOf("\n", anchor.index) + 1;
    const indent = fnBody.slice(lineStart).match(/^\s*/)?.[0] ?? "    ";
    const insertLines = built.insert
      .split("\n")
      .filter((l) => l.length > 0)
      .map((l, idx) => (idx === 0 ? l : indent + l.trim()))
      .join("\n");
    const newBody = fnBody.slice(0, anchorEnd) + "\n" + indent + insertLines.trimStart() + fnBody.slice(anchorEnd);
    out = out.slice(0, start) + newBody + out.slice(end);
    insertedAny = true;
  }

  if (insertedAny) {
    out = ensureImport(out);
    if (apply) writeFileSync(full, out, "utf8");
    changed++;
    console.log(`${apply ? "APPLIED" : "WOULD"} ${rel}`);
  }
}

console.log(`\nchanged=${changed} skipped_already=${skipped} problems=${problems.length}`);
for (const p of problems) console.log(`  ! ${p}`);
