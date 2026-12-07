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
 * Fixed slug -> filename map. Keeping the directory static and the filename
 * from a closed literal registry (SAST: no tainted path.join) lets the
 * bundler trace only `src/content/legal/` into the production output instead
 * of the whole project. Do not turn this back into a variable directory.
 */
const CONTENT_FILES: Record<LegalContentSlug, string> = {
  terms: "terms.md",
  privacy: "privacy.md",
  accessibility: "accessibility.md",
  dpa: "dpa.md",
  governance: "governance.md",
  security: "security.md",
  "incident-response": "incident-response.md",
  breach: "breach.md",
};

export async function getLegalContent(slug: LegalContentSlug): Promise<string> {
  const filename = CONTENT_FILES[slug];
  if (!filename) throw new Error(`Unknown legal document: ${String(slug)}`);

  const raw = await readFile(path.join(CONTENT_DIR, filename), "utf8");

  return raw
    .replaceAll("{{SUPPORT_EMAIL}}", env.supportEmail)
    .replaceAll("{{APP_URL}}", env.appUrl);
}
