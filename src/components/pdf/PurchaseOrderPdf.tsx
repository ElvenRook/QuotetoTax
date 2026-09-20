import { Document, Page, Text, View, Image } from "@react-pdf/renderer";
import type { PdfBusinessInfo } from "@/components/pdf/QuotationPdf";
import { formatPenceAsGBP } from "@/lib/money";
import { formatDate } from "@/lib/format";
import { createInvoiceStyles } from "./createInvoiceStyles";
import { defaultColors } from "./design-tokens";
import "./fonts";

export interface PoLineItem {
  description: string;
  quantity: number;
  unit: string;
  unitCostPence: number;
  totalPence: number;
}

export interface PurchaseOrderPdfProps {
  poNumber: string;
  status: string;
  expectedDelivery: Date | null;
  business: PdfBusinessInfo;
  supplierName: string;
  supplierContactName: string | null;
  supplierEmail: string | null;
  supplierAddressLine1: string | null;
  supplierAddressLine2: string | null;
  supplierCity: string | null;
  supplierCounty: string | null;
  supplierPostcode: string | null;
  supplierPhone: string | null;
  supplierVatNumber: string | null;
  lineItems: PoLineItem[];
  totalMaterialPence: number;
  totalLabourPence: number;
  totalVatPence: number;
  grandTotalPence: number;
  notes: string | null;
}

const STATUS_COLORS: Record<string, string> = {
  DRAFT: "#94a3b8",
  APPROVED: "#2563eb",
  SENT: "#d97706",
  RECEIVED: "#16a34a",
  BILLED: "#7c3aed",
  CANCELLED: "#dc2626",
};

const extra = {
  cellCredit: { fontSize: 9, color: defaultColors.text },
  supplierBlock: { alignItems: "flex-end" as const, maxWidth: 280 },
  supplierLabel: { fontSize: 8, color: defaultColors.textLight, textTransform: "uppercase" as const, letterSpacing: 1, marginBottom: 3 },
  supplierName: { fontSize: 11, fontWeight: "bold" as const, color: defaultColors.textDark, textAlign: "right" as const },
  supplierValue: { fontSize: 9, color: defaultColors.textMuted, lineHeight: 1.4, textAlign: "right" as const, marginTop: 1 },
  statusBadge: { alignSelf: "center" as const, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 3, marginTop: 6 },
  metaGrid: { flexDirection: "row" as const, flexWrap: "wrap" as const, marginTop: 8, gap: 12 },
  metaItem: { minWidth: 120 },
  metaLabel: { fontSize: 8, color: defaultColors.textMuted, textTransform: "uppercase" as const, letterSpacing: 0.5, marginBottom: 2 },
  metaValue: { fontSize: 10, color: defaultColors.text, fontWeight: "bold" as const },
  deliveryBox: { backgroundColor: defaultColors.background, borderWidth: 1, borderColor: defaultColors.border, borderRadius: 4, padding: 8, marginTop: 8 },
  deliveryLabel: { fontSize: 8, color: defaultColors.textMuted, textTransform: "uppercase" as const, letterSpacing: 0.5, marginBottom: 2 },
  deliveryValue: { fontSize: 9, color: defaultColors.text, lineHeight: 1.5 },
};

export function PurchaseOrderPdf({
  poNumber,
  status,
  expectedDelivery,
  business,
  supplierName,
  supplierContactName,
  supplierEmail,
  supplierAddressLine1,
  supplierAddressLine2,
  supplierCity,
  supplierCounty,
  supplierPostcode,
  supplierPhone,
  supplierVatNumber,
  lineItems,
  totalMaterialPence,
  totalLabourPence,
  totalVatPence,
  grandTotalPence,
  notes,
}: PurchaseOrderPdfProps) {
  const s = createInvoiceStyles({ brandColor: business.brandColor || "#1e293b" });
  const statusColor = STATUS_COLORS[status] ?? "#64748b";
  const addressParts = [business.addressLine1, business.addressLine2, business.city, business.county, business.postcode].filter(Boolean);

  return (
    <Document>
      <Page size="A4" style={s.page}>
        <View style={s.accentBar} />
        {/* Header */}
        <View style={s.header}>
          <View>
            {business.logoDataUri ? (
              <View style={s.logoWrap}>
                {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf Image has no alt prop */}
                <Image src={business.logoDataUri} style={s.logo} />
              </View>
            ) : null}
            <Text style={s.bizName}>{business.name}</Text>
            {business.contactName ? (
              <Text style={s.bizContact}>{business.contactName}</Text>
            ) : null}
            {addressParts.map((line, i) => (
              <Text key={i} style={s.bizContact}>{line}</Text>
            ))}
            {business.phone ? <Text style={s.bizContact}>{business.phone}</Text> : null}
            {business.email ? <Text style={s.bizContact}>{business.email}</Text> : null}
            {business.registrationNo ? (
              <Text style={s.bizContact}>Reg: {business.registrationNo}</Text>
            ) : null}
          </View>
          <View style={extra.supplierBlock}>
            <Text style={extra.supplierLabel}>Supplier</Text>
            <Text style={extra.supplierName}>{supplierName}</Text>
            {supplierContactName ? (
              <Text style={extra.supplierValue}>{supplierContactName}</Text>
            ) : null}
            {[supplierAddressLine1, supplierAddressLine2, supplierCity, supplierCounty, supplierPostcode]
              .filter(Boolean)
              .map((line, i) => (
                <Text key={i} style={extra.supplierValue}>{line}</Text>
              ))}
            {supplierPhone ? <Text style={extra.supplierValue}>{supplierPhone}</Text> : null}
            {supplierEmail ? <Text style={extra.supplierValue}>{supplierEmail}</Text> : null}
            {supplierVatNumber ? (
              <Text style={extra.supplierValue}>VAT: {supplierVatNumber}</Text>
            ) : null}
          </View>
        </View>

        {/* Title */}
        <View style={s.titleBand}>
          <Text style={s.docTitle}>PURCHASE ORDER</Text>
          <Text style={s.docMeta}>{poNumber}</Text>
          <View style={[extra.statusBadge, { backgroundColor: statusColor }]}>
            <Text style={{ color: "#ffffff", fontSize: 8, fontWeight: "bold" }}>{status}</Text>
          </View>
        </View>

        {/* Meta */}
        <View style={extra.metaGrid}>
          <View style={extra.metaItem}>
            <Text style={extra.metaLabel}>PO Number</Text>
            <Text style={extra.metaValue}>{poNumber}</Text>
          </View>
          {expectedDelivery ? (
            <View style={extra.metaItem}>
              <Text style={extra.metaLabel}>Expected Delivery</Text>
              <Text style={extra.metaValue}>{formatDate(expectedDelivery)}</Text>
            </View>
          ) : null}
          {supplierVatNumber ? (
            <View style={extra.metaItem}>
              <Text style={extra.metaLabel}>Supplier VAT</Text>
              <Text style={extra.metaValue}>{supplierVatNumber}</Text>
            </View>
          ) : null}
        </View>

        {/* Line Items */}
        <View style={s.section}>
          <Text style={s.sectionTitle}>Line Items</Text>
          <View style={s.table}>
            <View style={s.tableHead}>
              <Text style={[s.tableHeadCell, s.colDesc]}>Description</Text>
              <Text style={[s.tableHeadCell, s.colQty]}>Qty</Text>
              <Text style={[s.tableHeadCell, s.colUnit]}>Unit</Text>
              <Text style={[s.tableHeadCell, s.colPrice]}>Unit Price</Text>
              <Text style={[s.tableHeadCell, s.colAmount]}>Amount</Text>
            </View>
            {lineItems.map((item, i) => (
              <View key={i} style={s.tableRow}>
                <Text style={[s.cell, s.colDesc]}>{item.description}</Text>
                <Text style={[s.cell, s.colQty]}>{item.quantity}</Text>
                <Text style={[s.cell, s.colUnit]}>{item.unit}</Text>
                <Text style={[s.cell, s.colPrice]}>{formatPenceAsGBP(item.unitCostPence)}</Text>
                <Text style={[s.cell, s.colAmount]}>{formatPenceAsGBP(item.totalPence)}</Text>
              </View>
            ))}
          </View>
        </View>

        {/* Totals */}
        <View style={s.totals}>
          <View style={s.totalRow}>
            <Text style={s.totalLabel}>Materials</Text>
            <Text style={s.totalValue}>{formatPenceAsGBP(totalMaterialPence)}</Text>
          </View>
          {totalLabourPence > 0 ? (
            <View style={s.totalRow}>
              <Text style={s.totalLabel}>Labour</Text>
              <Text style={s.totalValue}>{formatPenceAsGBP(totalLabourPence)}</Text>
            </View>
          ) : null}
          {totalVatPence > 0 ? (
            <View style={s.totalRow}>
              <Text style={s.totalLabel}>VAT</Text>
              <Text style={s.totalValue}>{formatPenceAsGBP(totalVatPence)}</Text>
            </View>
          ) : null}
          <View style={s.grandRow}>
            <Text style={s.grandLabel}>Total</Text>
            <Text style={s.grandValue}>{formatPenceAsGBP(grandTotalPence)}</Text>
          </View>
        </View>

        {/* Notes */}
        {notes ? (
          <View style={s.section}>
            <Text style={s.sectionTitle}>Notes</Text>
            <Text style={s.note}>{notes}</Text>
          </View>
        ) : null}

        {/* Footer */}
        <View style={s.footer}>
          <Text style={s.footerText}>{business.name}</Text>
          <Text style={s.footerText}>{poNumber}</Text>
          <Text style={s.footerText}>Generated {formatDate(new Date())}</Text>
        </View>
      </Page>
    </Document>
  );
}
