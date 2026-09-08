import { Document, Page, Text, View, Image, StyleSheet } from "@react-pdf/renderer";
import type { InvoiceDto } from "@/server/invoices";
import type { PdfBusinessInfo, PdfClientInfo } from "@/components/pdf/QuotationPdf";
import { formatPenceAsGBP, formatBpAsPercent } from "@/lib/money";
import { formatDate } from "@/lib/format";
import { markdownToPdfText } from "@/lib/pdf-markdown";

export interface InvoicePdfProps {
  invoice: InvoiceDto;
  business: PdfBusinessInfo;
  client?: PdfClientInfo | null;
  bankAccountName?: string;
  bankSortCode?: string;
  bankAccountNumber?: string;
  bankName?: string;
  termsAndConditions?: string;
}

const styles = StyleSheet.create({
  page: { padding: 36, fontSize: 10, color: "#1e293b", fontFamily: "Helvetica" },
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
  titleValue: { fontSize: 13, fontWeight: "bold", color: "#0f172a" },
  descValue: { fontSize: 9, color: "#475569", lineHeight: 1.5, marginTop: 4 },
  table: { marginTop: 4 },
  tableHead: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: "#cbd5e1", paddingBottom: 5, marginBottom: 4 },
  tableHeadCell: { fontSize: 8, color: "#64748b", textTransform: "uppercase", letterSpacing: 0.4 },
  tableRow: { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: "#e2e8f0", paddingVertical: 4 },
  cell: { fontSize: 9, color: "#1e293b" },
  cellDim: { fontSize: 8, color: "#64748b" },
  colDesc: { flex: 4 },
  colQty: { flex: 0.7, textAlign: "right" },
  colUnit: { flex: 1, textAlign: "right" },
  colPrice: { flex: 1.2, textAlign: "right" },
  colVat: { flex: 1, textAlign: "right" },
  colAmount: { flex: 1.2, textAlign: "right" },
  totals: { marginTop: 12, marginLeft: "auto", width: 240 },
  totalRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 2.5 },
  totalLabel: { fontSize: 9, color: "#475569" },
  totalValue: { fontSize: 9, color: "#1e293b", textAlign: "right" },
  grandRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 4, borderTopWidth: 1, borderTopColor: "#334155", marginTop: 4 },
  grandLabel: { fontSize: 11, fontWeight: "bold", color: "#0f172a" },
  grandValue: { fontSize: 11, fontWeight: "bold", color: "#0f172a" },
  note: { fontSize: 8.5, color: "#475569", lineHeight: 1.5, marginTop: 4 },
  clause: { fontSize: 8.5, color: "#1e293b", lineHeight: 1.5, marginTop: 6 },
  clauseTitle: { fontSize: 9.5, fontWeight: "bold", color: "#334155", marginTop: 8 },
  paymentsTable: { marginTop: 4 },
  paymentsHead: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: "#cbd5e1", paddingBottom: 4, marginBottom: 3 },
  paymentsHeadCell: { fontSize: 8, color: "#64748b", textTransform: "uppercase", letterSpacing: 0.4 },
  paymentsRow: { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: "#e2e8f0", paddingVertical: 3 },
  paymentsCell: { fontSize: 8.5, color: "#1e293b" },
  paymentsCellDim: { fontSize: 8, color: "#64748b" },
  payColDate: { flex: 1.2 },
  payColAmount: { flex: 1, textAlign: "right" },
  payColMethod: { flex: 1 },
  payColRef: { flex: 1.5 },
  footer: { position: "absolute", bottom: 24, left: 36, right: 36, flexDirection: "row", justifyContent: "space-between", borderTopWidth: 0.5, borderTopColor: "#e2e8f0", paddingTop: 6 },
  footerText: { fontSize: 7.5, color: "#94a3b8" },
});

export function InvoicePdf({ invoice, business, client, bankAccountName, bankSortCode, bankAccountNumber, bankName, termsAndConditions }: InvoicePdfProps) {
  const vat = formatBpAsPercent(invoice.vatRateBp);
  const isBusiness = invoice.clientIsBusiness;

  return (
    <Document title={`${invoice.invoiceNumber} — ${invoice.title}`} author={business.name} subject={invoice.title}>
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
              {[business.contactName, business.addressLine1, business.addressLine2, business.city, business.county, business.postcode]
                .filter(Boolean)
                .join("\n")}
            </Text>
            {business.phone ? <Text style={styles.bizContact}>T: {business.phone}</Text> : null}
            {business.email ? <Text style={styles.bizContact}>{business.email}</Text> : null}
            {business.website ? <Text style={styles.bizContact}>{business.website}</Text> : null}
            {business.registrationNo ? <Text style={styles.bizContact}>Company: {business.registrationNo}</Text> : null}
            {business.vatNumber ? <Text style={styles.bizContact}>VAT Reg No: {business.vatNumber}</Text> : null}
          </View>
          {client ? (
            <View style={styles.clientBlock}>
              <Text style={styles.clientLabel}>Bill to</Text>
              <Text style={styles.clientName}>{client.companyName || client.name}</Text>
              {client.companyName ? <Text style={styles.clientValue}>{client.name}</Text> : null}
              {client.addressLine1 || client.addressLine2 ? (
                <Text style={styles.clientValue}>
                  {[client.addressLine1, client.addressLine2].filter(Boolean).join("\n")}
                </Text>
              ) : null}
              {client.city || client.county || client.postcode ? (
                <Text style={styles.clientValue}>
                  {[client.city, client.county, client.postcode].filter(Boolean).join(", ")}
                </Text>
              ) : null}
              {client.phone ? <Text style={styles.clientValue}>T: {client.phone}</Text> : null}
              {client.email ? <Text style={styles.clientValue}>{client.email}</Text> : null}
            </View>
          ) : null}
        </View>

        {/* Document title band */}
        <View style={styles.titleBand}>
          <Text style={styles.docTitle}>Invoice</Text>
          <Text style={styles.docMeta}>
            {`${invoice.invoiceNumber} · Issue date (tax point): ${formatDate(invoice.issuedAt)}`}
            {` · Payment due: ${formatDate(invoice.dueAt)}`}
            {` · Revision ${invoice.revision}`}
          </Text>
        </View>

        <View style={styles.section}>
          <Text style={styles.titleValue}>{invoice.title || "Invoice"}</Text>
          {invoice.description ? <Text style={styles.descValue}>{invoice.description}</Text> : null}
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Details</Text>
          <View style={styles.table}>
            <View style={styles.tableHead}>
              <Text style={[styles.tableHeadCell, styles.colDesc]}>Description</Text>
              <Text style={[styles.tableHeadCell, styles.colQty]}>Qty</Text>
              <Text style={[styles.tableHeadCell, styles.colUnit]}>Unit</Text>
              <Text style={[styles.tableHeadCell, styles.colPrice]}>Unit price (excl. VAT)</Text>
              {invoice.isVatRegistered && !invoice.isCisReverseCharge ? (
                <Text style={[styles.tableHeadCell, styles.colVat]}>VAT</Text>
              ) : null}
              <Text style={[styles.tableHeadCell, styles.colAmount]}>Amount</Text>
            </View>
            {invoice.lineItems.map((li) => (
              <View key={li.id} style={styles.tableRow}>
                <Text style={[styles.cell, styles.colDesc]}>{li.description || "—"}</Text>
                <Text style={[styles.cell, styles.colQty]}>{li.labourHours && li.labourHours > 0 ? li.labourHours : li.quantity}</Text>
                <Text style={[styles.cellDim, styles.colUnit]}>
                  {li.labourHours && li.labourHours > 0 ? (li.unit || "hr") : li.unit}
                </Text>
                <Text style={[styles.cell, styles.colPrice]}>
                  {li.labourHours && li.labourHours > 0 && li.labourRatePencePerHour
                    ? `${formatPenceAsGBP(li.labourRatePencePerHour)}/hr`
                    : formatPenceAsGBP(li.unitCostPence ?? 0)}
                </Text>
                {invoice.isVatRegistered && !invoice.isCisReverseCharge ? (
                  <Text style={[styles.cellDim, styles.colVat]}>{formatBpAsPercent(li.vatRateBp)}</Text>
                ) : null}
                <Text style={[styles.cell, styles.colAmount]}>{formatPenceAsGBP(li.subtotalPence)}</Text>
              </View>
            ))}
          </View>

          <View style={styles.totals}>
            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>Net total</Text>
              <Text style={styles.totalValue}>{formatPenceAsGBP(invoice.netSubtotalPence)}</Text>
            </View>
            {invoice.isCisReverseCharge ? (
              <View style={styles.totalRow}>
                <Text style={styles.totalLabel}>VAT ({vat}) — reverse charge</Text>
                <Text style={styles.totalValue}>£0.00</Text>
              </View>
            ) : invoice.isVatRegistered ? (
              <View style={styles.totalRow}>
                <Text style={styles.totalLabel}>VAT ({vat})</Text>
                <Text style={styles.totalValue}>{formatPenceAsGBP(invoice.vatAmountPence)}</Text>
              </View>
            ) : null}
            <View style={styles.grandRow}>
              <Text style={styles.grandLabel}>Total {invoice.isVatRegistered ? "(incl. VAT)" : "due"}</Text>
              <Text style={styles.grandValue}>{formatPenceAsGBP(invoice.grandTotalPence)}</Text>
            </View>
            {invoice.payments.length > 0 ? (
              <View style={styles.totalRow}>
                <Text style={styles.totalLabel}>Paid</Text>
                <Text style={styles.totalValue}>{formatPenceAsGBP(invoice.paidPence)}</Text>
              </View>
            ) : null}
            {invoice.outstandingPence > 0 && invoice.payments.length > 0 ? (
              <View style={styles.totalRow}>
                <Text style={styles.totalLabel}>Balance due</Text>
                <Text style={styles.totalValue}>{formatPenceAsGBP(invoice.outstandingPence)}</Text>
              </View>
            ) : null}
          </View>
        </View>

        {invoice.isCisReverseCharge ? (
          <View style={styles.section}>
            <Text style={styles.clauseTitle}>CIS reverse charge</Text>
            <Text style={styles.clause}>
              Reverse charge: VAT Act 1994 Section 55A applies. No VAT is charged on this invoice — the customer must
              account for the VAT at the relevant rate on their VAT return.
            </Text>
          </View>
        ) : null}

        {bankAccountName || bankSortCode || bankAccountNumber ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Bank details</Text>
            <Text style={styles.note}>
              {[bankAccountName, bankSortCode ? `Sort code: ${bankSortCode}` : null, bankAccountNumber ? `Account: ${bankAccountNumber}` : null, bankName].filter(Boolean).join("\n")}
            </Text>
          </View>
        ) : null}

        {invoice.payments.length > 0 ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Payments received</Text>
            <View style={styles.paymentsTable}>
              <View style={styles.paymentsHead}>
                <Text style={[styles.paymentsHeadCell, styles.payColDate]}>Date</Text>
                <Text style={[styles.paymentsHeadCell, styles.payColAmount]}>Amount</Text>
                <Text style={[styles.paymentsHeadCell, styles.payColMethod]}>Method</Text>
                <Text style={[styles.paymentsHeadCell, styles.payColRef]}>Payment ref</Text>
              </View>
              {invoice.payments.map((p) => (
                <View key={p.id} style={styles.paymentsRow}>
                  <Text style={[styles.paymentsCell, styles.payColDate]}>{formatDate(p.receivedAt)}</Text>
                  <Text style={[styles.paymentsCell, styles.payColAmount]}>{formatPenceAsGBP(p.amountPence)}</Text>
                  <Text style={[styles.paymentsCellDim, styles.payColMethod]}>
                    {p.method?.replaceAll("_", " ").toLowerCase() || "—"}
                    {p.chequeNumber ? ` #${p.chequeNumber}` : ""}
                  </Text>
                  <Text style={[styles.paymentsCellDim, styles.payColRef]}>{p.paymentRef || "—"}</Text>
                </View>
              ))}
            </View>
          </View>
        ) : null}

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Payment terms</Text>
          <Text style={styles.clause}>{invoice.paymentTerms}</Text>
          {isBusiness ? (
            <Text style={styles.clauseTitle}>Late payment</Text>
          ) : null}
          {isBusiness ? (
            <Text style={styles.clause}>
              Late Payment of Commercial Debts (Interest) Act 1998 applies: statutory interest at the Bank of England base
              rate plus 8% per annum on the outstanding amount, plus fixed compensation of £40 / £70 / £100 depending on
              the debt value, and reasonable recovery costs.
            </Text>
          ) : null}
        </View>

        {termsAndConditions ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Terms &amp; conditions</Text>
            <Text style={styles.clause}>{markdownToPdfText(termsAndConditions)}</Text>
          </View>
        ) : null}

        <View style={styles.footer} fixed>
          <Text style={styles.footerText}>{business.name}</Text>
          <Text style={styles.footerText}>{invoice.invoiceNumber} · rev {invoice.revision}</Text>
          <Text style={styles.footerText}>Page </Text>
        </View>
      </Page>
    </Document>
  );
}
