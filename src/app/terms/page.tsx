import type { Metadata } from "next";
import { LegalPage, LegalSection, LegalDraft } from "@/components/legal/LegalPage";

export const metadata: Metadata = { title: "Terms of Service" };

// Public terms skeleton — final legal text to be confirmed before launch.
export default function TermsPage() {
  return (
    <LegalPage title="Terms of Service" updated="August 2026">
      <LegalSection title="1. Introduction">
        <p>
          These terms govern your use of Quotation Master, the quotation, invoice and reminder service
          operated by <strong>{"{Trading name}"}</strong> of <strong>{"{Registered address}"}</strong> (referred
          to as &quot;we&quot;, &quot;us&quot;, &quot;our&quot;).
        </p>
        <LegalDraft>operator details, acceptance of terms</LegalDraft>
      </LegalSection>

      <LegalSection title="2. The service">
        <p>
          Quotation Master lets you create quotations and invoices, schedule calendar events and reminders,
          and send documents to clients by email, WhatsApp or a time-limited share link. Share links are valid
          for 30 days and can be revoked at any time.
        </p>
        <LegalDraft>feature scope, account rules</LegalDraft>
      </LegalSection>

      <LegalSection title="3. Your account">
        <p>
          You are responsible for keeping your sign-in details secure. Two-factor authentication is
          recommended and available. Sessions last up to 30 days.
        </p>
        <LegalDraft>acceptable use, security obligations</LegalDraft>
      </LegalSection>

      <LegalSection title="4. Quotations, invoices and payment">
        <p>
          Documents you create are your own commercial offers and records. Where the AI assistant drafts
          content, you must review it before sending — AI-drafted documents cannot be sent until reviewed.
        </p>
        <LegalDraft>payment terms, tax/VAT responsibility, AI review</LegalDraft>
      </LegalSection>

      <LegalSection title="5. Liability">
        <p>
          The service is provided &quot;as is&quot;. To the maximum extent permitted by law, we are not
          liable for indirect or consequential loss arising from use of the service or from documents you
          create and send.
        </p>
        <LegalDraft>warranties, limitation of liability</LegalDraft>
      </LegalSection>

      <LegalSection title="6. Termination">
        <p>
          You may stop using the service at any time. We may suspend or close accounts that breach these
          terms. You can export or erase your data at any time — see our Privacy Policy.
        </p>
        <LegalDraft>suspension, data on termination</LegalDraft>
      </LegalSection>

      <LegalSection title="7. Contact">
        <p>
          Questions about these terms: <strong>{"{Contact email}"}</strong>.
        </p>
      </LegalSection>
    </LegalPage>
  );
}