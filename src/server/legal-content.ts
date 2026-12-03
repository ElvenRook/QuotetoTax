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

export async function getLegalContent(slug: LegalContentSlug): Promise<string> {
  const file = path.join(process.cwd(), "src", "content", "legal", `${slug}.md`);
  const raw = await readFile(file, "utf8");

  return raw
    .replaceAll("{{SUPPORT_EMAIL}}", env.supportEmail)
    .replaceAll("{{APP_URL}}", env.appUrl);
}
