import type { Metadata } from "next";
import { LegalPage } from "@/components/legal/LegalPage";
import { LegalMarkdown } from "@/components/legal/LegalMarkdown";
import { getLegalContent } from "@/server/legal-content";

export const metadata: Metadata = { title: "Data Processing Agreement" };

/**
 * Data Processing Agreement — applies where QuotetoTax processes personal
 * data on a customer's behalf. Source: `src/content/legal/dpa.md`.
 */
export default async function DataProcessingAgreementPage() {
  const content = await getLegalContent("dpa");

  return (
    <LegalPage title="Data Processing Agreement" updated="19 September 2026" notice={null}>
      <LegalMarkdown content={content} />
    </LegalPage>
  );
}
