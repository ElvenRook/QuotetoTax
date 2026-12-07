import "server-only";
import { readFile } from "fs/promises";
import path from "path";
import { env } from "@/lib/env";

/**
 * Loader for the public legal documents kept as markdown under
 * `src/content/legal/`. Single source of truth for the rendered pages; the
 * text is adapted from the signed-off policy PDFs (see docs/legal-register.md).
 *
 * `{{SUPPORT_EMAIL}}` and `{{APP_URL}}` are substituted at render time so the
 * documents never hard-code operator-specific configuration.
 */
export type LegalContentSlug =
  | "terms"
  | "privacy"
  | "accessibility"
  | "dpa"
  | "governance"
  | "security"
  | "incident-response"
  | "breach";

const CONTENT_DIR = path.join(process.cwd(), "src", "content", "legal");

/**
 * Fixed slug -> absolute path map, with every filename written as a literal so
 * nothing derived from the caller can reach the filesystem. Keeping the
 * directory static and the paths from a closed literal registry lets the
 * bundler trace only `src/content/legal/` into the production output instead of
 * the whole project. Do not turn this back into a variable directory, and do
 * not compute the paths from a slug-keyed filename lookup: static analysis
 * (semgrep) cannot prove that version is untainted, and the emitted rule
 * blocks the build.
 */
const CONTENT_PATHS: Record<LegalContentSlug, string> = {
  terms: path.join(CONTENT_DIR, "terms.md"),
  privacy: path.join(CONTENT_DIR, "privacy.md"),
  accessibility: path.join(CONTENT_DIR, "accessibility.md"),
  dpa: path.join(CONTENT_DIR, "dpa.md"),
  governance: path.join(CONTENT_DIR, "governance.md"),
  security: path.join(CONTENT_DIR, "security.md"),
  "incident-response": path.join(CONTENT_DIR, "incident-response.md"),
  breach: path.join(CONTENT_DIR, "breach.md"),
};

export async function getLegalContent(slug: LegalContentSlug): Promise<string> {
  const filename = CONTENT_PATHS[slug];
  if (!filename) throw new Error(`Unknown legal document: ${String(slug)}`);

  const raw = await readFile(filename, "utf8");

  return raw
    .replaceAll("{{SUPPORT_EMAIL}}", env.supportEmail)
    .replaceAll("{{APP_URL}}", env.appUrl);
}
