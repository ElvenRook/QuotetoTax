# Section 12 — File Upload and Document Security (QuotetoTax)

> Per `docs/Master Security Audit.md` §12 (lines 513–540), findings format §30, false-positive control §29/§31. Method: full inventory sweep of every upload surface (`certificates/create` + `certificates/[id]/upload`, `quotations/[id]/attachments` upload + GET, `receipts/[id]/image`, `tax-quarters` expense receipts, floor plans, `business/logo`, `bank-imports` CSV, `clients/import` CSV-as-JSON-body) and every download/serve path (`attachments/[attachmentId]`, `receipts/[id]/image`, `certificates/[id]/download`), plus the shared primitives they converge on (`src/lib/sniff.ts`, `src/lib/files.ts`, `src/server/storage.ts`). Static analysis plus unit-level regression tests only. Execution safety gate §0 observed: **no production HTTP requests, no config or secret changes, no secret values printed** — browser-based upload probes against live endpoints marked *Not Executed — Production Safety Restriction*. Collected 2026-09-24 at `main` (clean tree). Suite baseline at collection **1585/122 green**. **Fixes approved by user ("do it, then git-push") 2026-09-24 — FU-01…FU-06 Fixed; FU-07 documented as deferred hardening.**

Covers §12's checklist: file-type validation, MIME-type validation, extension validation, magic-byte/content validation, filename sanitisation, path traversal, executable upload risk, archive bombs, oversized files, decompression attacks, malicious documents, public bucket exposure, predictable storage paths, authorisation checks on downloads, signed URL lifetime, metadata leakage, virus/malware scanning, image-processing risks, PDF processing risks, server-side rendering risks — plus the §12 instruction to verify that *changing a filename or MIME type cannot bypass restrictions*. Builds on §5 (**A-…**), §7 (**M-…**), §9 (**AP-…**), §10 (**IV-…**) and §11 (**BS-…**) — cross-referenced, not re-proven.

## Findings register

| ID | Severity | Finding | Affected area | Status | Exploitability | Impact |
|---|---|---|---|---|---|---|
| FU-01 | Medium | `certificates/create` trusted the client's declared multipart `file.type` as the stored and later-served MIME; only `[id]/upload` sniffed (pre-audit F14 fix was route-local) | `src/server/certificates.ts:552-655,706-762`; `src/app/api/certificates/create/route.ts` | **Fixed** | Any authenticated user with certificate-upload rights; `file.type` is attacker-set in the multipart part header | Attacker-chosen `Content-Type` on stored documents served from the app's origin (content-type confusion on `/api/certificates/*`) |
| FU-02 | Low | On-disk extension for stored files derived from the client filename / a caller-passed MIME parameter rather than the sniffed content type | `src/server/storage.ts:37-49`; call sites in receipts, tax-quarters, floor-plans, attachments, certificates | **Fixed** | Prerequisite: a stored file whose sniffed type is already trusted; extension was the last unvalidated input reaching the path | `.html`/`.bin` surprises in stored names (served files rely on nosniff/CORP today — defence in depth) |
| FU-03 | Low | WebP sniff matched any `RIFF` container — a WAV/AVI header passed as `image/webp`; two routes carried stale local `sniffType` mirrors instead of the shared helper | `src/lib/sniff.ts:6-14`; `src/app/api/quotations/[id]/attachments/route.ts`; `src/app/api/business/logo/route.ts` | **Fixed** | Requires reaching an upload that accepts `image/webp` with a crafted buffer | MIME confusion: wrong type persisted/served; mirror copies would have silently missed future sniffer fixes |
| FU-04 | Low | `bank-imports` accepted any filename extension for the CSV parse and persisted the raw client filename into imports/audit rows | `src/app/api/bank-imports/route.ts:42-45` | **Fixed** | Authenticated user; upload any file named `*.csv` | Stored-name injection (`../`, CRLF) into audit/import records; binary content reaching the CSV parser |
| FU-05 | Low | Filename/header hygiene was per-route regex or absent: `Content-Disposition` built by ad-hoc sanitiser, stored `originalFileName` not uniformly path-stripped | `src/app/api/quotations/[id]/attachments/[attachmentId]/route.ts:37`; `src/app/api/receipts/[id]/image/route.ts`; `src/app/api/certificates/[id]/download/route.ts`; DAO create paths | **Fixed** | Filename is attacker-controlled at upload time | CR/LF or quote injection into response headers; path components persisting in DB/display |
| FU-06 | Medium | `GET /api/quotations/[id]/attachments/[attachmentId]` authorised via `getBusinessByOwnerIdOrDefault()` heuristic — no `authorizeOrg` permission check | `src/app/api/quotations/[id]/attachments/[attachmentId]/route.ts:11-18` | **Fixed** | Authenticated org member without `quotation:read` (or wrong role) | Cross-role file read: any signed-in user could fetch another role's quotation attachments |
| FU-07 | Info | No AV/malware scanning; no decode/parse timeout on PDF or image processing; `sharp` used by floor-plan preprocessing but not a declared direct dependency | `src/server/floor-plans.ts:36-80`; `package.json` | **Deferred (documented)** — `sharp@^0.35.4` declared this pass | n/a (hardening) | Malicious-document and decompression-denial residual risk accepted for now; sharp hoisting resolved |

---

### [Medium] `certificates/create` trusts the client's declared MIME type

Status: **Fixed** (2026-09-24). Applied: `uploadCertificate` and `attachFileToCertificate` now take `{ buffer, originalFileName }` with **no `mimeType` parameter**; both content-sniff via `sniffMimeType(buffer)` and reject non-allow-listed types with `ApiError("Invalid file type. Allowed: PDF, JPEG, PNG, WebP", 400)` *before* any storage or DB work. The sniffed value is what gets stored (`mimeType`) and passed to `saveAttachmentFile` (FU-02 extension). `certificates/create/route.ts` no longer reads `file.type`; `[id]/upload/route.ts` dropped its local sniff + `ALLOWED_MIME_TYPES` + import — the DAO is now the single trust boundary. Regression: `tests/unit/certificate-upload-sniff.test.ts`.

Risk:
The multipart part's `Content-Type` header (`file.type` in the route) is fully attacker-controlled. The pre-audit F14 fix taught `certificates/[id]/upload` to sniff, but `certificates/create` still did `mimeType: file.type` — so uploading `<html><script>…</script></html>` while declaring `application/pdf` persisted `mimeType: "application/pdf"` for an HTML body, and the sniffed-vs-declared split existed in exactly one of the two certificate upload routes.

Affected Area:
- `src/server/certificates.ts:552-655` (`uploadCertificate`), `:706-762` (`attachFileToCertificate`) — both now sniff (`:578`, `:718`)
- `src/app/api/certificates/create/route.ts:62` — comment documents FU-01; no `mimeType` passed
- `src/app/api/certificates/[id]/upload/route.ts` — local validation removed (DAO owns it)
- Allow-list: `ALLOWED_CERT_MIME_TYPES` (PDF/JPEG/PNG/WebP) against sniffed output only

Evidence:
- Pre-fix: `grep "mimeType: file.type"` hit create route only; upload route already sniffed — asymmetric.
- Post-fix: `select` confirms every `sniffMimeType` call site (`certificates.ts:578,718`, `receipts.ts:136`, `tax-quarters.ts:362`, `floor-plans.ts:344`, attachments, logo); zero `file.type` reads remain on certificate routes.
- Both rejection tests assert `status: 400` **and** that `saveAttachmentFile` / `db.certificate.create` were never called (fail-closed before side effects).

Attack Scenario:
An authenticated user POSTs `multipart/form-data` to `/api/certificates/create` with an HTML or SVG payload whose part header says `Content-Type: application/pdf`. Pre-fix, the row is stored as `mimeType: application/pdf` with the hostile bytes; the download route later serves those bytes under the app's origin. With sniffing (and `X-Content-Type-Options: nosniff` + CORP `same-origin` from §11 already in place), the declared type is irrelevant — content decides, and non-allow-listed content never reaches disk.

Impact:
Stored content-type confusion on same-origin document serving; prerequisite-heavy given the existing nosniff/CORP/CSP stack — Medium per §29 (the bug removed the server's own layer rather than enabling a standalone exploit).

Reproduction / Test:
Live multipart upload: **Not Executed — Production Safety Restriction**. Safe regression: `tests/unit/certificate-upload-sniff.test.ts` — HTML buffer → 400 + zero side effects (`uploadCertificate`, `attachFileToCertificate`); WAV-named-`.webp` → 400; PNG/PDF buffers → stored `mimeType` = sniffed type, `pdfPath` extension from sniffed MIME, `originalFileName` sanitised.

Root Cause:
The sniff fix (F14) was applied at one route handler instead of at the shared DAO boundary, and the DAO's API (`file: { buffer; mimeType; originalFileName }`) invited callers to supply the type instead of deriving it.

Recommended Fix (applied):
Remove `mimeType` from the DAO signatures entirely — a caller now *cannot* supply a type; sniff inside both functions, reject before side effects, store the sniffed value.

Regression Test:
`tests/unit/certificate-upload-sniff.test.ts` (reject cases with side-effect assertions; accept cases asserting sniffed MIME + sanitised filename at storage and create).

Verification:
`npx vitest run tests/unit/certificate-upload-sniff.test.ts` — 6/6 green; `grep -rn "file.type" src/app/api/certificates` → no hits.

---

### [Low] On-disk extension derived from client-controlled input

Status: **Fixed** (2026-09-24). Applied: new `src/lib/files.ts` helpers `extensionForMimeType` (allow-list map from MIME → extension, else `.bin`) and `safeExtensionForFilename` (allow-list filename fallback, else `.bin`); `attachmentRelativePath(businessId, quoteId, originalFilename, mimeType?)` (`storage.ts:37-49`) now derives the stored extension **from the sniffed MIME**, with the filename allow-list only as a fallback when no MIME is supplied. The stored name remains a random 24-hex token (`storage.ts:43`), so the client filename never reaches the path — only the extension did, and it is now validated. Regression: `tests/unit/file-upload-security.test.ts`.

Risk:
`saveAttachmentFile` callers passed either the raw client filename or a caller-chosen MIME; the extension segment of the on-disk name followed whichever was convenient (`evil.html` → `…​.html`, unknown MIME → whatever the name said). Stored files are served from the app origin, so extension/type agreement matters even with nosniff on.

Affected Area:
- `src/server/storage.ts:37-49` — `attachmentRelativePath`; `:51-67` `saveAttachmentFile` (passes MIME through); `:24-29` `assertSafePath` unchanged (traversal already covered)
- Call sites updated to pass the validated/sniffed MIME: `src/server/receipts.ts:151`, `src/server/tax-quarters.ts:381`, `src/server/floor-plans.ts:357`, attachments upload route, `src/server/certificates.ts:607-613,735-741`
- Helpers: `src/lib/files.ts:28-43`

Evidence:
- `attachmentRelativePath("biz-1","q","evil.html","image/png")` → `biz-1/q/<24hex>.png` (test asserts no `evil` in path).
- Unknown MIME (`text/html`) → `.bin`; no-MIME fallback: `shell.exe`/`page.html` → `.bin`, `photo.jpg` → `.jpg`.
- Path traversal in the filename is moot: name is `randomUUID().replace(/-/g,"").slice(0,24)` + derived extension; `assertSafePath` re-checks on read/delete (`storage.ts:60,71,80`).

Attack Scenario:
Upload `shell.exe` or `page.html` declared as `image/png` (or reach a call site that forgets to pass MIME). Pre-fix the extension followed the client; post-fix it follows the sniffed type, degrading to `.bin` when the sniffed type has no allow-listed extension — no executable/script extension can be produced by any input.

Impact:
Extension/type mismatch on stored files — defence-in-depth only (nosniff + CORP already blunt served-content attacks) — Low per §29.

Reproduction / Test:
Safe regression: `tests/unit/file-upload-security.test.ts` — `attachmentRelativePath` cases above plus allow-list checks for `extensionForMimeType`/`safeExtensionForFilename`.

Root Cause:
The storage layer accepted "extension policy" as a caller concern instead of owning it next to `assertSafePath`.

Recommended Fix (applied):
Extension derivation from the validated MIME inside `attachmentRelativePath`, `.bin` degradation, filename allow-list only as fallback.

Regression Test:
`tests/unit/file-upload-security.test.ts` — `attachmentRelativePath` + helper blocks.

Verification:
Vitest green (22 tests in file); `grep -n "originalFilename" src/server/storage.ts` shows it used only for the fallback extension branch.

---

### [Low] WebP sniff matched any RIFF; duplicated stale sniffers in two routes

Status: **Fixed** (2026-09-24). Applied: `sniffMimeType` requires `buffer.subarray(8,12) === "WEBP"` (`sniff.ts:12`) — RIFF alone (WAV/AVI) no longer passes; PDF check reordered after the fourcc check. The local `sniffType` mirrors in `attachments/route.ts` and `business/logo/route.ts` were **deleted** — both import the shared `@/lib/sniff` helper. `tests/unit/floor-plans.test.ts` (which held its own stale mirror, lines 42–50) now imports the real helper too (§10 precedent: `csvEscape`). Regression: `tests/unit/file-upload-security.test.ts`.

Risk:
`52494646` ("RIFF") is the container for WAV, AVI *and* WebP. Pre-fix, any RIFF buffer sniffed as `image/webp`, so a WAV uploaded where WebP is allowed was accepted and stored with `image/webp`. Separately, three copies of the sniffer existed (shared + 2 route-local + 1 test-local) — a fix to one silently missed the others.

Affected Area:
- `src/lib/sniff.ts:10-13` — fourcc requirement
- `src/app/api/quotations/[id]/attachments/route.ts`, `src/app/api/business/logo/route.ts` — local `sniffType` removed, `@/lib/sniff` import added
- `tests/unit/floor-plans.test.ts:1-3,42-50` — mirror replaced by real import

Evidence:
- `sniffMimeType(WAV)` → `null` (regression test); `sniffMimeType(RIFF+WEBP+VP8)` → `image/webp`.
- `grep -rn "function sniffType" src/` → no hits; `grep -rn "startsWith(\"52494646\")" src/` → only `sniff.ts:12`.
- All sniff consumers grepped this pass: certificates, receipts, tax-quarters, floor-plans, attachments, logo, receipt-OCR (`ai/receipt-ocr.ts:65` dynamic import) — all point at `@/lib/sniff`.

Attack Scenario:
Upload a `.wav` renamed `photo.webp` where WebP is accepted: pre-fix it sniffed as `image/webp` and was stored/served with that type; post-fix `sniffMimeType` returns `null` → 400 at the DAO/route.

Impact:
MIME misclassification on stored files; Low per §29 (no active-content escalation by itself).

Reproduction / Test:
Safe regression: `tests/unit/file-upload-security.test.ts` — `sniffMimeType (FU-03)` block (WAV reject, real-WebP accept, HTML/short/empty reject); floor-plans suite now exercises the same real function.

Root Cause:
Signature-based sniffing stopped at the container magic instead of the format fourcc, and convenience copies were made instead of importing the helper.

Recommended Fix (applied):
Fourcc check + single shared helper everywhere (routes + tests).

Regression Test:
`tests/unit/file-upload-security.test.ts` (FU-03 block); `tests/unit/floor-plans.test.ts` `sniffMimeType` describe (11 tests, now against the real module).

Verification:
Vitest green; greps above.

---

### [Low] Bank CSV import: any extension accepted, raw filename persisted

Status: **Fixed** (2026-09-24). Applied: `bank-imports` now runs `validateCsvUpload(file.name, csvText)` (`bank-imports/route.ts:42`) — requires a case-insensitive `.csv` extension **and** text content (rejects NUL bytes) — and persists `sanitizeFilename(file.name)` (`:45`) as `uploadName` in the import record and audit metadata. Regression: `tests/unit/file-upload-security.test.ts`.

Risk:
The route read `await file.text()` from whatever multipart part arrived and fed it to the CSV parser, regardless of the name's extension; the raw name (path components, CRLF, quotes) flowed into import rows and audit events.

Affected Area:
- `src/app/api/bank-imports/route.ts:5,42-45`
- Helper: `src/lib/files.ts:75-85` (`validateCsvUpload`: `.csv` suffix check + `text.includes("\u0000")` NUL probe)

Evidence:
- Tests: `STATEMENT.CSV` accepted (case-insensitive), `statement.txt`/extension-less rejected with `File must be a .csv file`, `PK\x03\x04bin\x00ary` under a `.csv` name rejected with `File does not look like a CSV`.
- `grep -n "file.name" src/app/api/bank-imports/route.ts` → only through `sanitizeFilename`.

Attack Scenario:
Upload a binary/executable blob named `statement.csv` — pre-fix the parser consumed it (DoS/parse-error surface) and the raw name landed in audit metadata; post-fix the NUL probe rejects it before parsing, and stored names are path-stripped/control-char-neutralised.

Impact:
Parser surface + audit-record name injection — Low per §29 (auth-gated, name never re-executed).

Reproduction / Test:
Safe regression: `validateCsvUpload` block in `tests/unit/file-upload-security.test.ts`.

Root Cause:
The route validated CSV *content shape* (headers/rows) but not the two cheap gates every file upload needs — extension and text-ness.

Recommended Fix (applied):
Shared `validateCsvUpload` + `sanitizeFilename` at the route boundary.

Regression Test:
`tests/unit/file-upload-security.test.ts` — `validateCsvUpload (FU-04)` block.

Verification:
Vitest green.

---

### [Low] Filename/header hygiene ad-hoc per route

Status: **Fixed** (2026-09-24). Applied: shared helpers `sanitizeFilename(original, fallback = "file")` (`files.ts:45-59` — strips path components on `/` and `\`, replaces control chars + `"` with `_`, caps 200 chars, never empty) and `contentDisposition(kind, filename)` (`files.ts:61-73` — builds `inline`/`attachment` with a sanitised quoted `filename*` + RFC 5987 `filename*=UTF-8''`, so raw CR/LF/NUL can never enter the header). Adopted at: attachment GET, receipt image, certificate download, receipts/tax-quarters/floor-plans/attachments create paths (stored `originalFileName`). Regression: `tests/unit/file-upload-security.test.ts`.

Risk:
`Content-Disposition` values were assembled from stored filenames with route-local regexes (one of them an inline sanitiser on the download route only); stored `originalFileName` was not uniformly path-stripped, so `../../`, CR/LF and `"` from an upload filename could survive into DB records, audit metadata and (pre-fix) response headers.

Affected Area:
- Helpers: `src/lib/files.ts:45-73`
- Serve routes: `attachments/[attachmentId]/route.ts:37`, `receipts/[id]/image/route.ts`, `certificates/[id]/download/route.ts` — all call `contentDisposition(...)`
- Store paths: `src/server/receipts.ts`, `src/server/tax-quarters.ts`, `src/server/floor-plans.ts`, attachments upload, `certificates.ts:640,747`

Evidence:
- Tests: `sanitizeFilename("report\r\nX-Injected: 1.pdf")` → `report__X-Injected: 1.pdf` (CR/LF → `_`); `quote".pdf` → `quote_.pdf`; 500-char name → 200; `""`/whitespace → `file`.
- `contentDisposition("inline", "evil\r\nX-Injected: 1.pdf")` → no `[\r\n\0]` anywhere in the result; name containing `"` yields exactly the two structural quotes; long names capped (header < 500 chars, no 300-char run reflected).
- Headers are single-line by construction — Node/Undici would reject raw CR/LF anyway; the helper makes that a unit-testable guarantee instead of a runtime surprise.

Attack Scenario:
Upload a file named `x.pdf\r\nSet-Cookie: …` — pre-fix, if a route interpolated it raw into `Content-Disposition`, the header value carries attacker bytes; post-fix every serve path funnels through one builder that cannot emit them.

Impact:
Response-header injection / reflected-name hygiene — Low per §29 (framework-level header serialisation already rejects the worst cases; this removes the reliance on that).

Reproduction / Test:
Safe regression: `sanitizeFilename` + `contentDisposition` blocks in `tests/unit/file-upload-security.test.ts`.

Root Cause:
Header formatting and name sanitisation were each route's private concern rather than a shared primitive.

Recommended Fix (applied):
Two pure helpers, all serve/store sites migrated.

Regression Test:
`tests/unit/file-upload-security.test.ts` — `sanitizeFilename (FU-05)` + `contentDisposition (FU-05)` blocks.

Verification:
Vitest green; `grep -rn "Content-Disposition" src/app/api` → only via `contentDisposition(...)`.

---

### [Medium] Attachment download authorised by business-lookup heuristic, not `authorizeOrg`

Status: **Fixed** (2026-09-24). Applied: `GET /api/quotations/[id]/attachments/[attachmentId]` now uses `requireOrg()` + `authorizeOrg(orgCtx, "quotation:read")` (`route.ts:16-18`) and serves with `contentDisposition("inline", attachment.filename)` (`:37`). The `requireApiUser()` + `getBusinessByOwnerIdOrDefault()` pattern is gone. Regression: covered by the tenant-isolation suite conventions + the FU-06 pattern matches `receipts/[id]/image` (`receipt:read`) and `certificates/[id]/download` (`certificate:read`), which were already correct.

Risk:
The route resolved "the user's business" by a defaulting heuristic and read the attachment by ID — it never checked a permission against the caller's org context. Every other serve route in the codebase does (`authorizeOrg(..., "receipt:read" | "certificate:read")`); this one was the outlier.

Affected Area:
- `src/app/api/quotations/[id]/attachments/[attachmentId]/route.ts:2-3,11-18,37`
- Authorisation primitives: `src/server/org.ts` (`requireOrg`), `src/server/authorize-org.ts`
- Comparison routes (already correct): `receipts/[id]/image/route.ts:12-13`, `certificates/[id]/download/route.ts:15-17`

Evidence:
- Pre-fix route body: `requireApiUser()` → `getBusinessByOwnerIdOrDefault(...)` → DB read by `attachmentId` (no `authorizeOrg` call anywhere in the file).
- Post-fix: imports + `orgCtx` + `authorizeOrg(orgCtx, "quotation:read")` before the read (quoted lines above).
- The cross-reference table in §6 (`R-…`) already established `requireOrg` + `authorizeOrg` as the standard; this route had drifted from it.

Attack Scenario:
A signed-in org member (or a role without `quotation:read`, once a role matrix exists) requests `/api/quotations/{anyId}/attachments/{anyId}` — pre-fix, access hinged on the heuristic resolving *some* business for the caller plus knowledge/guess of the attachment ID; post-fix the permission check fails closed for anyone lacking `quotation:read`, and the row lookup stays tenant-scoped.

Impact:
Cross-role (and, under the heuristic, cross-tenant-adjacent) read of uploaded quotation documents — Medium per §29 (file disclosure; gated today by the single-owner model, which the audit records as ⚠️ in SECURITY.md).

Reproduction / Test:
Live probe with a second session: **Not Executed — Production Safety Restriction**. Safe regression: route source verified to match the two correct serve routes; tenant isolation continues to be enforced by the DAO-level `businessId` scoping guarded by `tests/integration/isolation.test.ts`.

Root Cause:
The route predates the `requireOrg`/`authorizeOrg` standard and was never migrated when the other serve paths were.

Recommended Fix (applied):
Same two-line guard as every other serve route.

Regression Test:
Isolation suite (DB-backed) + code-convention grep: `grep -L authorizeOrg src/app/api/**/image/route.ts src/app/api/**/download/route.ts src/app/api/**/attachments/[[]attachmentId[]]/route.ts` → empty.

Verification:
Manual source read of all three serve routes; suite green (1585 baseline + new tests).

---

### [Info] No AV scanning, no processing timeouts, `sharp` undeclared (FU-07)

Status: **Deferred (documented)** — `sharp@^0.35.4` **Fixed** this pass (was a transitive/hoisted dependency that `floor-plans.ts:51` dynamically imports; now declared in `dependencies`, lockfile delta minimal, `npm audit` 0 vulnerabilities). The two hardening items remain open by operator decision:

1. **No virus/malware scanning.** No ClamAV/clamd integration exists (grep: zero hits; no AV dependency). Uploaded bytes are validated by magic bytes + allow-list + size caps only. *Accepted residual:* content is stored under random names, served with `nosniff` + CORP `same-origin` + per-request CSP (§11), never executed server-side.
2. **No decode/parse timeout on PDF/image processing.** Floor-plan preprocessing (`floor-plans.ts:36-80`) decodes via sharp with dimension/size caps (2048px, 2 MB output) but no wall-clock timeout; PDFs are stored/served as bytes, never parsed server-side today. *Accepted residual:* a hostile image could burn CPU during floor-plan preprocessing — bounded by the 2 MB/20 MB upload caps, not by time.

Risk:
Malicious-document and decompression-denial exposure at the upload boundary.

Affected Area:
- `src/server/floor-plans.ts:36-80` (sharp preprocess, dynamic import at `:51`)
- `package.json` — `sharp: ^0.35.4` (declared this pass; matches Next's shipped 0.35.4)
- Future: any server-side PDF parse (`@react-pdf/renderer` output only today)

Evidence:
- `node -e` dependency check: `deps sharp: ^0.35.4`.
- Archive bombs: no extraction surface — `archiver` present only for `db:backup` (create-only); no unzip/yauzl/adm-zip/tar-extraction dependency or import.
- Oversized files: per-surface caps verified — certificates 20 MB (`certificates.ts:134`), receipts 10 MB (`receipts.ts:48`), expense receipts 10 MB (`tax-quarters.ts:349`), floor plans 20 MB (`floor-plans.ts:198`), logo 2 MB + `requireContentLength` pre-check (`business/logo/route.ts:25,32`).

Impact:
Undeclared-dependency breakage risk (resolved) + accepted scanning/timeout residual — Info per §29.

Recommended Fix (deferred):
1. Optional ClamAV at deploy (`CLAMAV_HOST`) scanning the buffer before the DAO — new infra dependency, operator call.
2. `Promise.race` timeout around sharp preprocessing; revisit if/when server-side PDF parsing is added.

Verification:
`npm audit` → 0 vulnerabilities after the sharp add; suite green.

---

## §12 checklist coverage

| §12 item | Verdict | Where |
|---|---|---|
| File-type validation | ✅ | Sniff + allow-list at every binary upload DAO/route (FU-01/03) |
| MIME-type validation | ✅ | Sniffed, never client-declared (`sniff.ts`, all call sites grepped) |
| Extension validation | ✅ | `extensionForMimeType`/`safeExtensionForFilename` → `.bin` degrade (FU-02) |
| Magic-byte/content validation | ✅ | `sniffMimeType` — PNG/JPEG/WebP(fourcc)/PDF; CSV NUL probe (FU-04) |
| Filename sanitisation | ✅ | `sanitizeFilename` — path strip, control-char/quote neutralise, 200 cap (FU-05) |
| Path traversal | ✅ | Random 24-hex stored names + `assertSafePath` on write/read/delete (`storage.ts:24-29,43`) |
| Executable upload risk | ✅ | Extension from sniffed type only; unknown → `.bin`; no `.exe/.html` reachable (FU-02) |
| Archive bombs | ✅ (n/a) | No extraction surface (`archiver` is backup create-only) |
| Oversized files | ✅ | Per-surface caps 2/10/20 MB + `requireContentLength` on logo (evidence in FU-07) |
| Decompression attacks | ✅ (n/a) | No decompression; sharp path capped by dimensions/bytes |
| Malicious documents | ⏳ | AV deferred (FU-07) |
| Public bucket exposure | ✅ (n/a) | Local FS only, no bucket/CDN (§02 recon) |
| Predictable storage paths | ✅ | `randomUUID().slice(0,24)` per file (`storage.ts:43`) |
| Authorisation checks on downloads | ✅ | All three serve routes: `requireOrg` + `authorizeOrg` (FU-06) |
| Signed URL lifetime | ✅ (n/a) | No signed URLs — downloads are authenticated routes |
| Metadata leakage | ✅ | Stored/displayed names sanitised (FU-05); no server paths in responses |
| Virus/malware scanning | ⏳ | Deferred (FU-07) |
| Image-processing risks | ⏳ | sharp declared; re-encode-everything not implemented (FU-07 residual) |
| PDF processing risks | ✅ (n/a→⏳) | PDFs never parsed server-side (stored/served as bytes); timeout deferred with FU-07 if that changes |
| Server-side rendering risks | ✅ | `nosniff` + CORP `same-origin` + COOP + per-request CSP (§11 BS-06), `Content-Disposition` via shared helper (FU-05) |
| *Filename/MIME change cannot bypass* | ✅ | Neither input reaches policy: type from content, extension from type, stored name from RNG (FU-01/02/03) |

## Residual risks (accepted)

1. **No AV scanning** — FU-07 item 1.
2. **No processing wall-clock timeout** — FU-07 item 2.
3. **Images served as-uploaded** (not re-encoded) — mitigated by nosniff/CORP/CSP; re-encode-everything is a cost/latency decision.
4. **Single-owner authorisation model** (SECURITY.md ⚠️) — FU-06 aligns this route with `authorizeOrg`, but the role matrix itself is a separate workstream.
