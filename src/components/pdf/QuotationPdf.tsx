import { Document, Page, Text, View, Image, StyleSheet } from "@react-pdf/renderer";
import type { QuoteDto } from "@/server/quotations";
import { formatPenceAsGBP, formatBpAsPercent } from "@/lib/money";
import { formatDate } from "@/lib/format";
import { CATEGORY_LABELS } from "@/lib/calc/types";
import { distributePence } from "@/lib/calc/clientPricing";
import { markdownToPdfText } from "@/lib/pdf-markdown";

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

const styles = StyleSheet.create({
  page: {
    padding: 36,
    fontSize: 10,
    color: "#1e293b",
    fontFamily: "Helvetica",
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
    paddingBottom: 14,
    marginBottom: 14,
  },
  logoWrap: { height: 48, width: 160, marginBottom: 6 },
  logo: { width: "100%", height: "100%", objectFit: "contain" },
  bizName: { fontSize: 20, fontWeight: "bold", color: "#0f172a" },
  bizContact: { fontSize: 9, color: "#475569", marginTop: 2, lineHeight: 1.4 },
  clientBlock: { alignItems: "flex-end", maxWidth: 280 },
  clientLabel: { fontSize: 8, color: "#94a3b8", textTransform: "uppercase", letterSpacing: 0.8, marginBottom: 3 },
  clientName: { fontSize: 11, fontWeight: "bold", color: "#0f172a", textAlign: "right" },
  clientValue: { fontSize: 9, color: "#475569", lineHeight: 1.4, textAlign: "right", marginTop: 1 },
  titleBand: { alignItems: "center", paddingTop: 4, marginBottom: 16 },
  docTitle: { fontSize: 22, fontWeight: "bold", color: "#6d28d9" },
  docMeta: { fontSize: 9, color: "#475569", marginTop: 4, textAlign: "center", lineHeight: 1.4 },
  section: { marginTop: 18 },
  sectionTitle: { fontSize: 11, fontWeight: "bold", color: "#334155", marginBottom: 6 },
  itemAttrs: { fontSize: 8, color: "#94a3b8", marginTop: 1 },
  titleBlock: { marginBottom: 10 },
  titleValue: { fontSize: 13, fontWeight: "bold", color: "#0f172a" },
  descValue: { fontSize: 9, color: "#475569", lineHeight: 1.5, marginTop: 4 },
  table: { marginTop: 4 },
  tableHead: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: "#cbd5e1", paddingBottom: 5, marginBottom: 4 },
  tableHeadCell: { fontSize: 8, color: "#64748b", textTransform: "uppercase", letterSpacing: 0.4 },
  tableRow: { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: "#e2e8f0", paddingVertical: 4 },
  cell: { fontSize: 9, color: "#1e293b" },
  cellDim: { fontSize: 8, color: "#64748b" },
  colDesc: { flex: 3.2 },
  colCat: { flex: 1.4 },
  colQty: { flex: 0.7, textAlign: "right" },
  colUnit: { flex: 1, textAlign: "right" },
  colPrice: { flex: 1.2, textAlign: "right" },
  colAmount: { flex: 1.2, textAlign: "right" },
  totals: { marginTop: 12, marginLeft: "auto", width: 240 },
  totalRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 2.5 },
  totalLabel: { fontSize: 9, color: "#475569" },
  totalValue: { fontSize: 9, color: "#1e293b", textAlign: "right" },
  grandRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 4, borderTopWidth: 1, borderTopColor: "#334155", marginTop: 4 },
  grandLabel: { fontSize: 11, fontWeight: "bold", color: "#0f172a" },
  grandValue: { fontSize: 11, fontWeight: "bold", color: "#0f172a" },
  vatRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 2 },
  note: { fontSize: 8.5, color: "#475569", lineHeight: 1.5, marginTop: 4 },
  terms: { fontSize: 8.5, color: "#475569", lineHeight: 1.5, marginTop: 4 },
  footer: { position: "absolute", bottom: 24, left: 36, right: 36, flexDirection: "row", justifyContent: "space-between", borderTopWidth: 0.5, borderTopColor: "#e2e8f0", paddingTop: 6 },
  footerText: { fontSize: 7.5, color: "#94a3b8" },
  hr: { borderBottomWidth: 0.5, borderBottomColor: "#e2e8f0", marginVertical: 10 },
  breakInside: { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: "#e2e8f0", paddingVertical: 4 },
  sigBlock: { marginTop: 16, borderWidth: 0.5, borderColor: "#10b981", borderRadius: 4, padding: 12, backgroundColor: "#f0fdf4" },
  sigLabel: { fontSize: 8, color: "#64748b", textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 6 },
  sigImage: { width: 180, height: 60, objectFit: "contain" },
  sigName: { fontSize: 9, color: "#1e293b", marginTop: 6 },
  sigMeta: { fontSize: 7.5, color: "#64748b", marginTop: 2 },
});

export function QuotationPdf({ quote, business, client, paymentTerms, termsAndConditions, bankAccountName, bankSortCode, bankAccountNumber, bankName, issuedAt, signatureImageUri, signatureName, signatureDate, signatureIp, showCancellationNotice, earlyStartConsent, earlyStartConsentDate, earlyStartConsentIp, businessEmail, variationClause: _variationClause, dayRatePence: _dayRatePence, calloutRatePence: _calloutRatePence, priceFixPeriodDays: _priceFixPeriodDays, priceFluctuationThresholdBp: _priceFluctuationThresholdBp, depositPercentBp, requireDeposit, grandTotalPence, paymentScheduleJson }: PdfProps) {
  const vat = formatBpAsPercent(quote.vatRateBp);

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
      <Page size="A4" style={styles.page}>
        {/* Header — business left, client right */}
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            {business.logoDataUri ? (
              <View style={styles.logoWrap}>
                {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf Image has no alt prop */}
                <Image src={business.logoDataUri} style={styles.logo} />
              </View>
            ) : null}
            <Text style={styles.bizName}>{business.name}</Text>
            <Text style={styles.bizContact}>
              {[business.contactName, business.addressLine1, business.city, business.county, business.postcode]
                .filter(Boolean)
                .join("\n")}
            </Text>
            {business.phone ? <Text style={styles.bizContact}>T: {business.phone}</Text> : null}
            {business.email ? <Text style={styles.bizContact}>{business.email}</Text> : null}
            {business.website ? <Text style={styles.bizContact}>{business.website}</Text> : null}
            {business.businessHours ? <Text style={styles.bizContact}>Hours: {business.businessHours}</Text> : null}
            {business.registrationNo ? <Text style={styles.bizContact}>Company: {business.registrationNo}</Text> : null}
          </View>
          {resolvedClient ? (
            <View style={styles.clientBlock}>
              <Text style={styles.clientLabel}>Prepared for</Text>
              <Text style={styles.clientName}>{resolvedClient.companyName || resolvedClient.name}</Text>
              {resolvedClient.companyName ? <Text style={styles.clientValue}>{resolvedClient.name}</Text> : null}
              {resolvedClient.addressLine1 || resolvedClient.addressLine2 ? (
                <Text style={styles.clientValue}>
                  {[resolvedClient.addressLine1, resolvedClient.addressLine2].filter(Boolean).join("\n")}
                </Text>
              ) : null}
              {resolvedClient.city || resolvedClient.county || resolvedClient.postcode ? (
                <Text style={styles.clientValue}>
                  {[resolvedClient.city, resolvedClient.county, resolvedClient.postcode].filter(Boolean).join(", ")}
                </Text>
              ) : null}
              {resolvedClient.phone ? <Text style={styles.clientValue}>T: {resolvedClient.phone}</Text> : null}
              {resolvedClient.email ? <Text style={styles.clientValue}>{resolvedClient.email}</Text> : null}
            </View>
          ) : null}
        </View>

        {/* Document title band */}
        <View style={styles.titleBand}>
          <Text style={styles.docTitle}>Quotation</Text>
          <Text style={styles.docMeta}>
            {`${quote.quoteNumber} · Issue date: ${formatDate(issuedAt ?? new Date())}`}
            {quote.validUntil ? ` · Valid until: ${formatDate(quote.validUntil)}` : ""}
            {` · Revision ${quote.revision}`}
          </Text>
        </View>

        {/* Job */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>The job</Text>
          <View style={styles.titleBlock}>
            <Text style={styles.titleValue}>{quote.title || "Quotation"}</Text>
            {quote.description ? <Text style={styles.descValue}>{quote.description}</Text> : null}
          </View>
          {quote.scopeOfWork ? <Text style={styles.note}>Scope: {quote.scopeOfWork}</Text> : null}
          {quote.scheduleNotes ? <Text style={styles.note}>Schedule: {quote.scheduleNotes}</Text> : null}
          {quote.siteAddressLine1 || quote.startDate ? (
            <Text style={styles.note}>
              {[quote.siteAddressLine1, quote.siteCity, quote.sitePostcode].filter(Boolean).join(", ") ? `Site: ${[quote.siteAddressLine1, quote.siteCity, quote.sitePostcode].filter(Boolean).join(", ")}` : ""}
              {quote.startDate ? ` · Starts: ${formatDate(quote.startDate)}` : ""}
              {quote.completionDate ? ` · By: ${formatDate(quote.completionDate)}` : ""}
            </Text>
          ) : null}
        </View>

        {/* Line items */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Pricing</Text>
          <View style={styles.table}>
            <View style={styles.tableHead}>
              <Text style={[styles.tableHeadCell, styles.colDesc]}>Description</Text>
              <Text style={[styles.tableHeadCell, styles.colCat]}>Category</Text>
              <Text style={[styles.tableHeadCell, styles.colQty]}>Qty</Text>
              <Text style={[styles.tableHeadCell, styles.colUnit]}>Unit</Text>
              <Text style={[styles.tableHeadCell, styles.colPrice]}>Unit price</Text>
              <Text style={[styles.tableHeadCell, styles.colAmount]}>Amount</Text>
            </View>
            {confirmedItems.map((li, i) => (
              <View key={li.id} style={i === confirmedItems.length - 1 ? styles.tableRow : styles.breakInside}>
                <Text style={[styles.cell, styles.colDesc]}>
                  {li.description || "—"}
                  {li.attributes.length > 0 ? (
                    <Text style={styles.itemAttrs}>
                      {`\n${li.attributes.map((a) => `${a.label}: ${a.value}`).join(" · ")}`}
                    </Text>
                  ) : null}
                </Text>
                <Text style={[styles.cellDim, styles.colCat]}>{CATEGORY_LABELS[li.category]}</Text>
                <Text style={[styles.cell, styles.colQty]}>
                  {li.category === "LABOUR" ? (li.labourHours ?? li.quantity) : li.quantity}
                </Text>
                <Text style={[styles.cellDim, styles.colUnit]}>{li.unit}</Text>
                <Text style={[styles.cell, styles.colPrice]}>{formatUnitPrice(li, charges[i] ?? 0)}</Text>
                <Text style={[styles.cell, styles.colAmount]}>{charges[i] ? formatPenceAsGBP(charges[i]) : ""}</Text>
              </View>
            ))}
          </View>

          <View style={styles.totals}>
            {categoryTotals.map(([label, value]) => (
              <TotalRow key={label} label={label} value={value} />
            ))}
            <TotalRow label="Subtotal" value={chargeTargetPence} strong />
            {discountPence > 0 ? <TotalRow label="Discount" value={-discountPence} /> : null}
            <View style={styles.vatRow}>
              <Text style={styles.totalLabel}>VAT ({vat})</Text>
              <Text style={styles.totalValue}>{formatPenceAsGBP(quote.vatAmountPence ?? 0)}</Text>
            </View>
            <View style={styles.grandRow}>
              <Text style={styles.grandLabel}>Total (incl. VAT)</Text>
              <Text style={styles.grandValue}>{formatPenceAsGBP(quote.grandTotalPence ?? 0)}</Text>
            </View>
          </View>
        </View>

        {/* Terms */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Terms</Text>
          <Text style={styles.terms}>{paymentTerms || quote.paymentTerms}</Text>
          {termsAndConditions ? <Text style={styles.terms}>{markdownToPdfText(termsAndConditions)}</Text> : null}
          {bankAccountName || bankSortCode || bankAccountNumber ? (
            <Text style={styles.terms}>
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
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Payment schedule</Text>
              {hasDeposit ? (
                <Text style={styles.terms}>
                  A deposit of {formatBpAsPercent(depositBp)} ({formatPenceAsGBP(Math.round(total * depositBp / 10000))}) is required upon acceptance. The balance of {formatPenceAsGBP(total - Math.round(total * depositBp / 10000))} is due upon completion.
                </Text>
              ) : null}
              {milestones.length > 0 ? (
                <Text style={styles.terms}>
                  {milestones.map((m, i) => `${i + 1}. ${m.label}: ${formatBpAsPercent(m.percentBp)} (${formatPenceAsGBP(Math.round(total * m.percentBp / 10000))})`).join("\n")}
                </Text>
              ) : null}
            </View>
          );
        })()}

        <View style={styles.hr} />
        <Text style={styles.note}>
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

        <View style={styles.footer} fixed>
          <Text style={styles.footerText}>{business.name}</Text>
          <Text style={styles.footerText}>{quote.quoteNumber} · rev {quote.revision}</Text>
          <Text style={styles.footerText}>Page </Text>
        </View>
      </Page>
    </Document>
  );
}

function TotalRow({ label, value, strong }: { label: string; value: number | null; strong?: boolean }) {
  if (value === null || value === undefined) return null;
  return (
    <View style={styles.totalRow}>
      <Text style={strong ? { fontWeight: "bold" } : styles.totalLabel}>{label}</Text>
      <Text style={strong ? { fontWeight: "bold" } : styles.totalValue}>{formatPenceAsGBP(value)}</Text>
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
    <View style={styles.sigBlock}>
      <Text style={styles.sigLabel}>Signed acceptance</Text>
      {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf Image has no alt prop */}
      <Image src={imageUri} style={styles.sigImage} />
      {name ? <Text style={styles.sigName}>Signed by: {name}</Text> : null}
      {date ? <Text style={styles.sigMeta}>Date: {date}</Text> : null}
      {ip ? <Text style={styles.sigMeta}>IP: {ip}</Text> : null}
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
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>Your right to cancel</Text>
      <Text style={styles.terms}>
        Cancellation notice (Consumer Contracts Regulations 2013)
      </Text>
      <Text style={styles.terms}>
        You have the right to cancel this contract within 14 days without giving any reason. The cancellation period
        will expire after 14 days from the day on which you enter into this contract.
      </Text>
      <Text style={styles.terms}>
        To exercise the right to cancel, you must inform us of your decision to cancel this contract by a clear
        statement (e.g. a letter sent by post or email). You may use the model cancellation form below, but it is not
        obligatory.
      </Text>
      <Text style={styles.terms}>
        To meet the cancellation deadline, it is sufficient for you to send your communication concerning your exercise
        of the right to cancel before the cancellation period has expired.
      </Text>

      <View style={{ marginTop: 8, borderWidth: 0.5, borderColor: "#cbd5e1", borderRadius: 4, padding: 10 }}>
        <Text style={{ fontSize: 9, fontWeight: "bold", color: "#334155", marginBottom: 4 }}>MODEL CANCELLATION FORM</Text>
        <Text style={[styles.terms, { fontStyle: "italic", marginBottom: 4 }]}>
          (Complete and return this form only if you wish to withdraw from the contract)
        </Text>
        <Text style={styles.terms}>To: {businessName}</Text>
        {businessEmail ? <Text style={styles.terms}>{businessEmail}</Text> : null}
        <Text style={styles.terms}>
          I/We (*) hereby give notice that I/We (*) cancel my/our (*) contract for the supply of the following service:
        </Text>
        <Text style={styles.terms}>_________________________________________________________</Text>
        <Text style={styles.terms}>Ordered on / received on (*): ___________________________</Text>
        <Text style={styles.terms}>Name of consumer(s): ____________________________________</Text>
        <Text style={styles.terms}>Address of consumer(s): _________________________________</Text>
        <Text style={styles.terms}>                        _________________________________</Text>
        <Text style={styles.terms}>
          Signature of consumer(s) (only if this form is notified on paper):
        </Text>
        <Text style={styles.terms}>_________________________________________________________</Text>
        <Text style={styles.terms}>Date: ___________________________________________________</Text>
        <Text style={[styles.terms, { marginTop: 4, fontSize: 7.5, color: "#94a3b8" }]}> (*) Delete as appropriate.</Text>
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
    <View style={[styles.sigBlock, { borderColor: "#f59e0b", backgroundColor: "#fffbeb" }]}>
      <Text style={styles.sigLabel}>Express request to start work early</Text>
      <Text style={styles.terms}>
        I request that work begins before the 14-day cancellation period ends. I understand that if I cancel after work
        has started, I will be charged proportionally for work already completed.
      </Text>
      {name ? <Text style={styles.sigName}>Signed by: {name}</Text> : null}
      {date ? <Text style={styles.sigMeta}>Date: {date}</Text> : null}
      {ip ? <Text style={styles.sigMeta}>IP: {ip}</Text> : null}
    </View>
  );
}
