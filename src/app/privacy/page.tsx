import type { Metadata } from "next";
import { LegalPage } from "@/components/legal/LegalPage";
import { LegalMarkdown } from "@/components/legal/LegalMarkdown";
import { getLegalContent } from "@/server/legal-content";

export const metadata: Metadata = { title: "Privacy Policy" };

/**
 * Public Privacy Policy. Source wording: `src/content/legal/privacy.md`
 * (adapted from the signed-off policy PDF — see docs/legal-register.md).
 */
export default async function PrivacyPage() {
  const content = await getLegalContent("privacy");

  return (
    <LegalPage title="Privacy Policy" updated="10 November 2026" notice={null}>
      <LegalMarkdown content={content} />
    </LegalPage>
  );
}
