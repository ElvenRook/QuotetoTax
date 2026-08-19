# GDPR & Data Retention

How Quotation Master handles personal data for clients, quotations, invoices and
email records — including the HMRC record-keeping rules that override erasure,
and the operational purge you must run to satisfy storage limitation.

## The law, in one paragraph

UK GDPR gives individuals the right to erasure (Art. 17), **but** Art. 17(3)(b)
permits keeping data where statutory record-keeping requires it. For UK VAT
records HMRC requires businesses to keep - and be able to produce - invoices
(including the customer's name and address) for **6 years from the date of
issue** (VAT Regs 1995 reg 31; HMRC guidance VATREC3021, CH15200; Companies Act
2006 s.388 for company records). Invoice numbers must be **sequential and
unique** (VAT Regs 1995 reg 14(1)(a); VATREC5010) - they are not personal data
and must never be reused, rewritten or removed. After the 6-year window, storage
limitation (Art. 5(1)(e)) requires personal data to be deleted or anonymised.

Quotations carry no such statutory requirement, so their storage limitation is
business-driven: rejected quotations keep their client data for a 12-month
re-quote / dispute window, then the same operator purge anonymises them (see
section 2b).

## What Quotation Master does

### 1. Retention start is computed, not guessed

Every invoice gets a `retainedUntil` at creation: **6 years from issue date**
when the invoice has one, otherwise **6 years from creation** (drafts). When an
invoice is sent (`setInvoiceStatus` → SENT) the tax point becomes known, so
`retainedUntil` is recomputed from the issue date. This is `retainUntilFor()` in
`src/server/invoices.ts` — pure, unit-tested.

### 2. Retention end is enforced by an operator run

`npm run db:purge-retired` (script: `scripts/purge-retired-invoices.ts`,
engine: `purgeRetiredInvoiceData()` in `src/server/invoices.ts`) finds every
invoice past `retainedUntil` and strips **only the personal data**:

- keeps: invoice number, amounts, VAT, dates, status, payments, line items,
  revision history, and the retired-invoice marker in the title;
- removes: the bill-to snapshot (name, company, address, phone, email), the
  client link, and the identifying title;
- also detaches the **source quotation's** client PII (client link, site
  contact/address) so the trail is fully anonymised.

Idempotent, and `--dry-run` previews before any write. Run it against your
production DB **after** a backup (`npm run db:backup`), ideally on a schedule
(quarterly is plenty). The 6-year constant lives in `src/server/invoices.ts`
(`RETAIN_INVOICES_YEARS`).

> The backfill migration `20260819123320_add_invoice_retained_until` already
> set `retainedUntil` for invoices created before this feature: `issuedAt + 6y`
> where issued, else `createdAt + 6y`.

### 2b. Rejected quotations — 12-month window, then anonymised

Quotations are **not** HMRC VAT records, so no statutory retention applies to
them. But a rejected quotation is still a legitimate business record: it is the
evidence of the offer if a dispute arises (Limitation Act 1980), it feeds the
pricing analytics, and "rejected" in practice often means "revise and re-quote"
— so it is **not** auto-deleted at rejection. Instead:

- when a quotation is marked REJECTED, it gets `retainedUntil = rejectedAt + 12
  months` (`RETAIN_REJECTED_QUOTES_YEARS` in `src/server/quotations.ts`);
- the same `npm run db:purge-retired` operator run anonymises rejected
  quotations past their window: number, amounts and line items survive
  (pricing analytics), client PII does not (client link, site contact/address,
  and the title becomes `[Retired quotation - date]`);
- quotations that were **invoiced** are skipped here — the invoice's own 6-year
  purge already detaches their client PII, so they keep it until then.

### 3. Erasure requests (GDPR Art. 17)

`redactClientData()` in `src/server/invoices.ts` erases a client's personal data
on request while honouring the 6-year HMRC override:

- invoices keep amounts/dates/numbers (they cannot be deleted or renumbered —
  see VATREC5010) but lose every identifying field, including the client name
  that used to survive in the title (replaced with `[Erased client — date]`);
- the client row is soft-deleted (all PII nulled);
- related quotations lose client PII;
- related email records get `retainedUntil` scheduled for hard deletion and
  their body/subject/recipient redacted.

### 4. Subject access requests (GDPR Art. 15)

`exportClientData()` in `src/server/invoices.ts` returns everything held about a
client: profile, quotations, invoices (with payment history) and emails.

### 5. Share links (client-facing views)

The send panels can share a quotation/invoice via WhatsApp or clipboard. The
share is a **capability URL** (`/s/<token>`): a 192-bit random token, valid
**30 days** (`SHARE_LINK_TTL_DAYS` in `src/server/shares.ts`), no cookies, no
auth. It renders only the shared document (number, totals, line items) plus a
PDF download — nothing else. `ShareLink` rows record creation/expiry/last
access for the audit trail; a share never links back to the client's stored
records beyond the document itself. Erasure requests (`redactClientData`) don't
need to touch share links — they expire on their own and reference no client
row directly.

## What the guardrails prevent

- **Settings** (`src/components/settings/Settings.tsx`) warn on both number
  format fields: numbers must stay sequential and unique, and must not contain
  client names or personal data — a client name in an invoice number would make
  the number itself personal data and break the retention override.
- The number-format rules live in the **quote/invoice numbering** logic
  (`Business.quoteSeq` / `BusinessSettings.quoteNumberFormat`,
  `invoiceSeq` / `invoiceNumberFormat`); both default to
  `{PREFIX}-{SEQ:5}-{YYYY}` and are purely sequential.

## Code map

| Concern | Location |
| --- | --- |
| Retention computation | `retainUntilFor()` - `src/lib/retention.ts` (shared; invoice wrapper `retainUntilFor()` in `src/server/invoices.ts`) |
| Retention enforcement (invoices) | `purgeRetiredInvoiceData()` - `src/server/invoices.ts` |
| Retention enforcement (rejected quotations) | `purgeRetiredQuoteData()` - `src/server/quotations.ts` |
| Operator purge (both) | `scripts/purge-retired-invoices.ts` (also sweeps rejected quotations) |
| Erasure (Art. 17) | `redactClientData()` - `src/server/invoices.ts` |
| SAR export (Art. 15) | `exportClientData()` - `src/server/invoices.ts` |
| Email record retention | `EmailRecord.retainedUntil` - `prisma/schema.prisma` |
| Numbering guardrail text | `src/components/settings/Settings.tsx` |