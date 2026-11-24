import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LegalPage, LegalSection, LegalDraft } from "@/components/legal/LegalPage";
import { LEGAL_PLACEHOLDER_SLUGS, getLegalDoc } from "@/lib/legal-docs";

export function generateStaticParams() {
  return LEGAL_PLACEHOLDER_SLUGS.map((doc) => ({ doc }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ doc: string }>;
}): Promise<Metadata> {
  const { doc } = await params;
  return { title: getLegalDoc(doc)?.title ?? "Legal" };
}

/** Placeholder skeleton for a compliance document pending final wording. */
export default async function LegalDocPage({ params }: { params: Promise<{ doc: string }> }) {
  const { doc } = await params;
  const entry = getLegalDoc(doc);
  if (!entry || entry.published) notFound(); // published policies live at their own URLs

  return (
    <LegalPage title={entry.title} updated="November 2026">
      <LegalSection title="Purpose">
        <p>{entry.summary}</p>
        <LegalDraft>final wording pending legal review</LegalDraft>
      </LegalSection>
      <LegalSection title="Scope">
        <LegalDraft>scope and applicability</LegalDraft>
      </LegalSection>
      <LegalSection title="Detailed provisions">
        <LegalDraft>operative clauses</LegalDraft>
      </LegalSection>
      <LegalSection title="Contact">
        <p>
          Questions about this document can be sent through the support address shown in Settings → About.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
