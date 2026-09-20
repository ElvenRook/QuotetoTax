import { Document, Page, Text, View, Image } from "@react-pdf/renderer";
import type { QuoteDto } from "@/server/quotations";
import { formatPenceAsGBP, formatBpAsPercent } from "@/lib/money";
import { formatDate } from "@/lib/format";
import { CATEGORY_LABELS } from "@/lib/calc/types";
import { distributePence } from "@/lib/calc/clientPricing";
import { markdownToPdfText } from "@/lib/pdf-markdown";
import { createQuotationStyles } from "./createQuotationStyles";
import { defaultColors } from "./design-tokens";
import "./fonts";

export interface PdfBusinessInfo {
  name: string;
  contactName?: string | null;
  addressLine1?: string | null;
  addressLine2?: string | null;
  city?: string | null;
  county?: string | null;
  postcode?: string | null;
  phone?: string | null;
  email?: string | null;
  website?: string | null;
  businessHours?: string | null;
  registrationNo?: string | null;
  vatNumber?: string | null;
  logoDataUri?: string | null;
  brandColor?: string | null;
}

export interface PdfClientInfo {
  name: string;
  companyName?: string | null;
  addressLine1?: string | null;
  addressLine2?: string | null;
  city?: string | null;
  county?: string | null;
  postcode?: string | null;
  email?: string | null;
  phone?: string | null;
}

export interface PdfProps {
  quote: QuoteDto;
  business: PdfBusinessInfo;
  client?: PdfClientInfo | null;
  paymentTerms?: string;
  termsAndConditions?: string;
  bankAccountName?: string;
  bankSortCode?: string;
  bankAccountNumber?: string;
  bankName?: string;
  issuedAt?: Date | null;
  /** When provided, the PDF includes a signed acceptance block with the signature image. */
  signatureImageUri?: string | null;
  signatureName?: string | null;
  signatureDate?: string | null;
  signatureIp?: string | null;
  /** UK Consumer Contracts Regulations 2013 */
  showCancellationNotice?: boolean;
  earlyStartConsent?: boolean;
  earlyStartConsentDate?: string | null;
  earlyStartConsentIp?: string | null;
  businessEmail?: string | null;
  /** Variation clause + rates */
  variationClause?: string;
  dayRatePence?: number | null;
  calloutRatePence?: number | null;
  priceFixPeriodDays?: number;
  priceFluctuationThresholdBp?: number;
  /** Deposit & payment schedule */
  depositPercentBp?: number | null;
  requireDeposit?: boolean;
  grandTotalPence?: number | null;
  paymentScheduleJson?: string | null;
}

const extra = {
  itemAttrs: { fontSize: 8, color: defaultColors.textLight, marginTop: 1 },
  titleBlock: { marginBottom: 10 },
  colCat: { flex: 1.4 },
  breakInside: { flexDirection: "row" as const, borderBottomWidth: 0.5, borderBottomColor: defaultColors.border, paddingVertical: 4 },
  hr: { borderBottomWidth: 0.5, borderBottomColor: defaultColors.border, marginVertical: 10 },
  sigBlock: { marginTop: 16, borderWidth: 0.5, borderColor: "#10b981", borderRadius: 4, padding: 12, backgroundColor: "#f0fdf4" },
  sigLabel: { fontSize: 8, color: defaultColors.textMuted, textTransform: "uppercase" as const, letterSpacing: 0.5, marginBottom: 6 },
  sigImage: { width: 180, height: 60, objectFit: "contain" as const },
  sigName: { fontSize: 9, color: defaultColors.text, marginTop: 6 },
  sigMeta: { fontSize: 7.5, color: defaultColors.textMuted, marginTop: 2 },
  earlyStartBlock: { marginTop: 16, borderWidth: 0.5, borderColor: "#f59e0b", borderRadius: 4, padding: 12, backgroundColor: "#fffbeb" },
  cancellationBox: { marginTop: 8, borderWidth: 0.5, borderColor: "#cbd5e1", borderRadius: 4, padding: 10 },
  cancelTitle: { fontSize: 9, fontWeight: "bold" as const, color: "#334155", marginBottom: 4 },
  cancelItalic: { fontStyle: "italic" as const, marginBottom: 4 },
  cancelSmall: { marginTop: 4, fontSize: 7.5, color: defaultColors.textLight },
  vatRow: { flexDirection: "row" as const, justifyContent: "space-between" as const, paddingVertical: 2 },
};

// Default styles for subcomponents outside QuotationPdf scope
const defaultSubStyles = createQuotationStyles({ brandColor: "#1e293b" });

export function QuotationPdf({ quote, business, client, paymentTerms, termsAndConditions, bankAccountName, bankSortCode, bankAccountNumber, bankName, issuedAt, signatureImageUri, signatureName, signatureDate, signatureIp, showCancellationNotice, earlyStartConsent, earlyStartConsentDate, earlyStartConsentIp, businessEmail, variationClause: _variationClause, dayRatePence: _dayRatePence, calloutRatePence: _calloutRatePence, priceFixPeriodDays: _priceFixPeriodDays, priceFluctuationThresholdBp: _priceFluctuationThresholdBp, depositPercentBp, requireDeposit, grandTotalPence, paymentScheduleJson }: PdfProps) {
  const vat = formatBpAsPercent(quote.vatRateBp);
  const s = createQuotationStyles({ brandColor: business.brandColor || "#1e293b" });

  const netPricePence = (quote.netSubtotalPence ?? 0) + (quote.estimatedProfitPence ?? 0);
  const discountPence = quote.discountPence ?? 0;
  const chargeTargetPence = netPricePence + discountPence;
  // Unconfirmed (AI-suggested, not yet accepted) items count as zero in totals;
  // exclude them from the client-facing pricing table too.
  const confirmedItems = quote.lineItems.filter((li) => li.isConfirmed !== false);
  const charges = distributePence(confirmedItems.map((li) => li.totalPence ?? 0), chargeTargetPence);
  // Client address falls back to the quote's site address when the client
  // record has no address entered (the site is often the only address known).
  const resolvedClient: PdfClientInfo | null = client
    ? {
        ...client,
        addressLine1: client.addressLine1 ?? quote.siteAddressLine1,
        addressLine2: client.addressLine2 ?? quote.siteAddressLine2,
        city: client.city ?? quote.siteCity,
        postcode: client.postcode ?? quote.sitePostcode,
      }
    : null;
  const categoryTotals = (() => {
    const map = new Map<string, number>();
    confirmedItems.forEach((li, i) => {
      const label = CATEGORY_LABELS[li.category];
      map.set(label, (map.get(label) ?? 0) + (charges[i] ?? 0));
    });
    return [...map.entries()].filter(([, v]) => v > 0);
  })();

  return (
    <Document title={`${quote.quoteNumber} — ${quote.title}`} author={business.name} subject={quote.title}>
      <Page size="A4" style={s.page}>
        <View style={s.accentBar} />
        {/* Header — business left, client right */}
        <View style={s.header}>
          <View style={{ flex: 1 }}>
            {business.logoDataUri ? (
              <View style={s.logoWrap}>
                {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf Image has no alt prop */}
                <Image src={business.logoDataUri} style={s.logo} />
              </View>
            ) : null}
            <Text style={s.bizName}>{business.name}</Text>
            <Text style={s.bizContact}>
              {[business.contactName, business.addressLine1, business.city, business.county, business.postcode]
                .filter(Boolean)
                .join("\n")}
            </Text>
            {business.phone ? <Text style={s.bizContact}>T: {business.phone}</Text> : null}
            {business.email ? <Text style={s.bizContact}>{business.email}</Text> : null}
            {business.website ? <Text style={s.bizContact}>{business.website}</Text> : null}
            {business.businessHours ? <Text style={s.bizContact}>Hours: {business.businessHours}</Text> : null}
            {business.registrationNo ? <Text style={s.bizContact}>Company: {business.registrationNo}</Text> : null}
          </View>
          {resolvedClient ? (
            <View style={s.clientBlock}>
              <Text style={s.clientLabel}>Prepared for</Text>
              <Text style={s.clientName}>{resolvedClient.companyName || resolvedClient.name}</Text>
              {resolvedClient.companyName ? <Text style={s.clientValue}>{resolvedClient.name}</Text> : null}
              {resolvedClient.addressLine1 || resolvedClient.addressLine2 ? (
                <Text style={s.clientValue}>
                  {[resolvedClient.addressLine1, resolvedClient.addressLine2].filter(Boolean).join("\n")}
                </Text>
              ) : null}
              {resolvedClient.city || resolvedClient.county || resolvedClient.postcode ? (
                <Text style={s.clientValue}>
                  {[resolvedClient.city, resolvedClient.county, resolvedClient.postcode].filter(Boolean).join(", ")}
                </Text>
              ) : null}
              {resolvedClient.phone ? <Text style={s.clientValue}>T: {resolvedClient.phone}</Text> : null}
              {resolvedClient.email ? <Text style={s.clientValue}>{resolvedClient.email}</Text> : null}
            </View>
          ) : null}
        </View>

        {/* Document title band */}
        <View style={s.titleBand}>
          <Text style={s.docTitle}>Quotation</Text>
          <Text style={s.docMeta}>
            {`${quote.quoteNumber} · Issue date: ${formatDate(issuedAt ?? new Date())}`}
            {quote.validUntil ? ` · Valid until: ${formatDate(quote.validUntil)}` : ""}
            {` · Revision ${quote.revision}`}
          </Text>
        </View>

        {/* Job */}
        <View style={s.section}>
          <Text style={s.sectionTitle}>The job</Text>
          <View style={extra.titleBlock}>
            <Text style={s.titleValue}>{quote.title || "Quotation"}</Text>
            {quote.description ? <Text style={s.descValue}>{quote.description}</Text> : null}
          </View>
          {quote.scopeOfWork ? <Text style={s.note}>Scope: {quote.scopeOfWork}</Text> : null}
          {quote.scheduleNotes ? <Text style={s.note}>Schedule: {quote.scheduleNotes}</Text> : null}
          {quote.siteAddressLine1 || quote.startDate ? (
            <Text style={s.note}>
              {[quote.siteAddressLine1, quote.siteCity, quote.sitePostcode].filter(Boolean).join(", ") ? `Site: ${[quote.siteAddressLine1, quote.siteCity, quote.sitePostcode].filter(Boolean).join(", ")}` : ""}
              {quote.startDate ? ` · Starts: ${formatDate(quote.startDate)}` : ""}
              {quote.completionDate ? ` · By: ${formatDate(quote.completionDate)}` : ""}
            </Text>
          ) : null}
        </View>

        {/* Line items */}
        <View style={s.section}>
          <Text style={s.sectionTitle}>Pricing</Text>
          <View style={s.table}>
            <View style={s.tableHead}>
              <Text style={[s.tableHeadCell, s.colDesc]}>Description</Text>
              <Text style={[s.tableHeadCell, extra.colCat]}>Category</Text>
              <Text style={[s.tableHeadCell, s.colQty]}>Qty</Text>
              <Text style={[s.tableHeadCell, s.colUnit]}>Unit</Text>
              <Text style={[s.tableHeadCell, s.colPrice]}>Unit price</Text>
              <Text style={[s.tableHeadCell, s.colAmount]}>Amount</Text>
            </View>
            {confirmedItems.map((li, i) => (
              <View key={li.id} style={i === confirmedItems.length - 1 ? s.tableRow : extra.breakInside}>
                <Text style={[s.cell, s.colDesc]}>
                  {li.description || "—"}
                  {li.attributes.length > 0 ? (
                    <Text style={extra.itemAttrs}>
                      {`\n${li.attributes.map((a) => `${a.label}: ${a.value}`).join(" · ")}`}
                    </Text>
                  ) : null}
                </Text>
                <Text style={[s.cellDim, extra.colCat]}>{CATEGORY_LABELS[li.category]}</Text>
                <Text style={[s.cell, s.colQty]}>
                  {li.category === "LABOUR" ? (li.labourHours ?? li.quantity) : li.quantity}
                </Text>
                <Text style={[s.cellDim, s.colUnit]}>{li.unit}</Text>
                <Text style={[s.cell, s.colPrice]}>{formatUnitPrice(li, charges[i] ?? 0)}</Text>
                <Text style={[s.cell, s.colAmount]}>{charges[i] ? formatPenceAsGBP(charges[i]) : ""}</Text>
              </View>
            ))}
          </View>

          <View style={s.totals}>
            {categoryTotals.map(([label, value]) => (
              <TotalRow key={label} label={label} value={value} />
            ))}
            <TotalRow label="Subtotal" value={chargeTargetPence} strong />
            {discountPence > 0 ? <TotalRow label="Discount" value={-discountPence} /> : null}
            <View style={extra.vatRow}>
              <Text style={s.totalLabel}>VAT ({vat})</Text>
              <Text style={s.totalValue}>{formatPenceAsGBP(quote.vatAmountPence ?? 0)}</Text>
            </View>
            <View style={s.grandRow}>
              <Text style={s.grandLabel}>Total (incl. VAT)</Text>
              <Text style={s.grandValue}>{formatPenceAsGBP(quote.grandTotalPence ?? 0)}</Text>
            </View>
          </View>
        </View>

        {/* Terms */}
        <View style={s.section}>
          <Text style={s.sectionTitle}>Terms</Text>
          <Text style={s.clause}>{paymentTerms || quote.paymentTerms}</Text>
          {termsAndConditions ? <Text style={s.clause}>{markdownToPdfText(termsAndConditions)}</Text> : null}
          {bankAccountName || bankSortCode || bankAccountNumber ? (
            <Text style={s.clause}>
              {[bankAccountName, bankSortCode ? `Sort code: ${bankSortCode}` : null, bankAccountNumber ? `Account: ${bankAccountNumber}` : null, bankName].filter(Boolean).join("\n")}
            </Text>
          ) : null}
        </View>

        {/* Payment schedule */}
        {(() => {
          const depositBp = depositPercentBp ?? (requireDeposit ? 2500 : null);
          const total = grandTotalPence ?? quote.grandTotalPence ?? 0;
          const hasDeposit = depositBp != null && depositBp > 0 && total > 0;
          let milestones: Array<{ label: string; percentBp: number }> = [];
          if (paymentScheduleJson) {
            try { milestones = JSON.parse(paymentScheduleJson); } catch { /* ignore */ }
          }
          if (!hasDeposit && milestones.length === 0) return null;
          return (
            <View style={s.section}>
              <Text style={s.sectionTitle}>Payment schedule</Text>
              {hasDeposit ? (
                <Text style={s.clause}>
                  A deposit of {formatBpAsPercent(depositBp)} ({formatPenceAsGBP(Math.round(total * depositBp / 10000))}) is required upon acceptance. The balance of {formatPenceAsGBP(total - Math.round(total * depositBp / 10000))} is due upon completion.
                </Text>
              ) : null}
              {milestones.length > 0 ? (
                <Text style={s.clause}>
                  {milestones.map((m, i) => `${i + 1}. ${m.label}: ${formatBpAsPercent(m.percentBp)} (${formatPenceAsGBP(Math.round(total * m.percentBp / 10000))})`).join("\n")}
                </Text>
              ) : null}
            </View>
          );
        })()}

        <View style={extra.hr} />
        <Text style={s.note}>
          This quotation is valid until {formatDate(quote.validUntil)}. Acceptance of this quotation constitutes agreement to
          the terms stated above. Figures are subject to any previously-agreed payment schedule.
        </Text>

        {signatureImageUri ? <SignatureBlock imageUri={signatureImageUri} name={signatureName} date={signatureDate} ip={signatureIp} /> : null}

        {showCancellationNotice && (
          <CancellationNoticeSection
            businessName={business.name}
            businessEmail={businessEmail}
          />
        )}

        {earlyStartConsent && (
          <EarlyStartConsentBlock date={earlyStartConsentDate} ip={earlyStartConsentIp} name={signatureName} />
        )}

        <View style={s.footer} fixed>
          <Text style={s.footerText}>{business.name}</Text>
          <Text style={s.footerText}>{quote.quoteNumber} · rev {quote.revision}</Text>
          <Text style={s.footerText}>Page </Text>
        </View>
      </Page>
    </Document>
  );
}

function TotalRow({ label, value, strong }: { label: string; value: number | null; strong?: boolean }) {
  if (value === null || value === undefined) return null;
  return (
    <View style={defaultSubStyles.totalRow}>
      <Text style={strong ? { fontWeight: "bold" } : defaultSubStyles.totalLabel}>{label}</Text>
      <Text style={strong ? { fontWeight: "bold" } : defaultSubStyles.totalValue}>{formatPenceAsGBP(value)}</Text>
    </View>
  );
}

function formatUnitPrice(li: QuoteDto["lineItems"][number], chargePence: number): string {
  const qty = li.category === "LABOUR" ? (li.labourHours ?? li.quantity) : li.quantity;
  if (!qty || qty <= 0 || chargePence <= 0) return "";
  const perUnit = Math.round(chargePence / qty);
  return li.category === "LABOUR" ? `${formatPenceAsGBP(perUnit)}/hr` : formatPenceAsGBP(perUnit);
}

function SignatureBlock({
  imageUri,
  name,
  date,
  ip,
}: {
  imageUri: string;
  name?: string | null;
  date?: string | null;
  ip?: string | null;
}) {
  return (
    <View style={extra.sigBlock}>
      <Text style={extra.sigLabel}>Signed acceptance</Text>
      {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf Image has no alt prop */}
      <Image src={imageUri} style={extra.sigImage} />
      {name ? <Text style={extra.sigName}>Signed by: {name}</Text> : null}
      {date ? <Text style={extra.sigMeta}>Date: {date}</Text> : null}
      {ip ? <Text style={extra.sigMeta}>IP: {ip}</Text> : null}
    </View>
  );
}

function CancellationNoticeSection({
  businessName,
  businessEmail,
}: {
  businessName: string;
  businessEmail?: string | null;
}) {
  return (
    <View style={defaultSubStyles.section}>
      <Text style={defaultSubStyles.sectionTitle}>Your right to cancel</Text>
      <Text style={defaultSubStyles.clause}>
        Cancellation notice (Consumer Contracts Regulations 2013)
      </Text>
      <Text style={defaultSubStyles.clause}>
        You have the right to cancel this contract within 14 days without giving any reason. The cancellation period
        will expire after 14 days from the day on which you enter into this contract.
      </Text>
      <Text style={defaultSubStyles.clause}>
        To exercise the right to cancel, you must inform us of your decision to cancel this contract by a clear
        statement (e.g. a letter sent by post or email). You may use the model cancellation form below, but it is not
        obligatory.
      </Text>
      <Text style={defaultSubStyles.clause}>
        To meet the cancellation deadline, it is sufficient for you to send your communication concerning your exercise
        of the right to cancel before the cancellation period has expired.
      </Text>

      <View style={{ marginTop: 8, borderWidth: 0.5, borderColor: "#cbd5e1", borderRadius: 4, padding: 10 }}>
        <Text style={{ fontSize: 9, fontWeight: "bold", color: "#334155", marginBottom: 4 }}>MODEL CANCELLATION FORM</Text>
        <Text style={[defaultSubStyles.clause, { fontStyle: "italic", marginBottom: 4 }]}>
          (Complete and return this form only if you wish to withdraw from the contract)
        </Text>
        <Text style={defaultSubStyles.clause}>To: {businessName}</Text>
        {businessEmail ? <Text style={defaultSubStyles.clause}>{businessEmail}</Text> : null}
        <Text style={defaultSubStyles.clause}>
          I/We (*) hereby give notice that I/We (*) cancel my/our (*) contract for the supply of the following service:
        </Text>
        <Text style={defaultSubStyles.clause}>_________________________________________________________</Text>
        <Text style={defaultSubStyles.clause}>Ordered on / received on (*): ___________________________</Text>
        <Text style={defaultSubStyles.clause}>Name of consumer(s): ____________________________________</Text>
        <Text style={defaultSubStyles.clause}>Address of consumer(s): _________________________________</Text>
        <Text style={defaultSubStyles.clause}>                        _________________________________</Text>
        <Text style={defaultSubStyles.clause}>
          Signature of consumer(s) (only if this form is notified on paper):
        </Text>
        <Text style={defaultSubStyles.clause}>_________________________________________________________</Text>
        <Text style={defaultSubStyles.clause}>Date: ___________________________________________________</Text>
        <Text style={[defaultSubStyles.clause, { marginTop: 4, fontSize: 7.5, color: "#94a3b8" }]}> (*) Delete as appropriate.</Text>
      </View>
    </View>
  );
}

function EarlyStartConsentBlock({
  date,
  ip,
  name,
}: {
  date?: string | null;
  ip?: string | null;
  name?: string | null;
}) {
  return (
    <View style={[extra.sigBlock, { borderColor: "#f59e0b", backgroundColor: "#fffbeb" }]}>
      <Text style={extra.sigLabel}>Express request to start work early</Text>
      <Text style={defaultSubStyles.clause}>
        I request that work begins before the 14-day cancellation period ends. I understand that if I cancel after work
        has started, I will be charged proportionally for work already completed.
      </Text>
      {name ? <Text style={extra.sigName}>Signed by: {name}</Text> : null}
      {date ? <Text style={extra.sigMeta}>Date: {date}</Text> : null}
      {ip ? <Text style={extra.sigMeta}>IP: {ip}</Text> : null}
    </View>
  );
}
