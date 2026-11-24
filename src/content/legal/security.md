This policy describes the security controls QuotetoTax applies to the Service. It is published for transparency and complements the [Privacy Policy](/privacy), the [Data Processing Agreement](/legal/dpa) and the [Privacy and Data Governance Controls](/legal/governance). Publication alone does not establish compliance: controls have to be implemented, tested and reviewed in practice. Where a control depends on hosting that is still being commissioned, this policy states the **production target** rather than claiming it is already verified.

## 1. Scope and responsibilities

This policy covers the QuotetoTax web application, its API, the client self-service portal, the database and stored attachments, and the operational processes around them.

- **Operator responsibilities.** We provide the Service, maintain the controls described here, monitor for abuse, investigate suspected incidents, and publish the [Security Policy](/legal/security), [Incident Response Procedure](/legal/incident-response) and [Data Breach Procedure](/legal/breach).
- **Customer responsibilities.** Customers choose who may access their account, keep credentials confidential, review AI-assisted output before sending it, remove access for former staff, and protect exports of client data. Customers are responsible for entering personal data lawfully and for deciding what is appropriate to put into the Service.
- **Shared model.** For data a customer puts into the Service, the customer is normally the controller and we act as processor under the [DPA](/legal/dpa). For account, website and billing data we act as controller as described in the [Privacy Policy](/privacy).

Security incidents are handled under the [Incident Response Procedure](/legal/incident-response); incidents involving personal data are assessed under the [Data Breach Procedure](/legal/breach).

## 2. Security objectives

The control set is designed around confidentiality, integrity, availability and accountability:

- only authenticated, authorised users and services can reach data;
- financial calculations are deterministic and records are not silently altered;
- the Service can be restored after failure or attack; and
- security-relevant actions leave an auditable trail.

## 3. Access control and authentication

| Control | Implementation |
| --- | --- |
| Password storage | Salted scrypt hashing. We never store usable passwords or password hashes in logs. |
| Password policy | Minimum 12 characters. Password reset is available when email delivery is configured. |
| Multi-factor authentication | TOTP second factor (compatible with common authenticator apps) with single-use recovery codes. Enforcement can be required by the operator with a grace period for existing users. |
| Sessions | Browser-session cookies: closing the browser signs the user out. Idle timeout 2 hours, absolute lifetime 12 hours, no sliding refresh. |
| Client portal | Uses a separate magic-link session; it is deliberately not part of the staff session system. |
| Additional sign-in controls | Optional bot challenge on sign-in, sign-up, password reset and portal magic-link requests. Repeated authentication failures are rate limited and feed an escalating abuse guard. |
| API access | Scoped, revocable API keys. Only a SHA-256 hash of a key is stored; the full value is shown once at creation. No wildcard scopes exist, and the read-only API is intended for server-to-server use. |

Authorisation is enforced on the server. Roles (owner, admin, member) are backed by granular permissions, and every mutation is checked before data is touched. Data is scoped to the customer's organisation (`businessId`); data-access functions used by the application enforce that scope, and an automated tenant-isolation test suite guards against cross-organisation reads and writes. Write access to security statistics requires the existing audit-read permission and returns aggregates only, so one tenant's traffic details are never exposed to another.

## 4. Data in transit and at rest

| Path | Design | Status |
| --- | --- | --- |
| Browser ↔ application | HTTPS with HSTS in production; TLS terminates at the host's reverse proxy | Production-gated configuration; verify on the production host at commissioning |
| Application ↔ PostgreSQL | TLS with `sslmode=require` required in production | **Target, not yet verifiable** until production hosting is commissioned. Local development uses loopback connections without TLS. |
| Database volume | Encryption of the production volume | **Target**; not yet implemented. Development data is never production data. |
| Attachments (`STORAGE_DIR`) | Filesystem storage with server-generated filenames, served with `no-store`-style private caching and `nosniff`; an encrypted host volume is the chosen production route | **Target**; local development storage is plaintext |
| Backups | `pg_dump` plus an attachment archive, with SHA-256 checksums verified before any restore | Backups are **not encrypted** today; encryption and an off-host copy remain open items |

Do not describe any of these as "encrypted by the infrastructure provider" until the provider and its configuration have been confirmed in writing. Backups and dumps must never contain production data while they are stored in plaintext. See the internal disaster-recovery documentation for the full backup lifecycle, recovery objectives (RTO 4 hours, RPO no more than 24 hours) and restore-drill record.

## 5. Application security

- **Input validation.** Every API mutation is validated with schema-based checks; client forms use the same style of validation. Money is stored as integer pence and percentages as basis points, avoiding floating-point errors in financial values.
- **Output encoding.** React rendering escapes content by default. Email templates apply explicit escaping where HTML is generated; PDFs are produced from structured React components rather than injected HTML.
- **Database access.** All queries go through the Prisma ORM with parameterised statements; application code does not build raw SQL from user input.
- **Browser protections.** A per-request, nonce-based Content Security Policy is applied to responses. Unsafe methods with a foreign `Origin` header are rejected, so a third-party page cannot silently submit a change on a signed-in user's behalf.
- **Uploads.** Uploaded files receive generated names and are not served from a predictable path. Attachment access follows the same authorisation rules as the parent record.
- **Share links.** A shared document uses an unguessable 192-bit capability token valid for 30 days. The link exposes only the shared document, never the rest of the account.
- **AI features.** AI output is advisory. Drafted line items do not count towards quotation totals until a human confirms them, and sending AI-assisted documents is blocked until review is complete. Privacy mode keeps generation local and prevents images being sent to an external provider. Where a provider is configured, prompts and responses may leave the machine and are subject to that provider's retention terms; provider-backed generation is capped per customer and per signed-in user per day.
- **Rate limiting and abuse guard.** Sensitive endpoints have per-user or per-address limits with `Retry-After` on rejection. A behavioural escalation ladder moves from observation to throttling to temporary bans as abuse continues. This state is in memory, so a single-instance deployment is assumed; a shared store is required before scaling out.

## 6. Logging, monitoring and alerting

- An append-only audit trail records authentication events, data mutations, security events and system events such as email sends and share-link access. Identifiers are used instead of personal data where possible; IP addresses are recorded for authentication events only.
- Structured JSON logs carry a request identifier that correlates application logs, error reports and audit rows.
- Error tracking is optional and uses a Sentry-compatible service. Out-of-band uptime and error alerts are delivered by third-party servers, so they still arrive if the Service's own email transport is broken.
- Security dashboards expose aggregate counts of failed sign-ins, blocked attempts and rate-limit events. There is no central log aggregator yet, and retention of the audit trail is governed by the internal log-retention documentation.

## 7. Vulnerability and change management

- Dependencies are locked in a committed lockfile. Automated dependency updates, a full-history secret scan, a production dependency audit and static analysis run in CI; a pre-commit secret scan and signature verification are available locally.
- GitHub Actions are pinned to specific commits. Test gates (lint, typecheck, unit/integration tests and build) run before changes are merged.
- Secrets live in the host environment or a password manager, never in the repository or in backups. Rotation impact is documented internally before any credential is changed.
- Critical vulnerabilities are prioritised by exposure and impact. Fixes are verified with the test suite before release. Production changes follow the documented release and rollback runbook.

## 8. Data protection and retention

Access is least-privilege and reviewed when team membership changes. Invoices keep the client information required by HMRC for 6 years from issue; rejected quotations are anonymised after 12 months. A retention purge anonymises expired records without deleting or renumbering financial documents. Customers can export or erase client records from **Settings → Data & privacy**, subject to statutory record-keeping. AI interaction records are blanked after their retention window. See the [Data Retention Policy](/legal/retention) and [Privacy Policy](/privacy) for detail.

## 9. Incident management

Suspected security events are triaged as SEV-1 (credential compromise or data exfiltration), SEV-2 (abuse or partial outage) or SEV-3 (low-risk anomaly). SEV-1 is acknowledged immediately and contained within an hour; SEV-2 within four hours. Evidence is preserved before cleanup, and every action is logged. The full lifecycle, escalation rungs, contact route and exercise cadence are in the [Incident Response Procedure](/legal/incident-response). If personal data may have been affected, the [Data Breach Procedure](/legal/breach) applies in parallel.

## 10. Review, exceptions and contact

This policy is reviewed at least annually, and after a material incident, a significant service change, a new AI capability or a material change to a subprocessor. Exceptions must be recorded with a rationale, an owner and an expiry date; an undocumented exception is not an exception.

Questions about this policy, or reports of a suspected security issue, can be sent to **{{SUPPORT_EMAIL}}**. Do not include passwords, API keys or other secrets in a support message. For statutory breach reporting see the [Data Breach Procedure](/legal/breach) and the [Incident Response Procedure](/legal/incident-response).
