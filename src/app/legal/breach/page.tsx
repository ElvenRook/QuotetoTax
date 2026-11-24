import type { Metadata } from "next";
import { LegalPage } from "@/components/legal/LegalPage";
import { LegalMarkdown } from "@/components/legal/LegalMarkdown";
import { getLegalContent } from "@/server/legal-content";

export const metadata: Metadata = { title: "Data Breach Procedure" };

/**
 * Data breach procedure — source of truth:
 * `src/content/legal/breach.md`.
 */
export default async function DataBreachPage() {
  const content = await getLegalContent("breach");

  return (
    <LegalPage title="Data Breach Procedure" updated="24 November 2026" notice={null}>
      <LegalMarkdown content={content} />
    </LegalPage>
  );
}
