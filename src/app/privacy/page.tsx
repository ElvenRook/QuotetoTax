import type { Metadata } from "next";
import { LegalPage, LegalSection, LegalDraft } from "@/components/legal/LegalPage";

export const metadata: Metadata = { title: "Privacy Policy" };

// Public privacy skeleton — final legal text to be confirmed before launch.
export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy Policy" updated="August 2026">
      <LegalSection title="1. Who we are">
        <p>
          Quotation Master is operated by <strong>{"{Trading name}"}</strong> of <strong>{"{Registered address}"}</strong>.
          We are the data controller for the personal data you store in the service.
        </p>
        <LegalDraft>controller identity and contact details</LegalDraft>
      </LegalSection>

      <LegalSection title="2. Data we collect">
        <p>
          The service stores the information you add: your business details, client contact details, and the
          quotations and invoices you create (including line items, amounts and payment records). When you
          share a document, we store an unguessable share token, when it expires, and how often it was opened.
        </p>
        <LegalDraft>categories of data, AI usage</LegalDraft>
      </LegalSection>

      <LegalSection title="3. Legal basis">
        <p>
          We process your data to provide the service under our contract with you and to meet legal
          obligations (in particular HMRC record-keeping for VAT-registered businesses).
        </p>
        <LegalDraft>legal bases for each processing purpose</LegalDraft>
      </LegalSection>

      <LegalSection title="4. Retention">
        <p>
          Invoices and their client data are kept for <strong>6 years</strong> from the invoice issue date.
          Rejected quotations are retained for <strong>12 months</strong> from rejection, then anonymised
          (amounts and dates are kept for HMRC purposes, names and contact details are removed). Share links
          expire after 30 days.
        </p>
      </LegalSection>

      <LegalSection title="5. Your rights">
        <p>
          Under UK GDPR you have the right to access a copy of your data, to have it erased, and to object to
          or restrict processing in certain circumstances. The app includes built-in export (subject access
          request) and erasure tools in Settings → Data &amp; privacy.
        </p>
        <LegalDraft>exercise of rights, complaints to the ICO</LegalDraft>
      </LegalSection>

      <LegalSection title="6. Cookies">
        <p>
          We use essential cookies to keep you signed in (session cookies, up to 30 days). We do not use
          tracking or advertising cookies.
        </p>
      </LegalSection>

      <LegalSection title="7. Contact">
        <p>
          Privacy questions or requests: <strong>{"{Contact email}"}</strong>.
        </p>
      </LegalSection>
    </LegalPage>
  );
}