import { Document, Page, Text, View, Image } from "@react-pdf/renderer";
import type { InvoiceDto } from "@/server/invoices";
import type { PdfBusinessInfo, PdfClientInfo } from "@/components/pdf/QuotationPdf";
import { formatPenceAsGBP, formatBpAsPercent } from "@/lib/money";
import { formatDate } from "@/lib/format";
import { markdownToPdfText } from "@/lib/pdf-markdown";
import { createInvoiceStyles } from "./createInvoiceStyles";
import "./fonts"; // Register Barlow font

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

export function InvoicePdf({ invoice, business, client, bankAccountName, bankSortCode, bankAccountNumber, bankName, termsAndConditions }: InvoicePdfProps) {
  const vat = formatBpAsPercent(invoice.vatRateBp);
  const isBusiness = invoice.clientIsBusiness;
  const s = createInvoiceStyles({ brandColor: business.brandColor || "#1e293b" });

  return (
    <Document title={`${invoice.invoiceNumber} — ${invoice.title}`} author={business.name} subject={invoice.title}>
      <Page size="A4" style={s.page}>
        <View style={s.accentBar} />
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
              <Text style={s.clientLabel}>Bill to</Text>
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

        <View style={s.titleBand}>
          <Text style={s.docTitle}>Invoice</Text>
          <Text style={s.docMeta}>
            {`${invoice.invoiceNumber} · Issue date (tax point): ${formatDate(invoice.issuedAt)}`}
            {` · Payment due: ${formatDate(invoice.dueAt)}`}
            {` · Revision ${invoice.revision}`}
          </Text>
        </View>

        <View style={s.section}>
          <Text style={s.titleValue}>{invoice.title || "Invoice"}</Text>
          {invoice.description ? <Text style={s.descValue}>{invoice.description}</Text> : null}
        </View>

        <View style={s.section}>
          <Text style={s.sectionTitle}>Details</Text>
          <View style={s.table}>
            <View style={s.tableHead}>
              <Text style={[s.tableHeadCell, s.colDesc]}>Description</Text>
              <Text style={[s.tableHeadCell, s.colQty]}>Qty</Text>
              <Text style={[s.tableHeadCell, s.colUnit]}>Unit</Text>
              <Text style={[s.tableHeadCell, s.colPrice]}>Unit price (excl. VAT)</Text>
              {invoice.isVatRegistered && !invoice.isCisReverseCharge ? (
                <Text style={[s.tableHeadCell, s.colVat]}>VAT</Text>
              ) : null}
              <Text style={[s.tableHeadCell, s.colAmount]}>Amount</Text>
            </View>
            {invoice.lineItems.map((li) => (
              <View key={li.id} style={s.tableRow}>
                <Text style={[s.cell, s.colDesc]}>{li.description || "\u2014"}</Text>
                <Text style={[s.cell, s.colQty]}>{li.labourHours && li.labourHours > 0 ? li.labourHours : li.quantity}</Text>
                <Text style={[s.cellDim, s.colUnit]}>
                  {li.labourHours && li.labourHours > 0 ? (li.unit || "hr") : li.unit}
                </Text>
                <Text style={[s.cell, s.colPrice]}>
                  {li.labourHours && li.labourHours > 0 && li.labourRatePencePerHour
                    ? `${formatPenceAsGBP(li.labourRatePencePerHour)}/hr`
                    : formatPenceAsGBP(li.unitCostPence ?? 0)}
                </Text>
                {invoice.isVatRegistered && !invoice.isCisReverseCharge ? (
                  <Text style={[s.cellDim, s.colVat]}>{formatBpAsPercent(li.vatRateBp)}</Text>
                ) : null}
                <Text style={[s.cell, s.colAmount]}>{formatPenceAsGBP(li.subtotalPence)}</Text>
              </View>
            ))}
          </View>

          <View style={s.totals}>
            <View style={s.totalRow}>
              <Text style={s.totalLabel}>Net total</Text>
              <Text style={s.totalValue}>{formatPenceAsGBP(invoice.netSubtotalPence)}</Text>
            </View>
            {invoice.isCisReverseCharge ? (
              <View style={s.totalRow}>
                <Text style={s.totalLabel}>VAT ({vat}) — reverse charge</Text>
                <Text style={s.totalValue}>£0.00</Text>
              </View>
            ) : invoice.isVatRegistered || invoice.vatAmountPence !== 0 ? (
              <View style={s.totalRow}>
                <Text style={s.totalLabel}>VAT ({vat})</Text>
                <Text style={s.totalValue}>{formatPenceAsGBP(invoice.vatAmountPence)}</Text>
              </View>
            ) : null}
            <View style={s.grandRow}>
              <Text style={s.grandLabel}>
                Total {invoice.isVatRegistered || invoice.vatAmountPence !== 0 ? "(incl. VAT)" : "due"}
              </Text>
              <Text style={s.grandValue}>{formatPenceAsGBP(invoice.grandTotalPence)}</Text>
            </View>
            {invoice.payments.length > 0 ? (
              <View style={s.totalRow}>
                <Text style={s.totalLabel}>Paid</Text>
                <Text style={s.totalValue}>{formatPenceAsGBP(invoice.paidPence)}</Text>
              </View>
            ) : null}
            {invoice.outstandingPence > 0 && invoice.payments.length > 0 ? (
              <View style={s.totalRow}>
                <Text style={s.totalLabel}>Balance due</Text>
                <Text style={s.totalValue}>{formatPenceAsGBP(invoice.outstandingPence)}</Text>
              </View>
            ) : null}
          </View>
        </View>

        {invoice.isCisReverseCharge ? (
          <View style={s.section}>
            <Text style={s.clauseTitle}>CIS reverse charge</Text>
            <Text style={s.clause}>
              Reverse charge: VAT Act 1994 Section 55A applies. No VAT is charged on this invoice — the customer must
              account for the VAT at the relevant rate on their VAT return.
            </Text>
          </View>
        ) : null}

        {bankAccountName || bankSortCode || bankAccountNumber ? (
          <View style={s.bankBox}>
            <Text style={s.sectionTitle}>Bank details</Text>
            <Text style={s.note}>
              {[bankAccountName, bankSortCode ? `Sort code: ${bankSortCode}` : null, bankAccountNumber ? `Account: ${bankAccountNumber}` : null, bankName].filter(Boolean).join("\n")}
            </Text>
          </View>
        ) : null}

        {invoice.payments.length > 0 ? (
          <View style={s.section}>
            <Text style={s.sectionTitle}>Payments received</Text>
            <View style={s.paymentsTable}>
              <View style={s.paymentsHead}>
                <Text style={[s.paymentsHeadCell, s.payColDate]}>Date</Text>
                <Text style={[s.paymentsHeadCell, s.payColAmount]}>Amount</Text>
                <Text style={[s.paymentsHeadCell, s.payColMethod]}>Method</Text>
                <Text style={[s.paymentsHeadCell, s.payColRef]}>Payment ref</Text>
              </View>
              {invoice.payments.map((p) => (
                <View key={p.id} style={s.paymentsRow}>
                  <Text style={[s.paymentsCell, s.payColDate]}>{formatDate(p.receivedAt)}</Text>
                  <Text style={[s.paymentsCell, s.payColAmount]}>{formatPenceAsGBP(p.amountPence)}</Text>
                  <Text style={[s.paymentsCellDim, s.payColMethod]}>
                    {p.method?.replaceAll("_", " ").toLowerCase() || "\u2014"}
                    {p.chequeNumber ? ` #${p.chequeNumber}` : ""}
                  </Text>
                  <Text style={[s.paymentsCellDim, s.payColRef]}>{p.paymentRef || "\u2014"}</Text>
                </View>
              ))}
            </View>
          </View>
        ) : null}

        <View style={s.section}>
          <Text style={s.sectionTitle}>Payment terms</Text>
          <Text style={s.clause}>{invoice.paymentTerms}</Text>
          {isBusiness ? (
            <Text style={s.clauseTitle}>Late payment</Text>
          ) : null}
          {isBusiness ? (
            <Text style={s.clause}>
              Late Payment of Commercial Debts (Interest) Act 1998 applies: statutory interest at the Bank of England base
              rate plus 8% per annum on the outstanding amount, plus fixed compensation of £40 / £70 / £100 depending on
              the debt value, and reasonable recovery costs.
            </Text>
          ) : null}
        </View>

        {termsAndConditions ? (
          <View style={s.section}>
            <Text style={s.sectionTitle}>Terms &amp; conditions</Text>
            <Text style={s.clause}>{markdownToPdfText(termsAndConditions)}</Text>
          </View>
        ) : null}

        <View style={s.footer} fixed>
          <Text style={s.footerText}>{business.name}</Text>
          <Text style={s.footerText}>{invoice.invoiceNumber} · rev {invoice.revision}</Text>
          <Text style={s.footerText}>Page </Text>
        </View>
      </Page>
    </Document>
  );
}
