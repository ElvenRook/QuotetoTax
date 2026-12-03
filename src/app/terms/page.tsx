import type { Metadata } from "next";
import { LegalPage } from "@/components/legal/LegalPage";
import { LegalMarkdown } from "@/components/legal/LegalMarkdown";
import { getLegalContent } from "@/server/legal-content";

export const metadata: Metadata = { title: "Terms & Conditions" };

/**
 * Public Terms & Conditions. Source wording: `src/content/legal/terms.md`
 * (adapted to the features, retention periods and mandatory MFA the app
 * actually ships — see docs/legal-register.md).
 */
export default async function TermsPage() {
  const content = await getLegalContent("terms");

  return (
    <LegalPage title="Terms & Conditions" updated="3 December 2026" notice={null}>
      <LegalMarkdown content={content} />
    </LegalPage>
  );
}
