import { Document, Page, Text, View, Image } from "@react-pdf/renderer";
import type { InvoiceDto } from "@/server/invoices";
import type { PdfBusinessInfo, PdfClientInfo } from "@/components/pdf/QuotationPdf";
import { formatPenceAsGBP, formatBpAsPercent } from "@/lib/money";
import { formatDate } from "@/lib/format";
import { createInvoiceStyles } from "./createInvoiceStyles";
import { defaultColors } from "./design-tokens";
import "./fonts";

export interface CreditNotePdfProps {
  creditNote: InvoiceDto;
  business: PdfBusinessInfo;
  client?: PdfClientInfo | null;
  originalInvoiceNumber?: string | null;
  originalIssuedAt?: string | null;
}

const extra = {
  cellCredit: { fontSize: 9, color: "#059669" },
  reasonBox: { backgroundColor: "#f0fdf4", borderWidth: 1, borderColor: "#bbf7d0", borderRadius: 4, padding: 8, marginTop: 8 },
  reasonLabel: { fontSize: 8, color: "#166534", textTransform: "uppercase" as const, letterSpacing: 0.5, marginBottom: 2 },
  reasonText: { fontSize: 9, color: "#166534", lineHeight: 1.5 },
  referenceBox: { backgroundColor: "#f8fafc", borderWidth: 1, borderColor: defaultColors.border, borderRadius: 4, padding: 8, marginTop: 8 },
  referenceLabel: { fontSize: 8, color: defaultColors.textMuted, textTransform: "uppercase" as const, letterSpacing: 0.5, marginBottom: 2 },
  referenceValue: { fontSize: 9, color: defaultColors.text, lineHeight: 1.5 },
};

export function CreditNotePdf({ creditNote, business, client, originalInvoiceNumber, originalIssuedAt }: CreditNotePdfProps) {
  const s = createInvoiceStyles({ brandColor: business.brandColor || "#1e293b" });
  const vat = formatBpAsPercent(creditNote.vatRateBp);

  return (
    <Document title={`${creditNote.invoiceNumber} — ${creditNote.title}`} author={business.name} subject={creditNote.title}>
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
              {[business.contactName, business.addressLine1, business.addressLine2, business.city, business.county, business.postcode]
                .filter(Boolean)
                .join("\n")}
            </Text>
            {business.phone ? <Text style={s.bizContact}>T: {business.phone}</Text> : null}
            {business.email ? <Text style={s.bizContact}>{business.email}</Text> : null}
            {business.website ? <Text style={s.bizContact}>{business.website}</Text> : null}
            {business.registrationNo ? <Text style={s.bizContact}>Company: {business.registrationNo}</Text> : null}
            {business.vatNumber ? <Text style={s.bizContact}>VAT Reg No: {business.vatNumber}</Text> : null}
          </View>
          {client ? (
            <View style={s.clientBlock}>
              <Text style={s.clientLabel}>Credit to</Text>
              <Text style={s.clientName}>{client.companyName || client.name}</Text>
              {client.companyName ? <Text style={s.clientValue}>{client.name}</Text> : null}
              {client.addressLine1 || client.addressLine2 ? (
                <Text style={s.clientValue}>
                  {[client.addressLine1, client.addressLine2].filter(Boolean).join("\n")}
                </Text>
              ) : null}
              {client.city || client.county || client.postcode ? (
                <Text style={s.clientValue}>
                  {[client.city, client.county, client.postcode].filter(Boolean).join(", ")}
                </Text>
              ) : null}
              {client.phone ? <Text style={s.clientValue}>T: {client.phone}</Text> : null}
              {client.email ? <Text style={s.clientValue}>{client.email}</Text> : null}
            </View>
          ) : null}
        </View>

        {/* Document title band */}
        <View style={s.titleBand}>
          <Text style={s.docTitle}>CREDIT NOTE</Text>
          <Text style={s.docMeta}>
            {`${creditNote.invoiceNumber} · Issue date: ${formatDate(creditNote.issuedAt)}`}
          </Text>
        </View>

        {/* Reference to original invoice */}
        {originalInvoiceNumber ? (
          <View style={extra.referenceBox}>
            <Text style={extra.referenceLabel}>Original invoice reference</Text>
            <Text style={extra.referenceValue}>
              Invoice {originalInvoiceNumber}
              {originalIssuedAt ? ` (issued ${formatDate(originalIssuedAt)})` : ""}
            </Text>
          </View>
        ) : null}

        {/* Reason */}
        {creditNote.creditNoteReason ? (
          <View style={extra.reasonBox}>
            <Text style={extra.reasonLabel}>Reason for credit note</Text>
            <Text style={extra.reasonText}>{creditNote.creditNoteReason}</Text>
          </View>
        ) : null}

        <View style={s.section}>
          <Text style={s.titleValue}>{creditNote.title || "Credit Note"}</Text>
          {creditNote.description ? <Text style={s.descValue}>{creditNote.description}</Text> : null}
        </View>

        <View style={s.section}>
          <Text style={s.sectionTitle}>Credit details</Text>
          <View style={s.table}>
            <View style={s.tableHead}>
              <Text style={[s.tableHeadCell, s.colDesc]}>Description</Text>
              <Text style={[s.tableHeadCell, s.colQty]}>Qty</Text>
              <Text style={[s.tableHeadCell, s.colUnit]}>Unit</Text>
              <Text style={[s.tableHeadCell, s.colPrice]}>Unit price (excl. VAT)</Text>
              {creditNote.isVatRegistered && !creditNote.isCisReverseCharge ? (
                <Text style={[s.tableHeadCell, s.colVat]}>VAT</Text>
              ) : null}
              <Text style={[s.tableHeadCell, s.colAmount]}>Amount</Text>
            </View>
            {creditNote.lineItems.map((li) => (
              <View key={li.id} style={s.tableRow}>
                <Text style={[s.cell, s.colDesc]}>{li.description || "\u2014"}</Text>
                <Text style={[s.cell, s.colQty]}>{li.labourHours && li.labourHours > 0 ? li.labourHours : li.quantity}</Text>
                <Text style={[s.cellDim, s.colUnit]}>
                  {li.labourHours && li.labourHours > 0 ? (li.unit || "hr") : li.unit}
                </Text>
                <Text style={[extra.cellCredit, s.colPrice]}>
                  {li.labourHours && li.labourHours > 0 && li.labourRatePencePerHour
                    ? `${formatPenceAsGBP(li.labourRatePencePerHour)}/hr`
                    : formatPenceAsGBP(li.unitCostPence ?? 0)}
                </Text>
                {creditNote.isVatRegistered && !creditNote.isCisReverseCharge ? (
                  <Text style={[s.cellDim, s.colVat]}>{formatBpAsPercent(li.vatRateBp)}</Text>
                ) : null}
                <Text style={[extra.cellCredit, s.colAmount]}>{formatPenceAsGBP(li.subtotalPence)}</Text>
              </View>
            ))}
          </View>

          <View style={s.totals}>
            <View style={s.totalRow}>
              <Text style={s.totalLabel}>Net credit</Text>
              <Text style={s.totalValue}>{formatPenceAsGBP(creditNote.netSubtotalPence)}</Text>
            </View>
            {creditNote.isCisReverseCharge ? (
              <View style={s.totalRow}>
                <Text style={s.totalLabel}>VAT ({vat}) — reverse charge</Text>
                <Text style={s.totalValue}>£0.00</Text>
              </View>
            ) : creditNote.isVatRegistered || creditNote.vatAmountPence !== 0 ? (
              <View style={s.totalRow}>
                <Text style={s.totalLabel}>VAT ({vat})</Text>
                <Text style={s.totalValue}>{formatPenceAsGBP(creditNote.vatAmountPence)}</Text>
              </View>
            ) : null}
            <View style={s.grandRow}>
              <Text style={s.grandLabel}>
                Total credit {creditNote.isVatRegistered || creditNote.vatAmountPence !== 0 ? "(incl. VAT)" : ""}
              </Text>
              <Text style={s.grandValue}>{formatPenceAsGBP(creditNote.grandTotalPence)}</Text>
            </View>
          </View>
        </View>

        {creditNote.isCisReverseCharge ? (
          <View style={s.section}>
            <Text style={s.clauseTitle}>CIS reverse charge</Text>
            <Text style={s.clause}>
              Reverse charge: VAT Act 1994 Section 55A applies. No VAT is charged on this credit note — the customer must
              account for the VAT at the relevant rate on their VAT return.
            </Text>
          </View>
        ) : null}

        <View style={s.section}>
          <Text style={s.clause}>
            This credit note has been issued in accordance with the Value Added Tax Act 1994 and applies to the above-referenced invoice.
          </Text>
        </View>

        <View style={s.footer} fixed>
          <Text style={s.footerText}>{business.name}</Text>
          <Text style={s.footerText}>{creditNote.invoiceNumber} · rev {creditNote.revision}</Text>
          <Text style={s.footerText}>Page </Text>
        </View>
      </Page>
    </Document>
  );
}
