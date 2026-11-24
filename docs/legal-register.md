# Legal & Compliance Register

Single-source register for every compliance document required by
`docs/master-blueprint.md` §83. One row per policy: where it lives, who owns
it, when it was last reviewed and when it is next due.

**Review cadence:** annually, or sooner if the product, a subprocessor or the
law changes. **Owner:** product owner (legal wording gets a professional read
before launch — placeholders are marked in-app with the draft banner).

| Policy | URL | Owner | Last reviewed | Next review |
| --- | --- | --- | --- | --- |
| Terms of Service | `/terms` | Product owner | 2026-08 (draft) | 2027-08 |
| Privacy Policy | `/privacy` | Product owner | 2026-11 (§6 corrected) | 2027-11 |
| Cookie & Storage Policy | `/cookies` | Product owner | 2026-11 | 2027-11 |
| Accessibility Statement | `/accessibility` | Product owner | 2026-08 | 2027-08 |
| Data Processing Agreement | `/legal/dpa` | Product owner | 2026-11 (placeholder) | 2027-02 |
| Data Retention Policy | `/legal/retention` | Product owner | 2026-11 (placeholder) | 2027-02 |
| Security Policy | `/legal/security` | Product owner | 2026-11 (placeholder) | 2027-02 |
| Incident Response Procedure | `/legal/incident-response` | Product owner | 2026-11 (placeholder) | 2027-02 |
| Subprocessor Register | `/legal/subprocessors` | Product owner | 2026-11 (placeholder) | 2027-02 |
| AI Usage Policy | `/legal/ai-usage` | Product owner | 2026-11 (placeholder) | 2027-02 |
| Data Breach Procedure | `/legal/breach` | Product owner | 2026-11 (placeholder) | 2027-02 |
| Business Continuity Plan | `/legal/business-continuity` | Product owner | 2026-11 (placeholder) | 2027-02 |

Index page: `/legal` (source: `src/lib/legal-docs.ts`).

## Notes

- Documents marked *placeholder* render with the in-app draft banner; their
  final wording must be confirmed before launch.
- The Cookie & Storage Policy is drift-guarded by
  `tests/unit/cookie-policy.test.ts` — it must list every cookie and
  browser-storage key the code sets.
- API documentation lives separately at `/docs/api` (source:
  `src/lib/api-reference.ts`, machine-readable at `/api/openapi.json`).
