import type { Metadata } from "next";
import { LegalPage } from "@/components/legal/LegalPage";
import { LegalMarkdown } from "@/components/legal/LegalMarkdown";
import { getLegalContent } from "@/server/legal-content";

export const metadata: Metadata = { title: "Privacy and Data Governance Controls" };

/**
 * Privacy and Data Governance Controls — the internal control framework
 * published for transparency. Source: `src/content/legal/governance.md`.
 */
export default async function GovernancePage() {
  const content = await getLegalContent("governance");

  return (
    <LegalPage title="Privacy and Data Governance Controls" updated="19 September 2026" notice={null}>
      <LegalMarkdown content={content} />
    </LegalPage>
  );
}
