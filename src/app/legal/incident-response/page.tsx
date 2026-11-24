import type { Metadata } from "next";
import { LegalPage } from "@/components/legal/LegalPage";
import { LegalMarkdown } from "@/components/legal/LegalMarkdown";
import { getLegalContent } from "@/server/legal-content";

export const metadata: Metadata = { title: "Incident Response Procedure" };

/**
 * Incident response procedure — source of truth:
 * `src/content/legal/incident-response.md`.
 */
export default async function IncidentResponsePage() {
  const content = await getLegalContent("incident-response");

  return (
    <LegalPage title="Incident Response Procedure" updated="24 November 2026" notice={null}>
      <LegalMarkdown content={content} />
    </LegalPage>
  );
}
