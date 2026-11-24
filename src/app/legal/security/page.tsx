import type { Metadata } from "next";
import { LegalPage } from "@/components/legal/LegalPage";
import { LegalMarkdown } from "@/components/legal/LegalMarkdown";
import { getLegalContent } from "@/server/legal-content";

export const metadata: Metadata = { title: "Security Policy" };

/**
 * Security policy — published for transparency. Source of truth:
 * `src/content/legal/security.md` (single source with the other legal pages).
 */
export default async function SecurityPolicyPage() {
  const content = await getLegalContent("security");

  return (
    <LegalPage title="Security Policy" updated="24 November 2026" notice={null}>
      <LegalMarkdown content={content} />
    </LegalPage>
  );
}
