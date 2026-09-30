import { StyleSheet } from "@react-pdf/renderer";
import { defaultColors, type InvoiceTheme } from "./design-tokens";
import { FONT_FAMILY } from "./fonts";

/**
 * Quotation-specific stylesheet.
 *
 * Keeps the tighter, smaller proportions the quotation PDF was originally
 * designed with while wiring in the business brand colour.  The invoice PDF
 * uses `createInvoiceStyles` which has larger headings and more generous
 * spacing — those proportions don't fit the quotation layout.
 */
export function createQuotationStyles(theme: InvoiceTheme) {
  const brand = theme.brandColor;
  const font = theme.fontFamily || FONT_FAMILY;

  return StyleSheet.create({
    /* ── page ─────────────────────────────────────────────────────────── */
    page: {
      padding: 36,
      fontSize: 10,
      color: defaultColors.text,
      fontFamily: font,
      lineHeight: 1.4,
    },

    /* ── accent bar ───────────────────────────────────────────────────── */
    accentBar: {
      position: "absolute",
      top: 0,
      left: -36,
      right: -36,
      height: 6,
      backgroundColor: brand,
    },

    /* ── header (biz left · client right) ─────────────────────────────── */
    header: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "flex-start",
      borderBottomWidth: 1,
      borderBottomColor: defaultColors.border,
      paddingBottom: 14,
      marginBottom: 14,
    },
    logoWrap: { height: 48, width: 160, marginBottom: 6 },
    logo: { width: "100%", height: "100%", objectFit: "contain" },
    bizName: {
      fontSize: 20,
      fontWeight: "bold",
      color: brand,
      marginBottom: 2,
    },
    bizContact: {
      fontSize: 9,
      color: defaultColors.textMuted,
      marginTop: 2,
      lineHeight: 1.4,
    },

    /* ── client block (right-aligned) ─────────────────────────────────── */
    clientBlock: { alignItems: "flex-end", maxWidth: 280 },
    clientLabel: {
      fontSize: 8,
      color: defaultColors.textLight,
      textTransform: "uppercase",
      letterSpacing: 0.8,
      marginBottom: 3,
    },
    clientName: {
      fontSize: 11,
      fontWeight: "bold",
      color: defaultColors.textDark,
      textAlign: "right",
    },
    clientValue: {
      fontSize: 9,
      color: defaultColors.textMuted,
      lineHeight: 1.4,
      textAlign: "right",
      marginTop: 1,
    },

    /* ── document title band ──────────────────────────────────────────── */
    titleBand: {
      alignItems: "center",
      paddingTop: 4,
      marginBottom: 16,
      borderBottomWidth: 1,
      borderBottomColor: brand,
      paddingBottom: 8,
    },
    docTitle: {
      fontSize: 22,
      fontWeight: "bold",
      color: brand,
      lineHeight: 1.2,
    },
    docMeta: {
      fontSize: 9,
      color: defaultColors.textMuted,
      marginTop: 4,
      textAlign: "center",
      lineHeight: 1.4,
    },

    /* ── sections ─────────────────────────────────────────────────────── */
    section: { marginTop: 18 },
    sectionTitle: {
      fontSize: 11,
      fontWeight: "bold",
      color: brand,
      marginBottom: 6,
      textTransform: "uppercase",
      letterSpacing: 0.3,
    },

    /* ── job title / description ──────────────────────────────────────── */
    titleValue: {
      fontSize: 13,
      fontWeight: "bold",
      color: defaultColors.textDark,
      lineHeight: 1.4,
    },
    descValue: {
      fontSize: 9,
      color: defaultColors.textMuted,
      lineHeight: 1.5,
      marginTop: 4,
    },

    /* ── table ────────────────────────────────────────────────────────── */
    table: { marginTop: 4 },
    tableHead: {
      flexDirection: "row",
      borderBottomWidth: 1,
      borderBottomColor: defaultColors.borderDark,
      paddingBottom: 5,
      marginBottom: 4,
    },
    tableHeadCell: {
      fontSize: 8,
      color: defaultColors.textMuted,
      textTransform: "uppercase",
      letterSpacing: 0.4,
    },
    tableRow: {
      flexDirection: "row",
      borderBottomWidth: 0.5,
      borderBottomColor: defaultColors.border,
      paddingVertical: 4,
    },
    cell: { fontSize: 9, color: defaultColors.text },
    cellDim: { fontSize: 8, color: defaultColors.textMuted },
    colDesc: { flex: 3.2 },
    colQty: { flex: 0.7, textAlign: "right" },
    colUnit: { flex: 1, textAlign: "right" },
    colPrice: { flex: 1.2, textAlign: "right" },
    colAmount: { flex: 1.2, textAlign: "right" },

    /* ── totals ───────────────────────────────────────────────────────── */
    totals: { marginTop: 12, marginLeft: "auto", width: 240 },
    totalRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      paddingVertical: 2.5,
    },
    totalLabel: { fontSize: 9, color: defaultColors.textMuted },
    totalValue: {
      fontSize: 9,
      color: defaultColors.text,
      textAlign: "right",
    },
    grandRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      paddingVertical: 4,
      borderTopWidth: 1,
      borderTopColor: brand,
      marginTop: 4,
    },
    grandLabel: {
      fontSize: 11,
      fontWeight: "bold",
      color: brand,
    },
    grandValue: {
      fontSize: 11,
      fontWeight: "bold",
      color: brand,
    },

    /* ── notes / terms ────────────────────────────────────────────────── */
    note: {
      fontSize: 8.5,
      color: defaultColors.textMuted,
      lineHeight: 1.5,
      marginTop: 4,
    },
    clause: {
      fontSize: 8.5,
      color: defaultColors.text,
      lineHeight: 1.5,
      marginTop: 4,
    },

    /* ── footer ───────────────────────────────────────────────────────── */
    footer: {
      position: "absolute",
      bottom: 24,
      left: 36,
      right: 36,
      flexDirection: "row",
      justifyContent: "space-between",
      borderTopWidth: 0.5,
      borderTopColor: defaultColors.border,
      paddingTop: 6,
    },
    footerText: {
      fontSize: 7.5,
      color: defaultColors.textLight,
    },
  });
}
