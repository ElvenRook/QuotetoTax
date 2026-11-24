import type { Metadata } from "next";
import { LegalPage } from "@/components/legal/LegalPage";
import { LegalMarkdown } from "@/components/legal/LegalMarkdown";
import { getLegalContent } from "@/server/legal-content";

export const metadata: Metadata = { title: "Accessibility Statement" };

/**
 * Public accessibility statement (EAA/Equality Act evidence + feedback
 * channel). Source wording: `src/content/legal/accessibility.md`.
 * Re-review whenever docs/accessibility-plan.md phases land.
 */
export default async function AccessibilityPage() {
  const content = await getLegalContent("accessibility");

  return (
    <LegalPage title="Accessibility Statement" updated="16 October 2026" notice={null}>
      <LegalMarkdown content={content} />
    </LegalPage>
  );
}
