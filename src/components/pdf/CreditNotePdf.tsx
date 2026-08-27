import { Document, Page, Text, View, Image, StyleSheet } from "@react-pdf/renderer";
import type { InvoiceDto } from "@/server/invoices";
import type { PdfBusinessInfo, PdfClientInfo } from "@/components/pdf/QuotationPdf";
import { formatPenceAsGBP, formatBpAsPercent } from "@/lib/money";
import { formatDate } from "@/lib/format";

export interface CreditNotePdfProps {
  creditNote: InvoiceDto;
  business: PdfBusinessInfo;
  client?: PdfClientInfo | null;
  originalInvoiceNumber?: string | null;
  originalIssuedAt?: string | null;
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
  docTitle: { fontSize: 22, fontWeight: "bold", color: "#059669" },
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
  cellCredit: { fontSize: 9, color: "#059669" },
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
  grandLabel: { fontSize: 11, fontWeight: "bold", color: "#059669" },
  grandValue: { fontSize: 11, fontWeight: "bold", color: "#059669" },
  note: { fontSize: 8.5, color: "#475569", lineHeight: 1.5, marginTop: 4 },
  clause: { fontSize: 8.5, color: "#1e293b", lineHeight: 1.5, marginTop: 6 },
  clauseTitle: { fontSize: 9.5, fontWeight: "bold", color: "#334155", marginTop: 8 },
  reasonBox: { backgroundColor: "#f0fdf4", borderWidth: 1, borderColor: "#bbf7d0", borderRadius: 4, padding: 8, marginTop: 8 },
  reasonLabel: { fontSize: 8, color: "#166534", textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 2 },
  reasonText: { fontSize: 9, color: "#166534", lineHeight: 1.5 },
  referenceBox: { backgroundColor: "#f8fafc", borderWidth: 1, borderColor: "#e2e8f0", borderRadius: 4, padding: 8, marginTop: 8 },
  referenceLabel: { fontSize: 8, color: "#64748b", textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 2 },
  referenceValue: { fontSize: 9, color: "#1e293b", lineHeight: 1.5 },
  footer: { position: "absolute", bottom: 24, left: 36, right: 36, flexDirection: "row", justifyContent: "space-between", borderTopWidth: 0.5, borderTopColor: "#e2e8f0", paddingTop: 6 },
  footerText: { fontSize: 7.5, color: "#94a3b8" },
});

export function CreditNotePdf({ creditNote, business, client, originalInvoiceNumber, originalIssuedAt }: CreditNotePdfProps) {
  const vat = formatBpAsPercent(creditNote.vatRateBp);

  return (
    <Document title={`${creditNote.invoiceNumber} — ${creditNote.title}`} author={business.name} subject={creditNote.title}>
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
              <Text style={styles.clientLabel}>Credit to</Text>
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
          <Text style={styles.docTitle}>CREDIT NOTE</Text>
          <Text style={styles.docMeta}>
            {`${creditNote.invoiceNumber} · Issue date: ${formatDate(creditNote.issuedAt)}`}
          </Text>
        </View>

        {/* Reference to original invoice */}
        {originalInvoiceNumber ? (
          <View style={styles.referenceBox}>
            <Text style={styles.referenceLabel}>Original invoice reference</Text>
            <Text style={styles.referenceValue}>
              Invoice {originalInvoiceNumber}
              {originalIssuedAt ? ` (issued ${formatDate(originalIssuedAt)})` : ""}
            </Text>
          </View>
        ) : null}

        {/* Reason */}
        {creditNote.creditNoteReason ? (
          <View style={styles.reasonBox}>
            <Text style={styles.reasonLabel}>Reason for credit note</Text>
            <Text style={styles.reasonText}>{creditNote.creditNoteReason}</Text>
          </View>
        ) : null}

        <View style={styles.section}>
          <Text style={styles.titleValue}>{creditNote.title || "Credit Note"}</Text>
          {creditNote.description ? <Text style={styles.descValue}>{creditNote.description}</Text> : null}
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Credit details</Text>
          <View style={styles.table}>
            <View style={styles.tableHead}>
              <Text style={[styles.tableHeadCell, styles.colDesc]}>Description</Text>
              <Text style={[styles.tableHeadCell, styles.colQty]}>Qty</Text>
              <Text style={[styles.tableHeadCell, styles.colUnit]}>Unit</Text>
              <Text style={[styles.tableHeadCell, styles.colPrice]}>Unit price (excl. VAT)</Text>
              {creditNote.isVatRegistered && !creditNote.isCisReverseCharge ? (
                <Text style={[styles.tableHeadCell, styles.colVat]}>VAT</Text>
              ) : null}
              <Text style={[styles.tableHeadCell, styles.colAmount]}>Amount</Text>
            </View>
            {creditNote.lineItems.map((li) => (
              <View key={li.id} style={styles.tableRow}>
                <Text style={[styles.cell, styles.colDesc]}>{li.description || "\u2014"}</Text>
                <Text style={[styles.cell, styles.colQty]}>{li.labourHours && li.labourHours > 0 ? li.labourHours : li.quantity}</Text>
                <Text style={[styles.cellDim, styles.colUnit]}>
                  {li.labourHours && li.labourHours > 0 ? (li.unit || "hr") : li.unit}
                </Text>
                <Text style={[styles.cellCredit, styles.colPrice]}>
                  {li.labourHours && li.labourHours > 0 && li.labourRatePencePerHour
                    ? `${formatPenceAsGBP(li.labourRatePencePerHour)}/hr`
                    : formatPenceAsGBP(li.unitCostPence ?? 0)}
                </Text>
                {creditNote.isVatRegistered && !creditNote.isCisReverseCharge ? (
                  <Text style={[styles.cellDim, styles.colVat]}>{formatBpAsPercent(li.vatRateBp)}</Text>
                ) : null}
                <Text style={[styles.cellCredit, styles.colAmount]}>{formatPenceAsGBP(li.subtotalPence)}</Text>
              </View>
            ))}
          </View>

          <View style={styles.totals}>
            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>Net credit</Text>
              <Text style={styles.totalValue}>{formatPenceAsGBP(creditNote.netSubtotalPence)}</Text>
            </View>
            {creditNote.isCisReverseCharge ? (
              <View style={styles.totalRow}>
                <Text style={styles.totalLabel}>VAT ({vat}) — reverse charge</Text>
                <Text style={styles.totalValue}>£0.00</Text>
              </View>
            ) : creditNote.isVatRegistered ? (
              <View style={styles.totalRow}>
                <Text style={styles.totalLabel}>VAT ({vat})</Text>
                <Text style={styles.totalValue}>{formatPenceAsGBP(creditNote.vatAmountPence)}</Text>
              </View>
            ) : null}
            <View style={styles.grandRow}>
              <Text style={styles.grandLabel}>Total credit {creditNote.isVatRegistered ? "(incl. VAT)" : ""}</Text>
              <Text style={styles.grandValue}>{formatPenceAsGBP(creditNote.grandTotalPence)}</Text>
            </View>
          </View>
        </View>

        {creditNote.isCisReverseCharge ? (
          <View style={styles.section}>
            <Text style={styles.clauseTitle}>CIS reverse charge</Text>
            <Text style={styles.clause}>
              Reverse charge: VAT Act 1994 Section 55A applies. No VAT is charged on this credit note — the customer must
              account for the VAT at the relevant rate on their VAT return.
            </Text>
          </View>
        ) : null}

        <View style={styles.section}>
          <Text style={styles.clause}>
            This credit note has been issued in accordance with the Value Added Tax Act 1994 and applies to the above-referenced invoice.
          </Text>
        </View>

        <View style={styles.footer} fixed>
          <Text style={styles.footerText}>{business.name}</Text>
          <Text style={styles.footerText}>{creditNote.invoiceNumber} · rev {creditNote.revision}</Text>
          <Text style={styles.footerText}>Page </Text>
        </View>
      </Page>
    </Document>
  );
}
