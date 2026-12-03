# Legal & Compliance Register

Single-source register for every compliance document required by
`docs/master-blueprint.md` §83. One row per policy: where it lives, who owns
it, when it was last reviewed and when it is next due.

**Review cadence:** annually, or sooner if the product, a subprocessor or the
law changes. **Owner:** product owner. Final wording still needs a professional
legal read before launch; that review is tracked here, not implied by the
absence of an in-app draft banner.

| Policy | URL | Owner | Last reviewed | Next review |
| --- | --- | --- | --- | --- |
| Terms & Conditions | `/terms` | Product owner | 2026-12-03 | 2027-12 |
| Privacy Policy | `/privacy` | Product owner | 2026-11-10 | 2027-11 |
| Cookie & Storage Policy | `/cookies` | Product owner | 2026-11 | 2027-11 |
| Accessibility Statement | `/accessibility` | Product owner | 2026-10-16 | 2027-10 |
| Data Processing Agreement | `/legal/dpa` | Product owner | 2026-09-19 | 2027-09 |
| Privacy and Data Governance Controls | `/legal/governance` | Product owner | 2026-09-19 | 2027-09 |
| Data Retention Policy | `/legal/retention` | Product owner | 2026-11 (placeholder) | 2027-02 |
| Security Policy | `/legal/security` | Product owner | 2026-11-24 | 2027-11 |
| Incident Response Procedure | `/legal/incident-response` | Product owner | 2026-11-24 | 2027-11 |
| Subprocessor Register | `/legal/subprocessors` | Product owner | 2026-11 (placeholder) | 2027-02 |
| AI Usage Policy | `/legal/ai-usage` | Product owner | 2026-11 (placeholder) | 2027-02 |
| Data Breach Procedure | `/legal/breach` | Product owner | 2026-11-24 | 2027-11 |
| Business Continuity Plan | `/legal/business-continuity` | Product owner | 2026-11 (placeholder) | 2027-02 |

Index page: `/legal` (source: `src/lib/legal-docs.ts`). Published policy bodies
live as markdown in `src/content/legal/` and are rendered by
`src/components/legal/LegalMarkdown.tsx`.

## Notes

- The Privacy Policy, Accessibility Statement, Cookie & Storage Policy, DPA
  and Privacy and Data Governance Controls were adapted from the operator's
  supplied policy set (November 2026). Entity-specific registration details
  are deliberately not invented: they are stated as available on request until
  the operator supplies them.
- The Terms & Conditions were adapted from the operator's supplied draft
  (December 2026) to the product that actually ships: mandatory TOTP MFA and
  passkeys, browser-session cookies with 2h idle / 12h absolute expiry, no
  subscription billing (the hosted service is currently free), Stripe Connect
  for the customer's own payments, no direct HMRC submission, and the real
  retention periods (6 years for invoices, 12 months for rejected quotations,
  30-day share links, and deletion of data with no legal retention requirement
  within a reasonable period after account closure). Entity details remain
  available on request; the liability cap is £100 or the Fees paid in the
  preceding 12 months, whichever
  is greater.
- Documents marked *placeholder* render with the in-app draft banner; their
  final wording must be confirmed before launch. The security policy, incident
  response procedure and data breach procedure were published with full wording
  on 2026-11-24 (sources: `src/content/legal/security.md`,
  `src/content/legal/incident-response.md`, `src/content/legal/breach.md`); they
  still require the same professional legal read as every other published
  policy.
- The Cookie & Storage Policy is drift-guarded by
  `tests/unit/cookie-policy.test.ts` — it must list every cookie and
  browser-storage key the code sets.
- The registry and published content are guarded by
  `tests/unit/legal-docs.test.ts`.
- API documentation lives separately at `/docs/api` (source:
  `src/lib/api-reference.ts`, machine-readable at `/api/openapi.json`).
- Final legal review remains outstanding for every published policy, including
  the DPA and governance controls.
