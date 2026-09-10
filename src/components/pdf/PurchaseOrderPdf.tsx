import { Document, Page, Text, View, Image, StyleSheet } from "@react-pdf/renderer";
import type { PdfBusinessInfo } from "@/components/pdf/QuotationPdf";
import { formatPenceAsGBP } from "@/lib/money";
import { formatDate } from "@/lib/format";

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
  supplierBlock: { alignItems: "flex-end", maxWidth: 280 },
  supplierLabel: { fontSize: 8, color: "#94a3b8", textTransform: "uppercase", letterSpacing: 0.8, marginBottom: 3 },
  supplierName: { fontSize: 11, fontWeight: "bold", color: "#0f172a", textAlign: "right" },
  supplierValue: { fontSize: 9, color: "#475569", lineHeight: 1.4, textAlign: "right", marginTop: 1 },
  titleBand: { alignItems: "center", paddingTop: 4, marginBottom: 16 },
  docTitle: { fontSize: 22, fontWeight: "bold", color: "#7c3aed" },
  docMeta: { fontSize: 9, color: "#475569", marginTop: 4, textAlign: "center", lineHeight: 1.4 },
  statusBadge: {
    fontSize: 8,
    fontWeight: "bold",
    color: "#ffffff",
    backgroundColor: "#64748b",
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 4,
    marginTop: 4,
    overflow: "hidden",
  },
  section: { marginTop: 18 },
  sectionTitle: { fontSize: 11, fontWeight: "bold", color: "#334155", marginBottom: 6 },
  descValue: { fontSize: 9, color: "#475569", lineHeight: 1.5, marginTop: 4 },
  metaGrid: { flexDirection: "row", flexWrap: "wrap", gap: 12, marginTop: 8 },
  metaItem: { width: "45%" },
  metaLabel: { fontSize: 8, color: "#94a3b8", textTransform: "uppercase", letterSpacing: 0.4 },
  metaValue: { fontSize: 9, color: "#1e293b", marginTop: 2 },
  table: { marginTop: 4 },
  tableHead: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: "#cbd5e1", paddingBottom: 5, marginBottom: 4 },
  tableHeadCell: { fontSize: 8, color: "#64748b", textTransform: "uppercase", letterSpacing: 0.4 },
  tableRow: { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: "#e2e8f0", paddingVertical: 4 },
  cell: { fontSize: 9, color: "#1e293b" },
  colDesc: { flex: 4 },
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
  note: { fontSize: 8.5, color: "#475569", lineHeight: 1.5, marginTop: 4 },
  footer: { position: "absolute", bottom: 24, left: 36, right: 36, flexDirection: "row", justifyContent: "space-between", borderTopWidth: 0.5, borderTopColor: "#e2e8f0", paddingTop: 6 },
  footerText: { fontSize: 7.5, color: "#94a3b8" },
});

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
  const statusColor = STATUS_COLORS[status] ?? "#64748b";
  const addressParts = [business.addressLine1, business.addressLine2, business.city, business.county, business.postcode].filter(Boolean);

  return (
    <Document>
      <Page size="A4" style={styles.page}>
        {/* Header */}
        <View style={styles.header}>
          <View>
            {business.logoDataUri ? (
              <View style={styles.logoWrap}>
                {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf Image has no alt prop */}
                <Image src={business.logoDataUri} style={styles.logo} />
              </View>
            ) : null}
            <Text style={styles.bizName}>{business.name}</Text>
            {business.contactName ? (
              <Text style={styles.bizContact}>{business.contactName}</Text>
            ) : null}
            {addressParts.map((line, i) => (
              <Text key={i} style={styles.bizContact}>{line}</Text>
            ))}
            {business.phone ? <Text style={styles.bizContact}>{business.phone}</Text> : null}
            {business.email ? <Text style={styles.bizContact}>{business.email}</Text> : null}
            {business.registrationNo ? (
              <Text style={styles.bizContact}>Reg: {business.registrationNo}</Text>
            ) : null}
          </View>
          <View style={styles.supplierBlock}>
            <Text style={styles.supplierLabel}>Supplier</Text>
            <Text style={styles.supplierName}>{supplierName}</Text>
            {supplierContactName ? (
              <Text style={styles.supplierValue}>{supplierContactName}</Text>
            ) : null}
            {[supplierAddressLine1, supplierAddressLine2, supplierCity, supplierCounty, supplierPostcode]
              .filter(Boolean)
              .map((line, i) => (
                <Text key={i} style={styles.supplierValue}>{line}</Text>
              ))}
            {supplierPhone ? <Text style={styles.supplierValue}>{supplierPhone}</Text> : null}
            {supplierEmail ? <Text style={styles.supplierValue}>{supplierEmail}</Text> : null}
            {supplierVatNumber ? (
              <Text style={styles.supplierValue}>VAT: {supplierVatNumber}</Text>
            ) : null}
          </View>
        </View>

        {/* Title */}
        <View style={styles.titleBand}>
          <Text style={styles.docTitle}>PURCHASE ORDER</Text>
          <Text style={styles.docMeta}>{poNumber}</Text>
          <View style={[styles.statusBadge, { backgroundColor: statusColor }]}>
            <Text style={{ color: "#ffffff", fontSize: 8, fontWeight: "bold" }}>{status}</Text>
          </View>
        </View>

        {/* Meta */}
        <View style={styles.metaGrid}>
          <View style={styles.metaItem}>
            <Text style={styles.metaLabel}>PO Number</Text>
            <Text style={styles.metaValue}>{poNumber}</Text>
          </View>
          {expectedDelivery ? (
            <View style={styles.metaItem}>
              <Text style={styles.metaLabel}>Expected Delivery</Text>
              <Text style={styles.metaValue}>{formatDate(expectedDelivery)}</Text>
            </View>
          ) : null}
          {supplierVatNumber ? (
            <View style={styles.metaItem}>
              <Text style={styles.metaLabel}>Supplier VAT</Text>
              <Text style={styles.metaValue}>{supplierVatNumber}</Text>
            </View>
          ) : null}
        </View>

        {/* Line Items */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Line Items</Text>
          <View style={styles.table}>
            <View style={styles.tableHead}>
              <Text style={[styles.tableHeadCell, styles.colDesc]}>Description</Text>
              <Text style={[styles.tableHeadCell, styles.colQty]}>Qty</Text>
              <Text style={[styles.tableHeadCell, styles.colUnit]}>Unit</Text>
              <Text style={[styles.tableHeadCell, styles.colPrice]}>Unit Price</Text>
              <Text style={[styles.tableHeadCell, styles.colAmount]}>Amount</Text>
            </View>
            {lineItems.map((item, i) => (
              <View key={i} style={styles.tableRow}>
                <Text style={[styles.cell, styles.colDesc]}>{item.description}</Text>
                <Text style={[styles.cell, styles.colQty]}>{item.quantity}</Text>
                <Text style={[styles.cell, styles.colUnit]}>{item.unit}</Text>
                <Text style={[styles.cell, styles.colPrice]}>{formatPenceAsGBP(item.unitCostPence)}</Text>
                <Text style={[styles.cell, styles.colAmount]}>{formatPenceAsGBP(item.totalPence)}</Text>
              </View>
            ))}
          </View>
        </View>

        {/* Totals */}
        <View style={styles.totals}>
          <View style={styles.totalRow}>
            <Text style={styles.totalLabel}>Materials</Text>
            <Text style={styles.totalValue}>{formatPenceAsGBP(totalMaterialPence)}</Text>
          </View>
          {totalLabourPence > 0 ? (
            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>Labour</Text>
              <Text style={styles.totalValue}>{formatPenceAsGBP(totalLabourPence)}</Text>
            </View>
          ) : null}
          {totalVatPence > 0 ? (
            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>VAT</Text>
              <Text style={styles.totalValue}>{formatPenceAsGBP(totalVatPence)}</Text>
            </View>
          ) : null}
          <View style={styles.grandRow}>
            <Text style={styles.grandLabel}>Total</Text>
            <Text style={styles.grandValue}>{formatPenceAsGBP(grandTotalPence)}</Text>
          </View>
        </View>

        {/* Notes */}
        {notes ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Notes</Text>
            <Text style={styles.note}>{notes}</Text>
          </View>
        ) : null}

        {/* Footer */}
        <View style={styles.footer}>
          <Text style={styles.footerText}>{business.name}</Text>
          <Text style={styles.footerText}>{poNumber}</Text>
          <Text style={styles.footerText}>Generated {formatDate(new Date())}</Text>
        </View>
      </Page>
    </Document>
  );
}
