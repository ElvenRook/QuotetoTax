import type { Metadata } from "next";
import { LegalPage, LegalSection } from "@/components/legal/LegalPage";

export const metadata: Metadata = { title: "Accessibility Statement" };

// Public accessibility statement (EAA/Equality Act evidence + feedback channel).
// Re-review whenever docs/accessibility-plan.md phases land.
// TODO(schedule): the manual AT pass (NVDA/VoiceOver, color-blind review,
// axe DevTools sweep, real-user session) needs a named owner + target date —
// see the Phase 5 checklist in docs/accessibility-plan.md, then update §3/§5.
export default function AccessibilityPage() {
  return (
    <LegalPage
      title="Accessibility Statement"
      updated="14 October 2026"
      notice={
        <>
          <strong>Work in progress.</strong> This statement is re-reviewed as the accessibility
          programme advances — see known issues below.
        </>
      }
    >
      <LegalSection title="1. Conformance status">
        <p>
          QuotetoTax aims to conform to <strong>WCAG 2.2 Level AA</strong>. The service is currently{" "}
          <strong>partially conformant</strong>: automated checks pass on our core routes, while a
          manual assistive-technology pass remains in progress.
        </p>
        <p>
          Conformance is enforced as part of development: every key route — including the
          customer-facing quotation share pages and the client portal — is scanned with axe-core
          against the WCAG A and AA rule tags in both light and dark themes, and any{" "}
          <code>critical</code> or <code>serious</code> finding fails our test suite.
        </p>
      </LegalSection>

      <LegalSection title="2. Measures we take">
        <p>
          Keyboard operability across the application: skip links, visible focus indicators,
          arrow-key menus with Escape and focus restoration, and dialog focus traps.
        </p>
        <p>
          Perceivable content: text/background contrast verified against WCAG ratios in light and
          dark themes, ≥44px touch targets, programmatic label ↔ control associations on every
          form field, and respect for <code>prefers-reduced-motion</code>.
        </p>
        <p>
          Accessible authentication: no cognitive-function tests, password-manager and paste support
          on sign-in, and consistent help placement in the navigation shell.
        </p>
      </LegalSection>

      <LegalSection title="3. Known issues">
        <p>
          Contrast on decorative gradients and partially obscured elements cannot be fully verified
          by automated tooling — these are under manual review.
        </p>
        <p>
          A full manual pass with screen readers (NVDA/VoiceOver) and switch access is planned; this
          statement will be updated with its findings.
        </p>
      </LegalSection>

      <LegalSection title="4. Feedback">
        <p>
          Hit a barrier? Tell us what happened and which page or assistive technology you were
          using: <strong>{"{Contact email}"}</strong>. We aim to acknowledge accessibility feedback
          within 5 working days and will keep you informed while we fix the issue.
        </p>
      </LegalSection>

      <LegalSection title="5. Statement details">
        <p>
          This statement was prepared on <strong>13 October 2026</strong> and most recently updated
          on <strong>14 October 2026</strong>. It covers the QuotetoTax web application (all pages
          behind sign-in, the public quotation share pages, the client portal, and help and legal
          pages). Assessment combines automated axe-core scans of key routes in light and dark
          themes with keyboard-based walkthroughs of the primary flows; a manual assistive-technology
          review is due next.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
