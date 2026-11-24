import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage, LegalSection } from "@/components/legal/LegalPage";
import { LEGAL_DOCS } from "@/lib/legal-docs";

export const metadata: Metadata = { title: "Legal & Compliance" };

/** Index of every compliance document (master-blueprint §83). */
export default function LegalIndexPage() {
  return (
    <LegalPage title="Legal & Compliance" updated="November 2026" notice={null}>
      <LegalSection title="Policies">
        <ul className="space-y-4">
          {LEGAL_DOCS.filter((d) => d.published).map((doc) => (
            <li key={doc.slug}>
              <Link
                href={doc.href!}
                className="text-sm font-semibold text-primary-700 underline underline-offset-2 dark:text-primary-400"
              >
                {doc.title}
              </Link>
              <p className="text-sm text-slate-600 dark:text-zinc-400">{doc.summary}</p>
            </li>
          ))}
        </ul>
      </LegalSection>

      <LegalSection title="Supporting documents">
        <p className="text-sm">
          The following documents complete our compliance set. They are published as structured drafts —
          their final wording is being confirmed and will be replaced before launch.
        </p>
        <ul className="space-y-4">
          {LEGAL_DOCS.filter((d) => !d.published).map((doc) => (
            <li key={doc.slug}>
              <Link
                href={`/legal/${doc.slug}`}
                className="text-sm font-semibold text-primary-700 underline underline-offset-2 dark:text-primary-400"
              >
                {doc.title}
              </Link>
              <p className="text-sm text-slate-600 dark:text-zinc-400">{doc.summary}</p>
            </li>
          ))}
        </ul>
      </LegalSection>
    </LegalPage>
  );
}
