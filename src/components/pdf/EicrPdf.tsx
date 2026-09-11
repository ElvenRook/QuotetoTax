import { Document, Page, Text, View, StyleSheet } from "@react-pdf/renderer";
import type { CertificateDto } from "@/server/certificates";
import type { CertificatePdfBusinessInfo } from "./CertificatePdf";

// ---------------------------------------------------------------------------
// EICR — Electrical Installation Condition Report
// ---------------------------------------------------------------------------

export interface EicrPdfProps {
  certificate: CertificateDto;
  business: CertificatePdfBusinessInfo;
}

interface Observation {
  circuitDescription: string;
  circuitReference: string;
  observations: string;
  conditionCode: string;
}

interface Circuit {
  circuitDescription: string;
  circuitReference: string;
  designLoad: string;
  breakerType: string;
  breakerRating: string;
  rcdType: string;
  maxDemand: string;
  diversity: string;
}

interface DataJson {
  purpose?: string;
  premisesType?: string;
  overallCondition?: string;
  observations?: Observation[];
  circuits?: Circuit[];
  distributionBoardDetails?: string;
  maxDemand?: string;
  protectiveDevices?: string;
  earthing?: string;
  bonding?: string;
  rcdProtection?: string;
  specialLocations?: string;
  limitationsOfReport?: string;
  recommendations?: string;
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const styles = StyleSheet.create({
  page: {
    padding: 30,
    fontSize: 9,
    color: "#1e293b",
    fontFamily: "Helvetica",
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    borderBottomWidth: 2,
    borderBottomColor: "#2563eb",
    paddingBottom: 10,
    marginBottom: 14,
  },
  headerLeft: {
    flex: 1,
  },
  headerRight: {
    alignItems: "flex-end",
  },
  businessName: {
    fontSize: 14,
    fontWeight: "bold",
    color: "#2563eb",
    marginBottom: 3,
  },
  detail: {
    fontSize: 7,
    color: "#64748b",
    marginBottom: 1,
  },
  title: {
    fontSize: 16,
    fontWeight: "bold",
    textAlign: "center",
    color: "#2563eb",
    marginBottom: 2,
  },
  subtitle: {
    fontSize: 10,
    textAlign: "center",
    color: "#64748b",
    marginBottom: 12,
  },
  section: {
    marginBottom: 10,
  },
  sectionTitle: {
    fontSize: 10,
    fontWeight: "bold",
    color: "#2563eb",
    marginBottom: 6,
    borderBottomWidth: 0.5,
    borderBottomColor: "#e2e8f0",
    paddingBottom: 3,
  },
  row: {
    flexDirection: "row",
    marginBottom: 3,
  },
  label: {
    width: 130,
    fontSize: 8,
    color: "#64748b",
  },
  value: {
    flex: 1,
    fontSize: 8,
    color: "#1e293b",
  },
  addressLine: {
    fontSize: 8,
    color: "#1e293b",
    marginBottom: 2,
  },
  tableHeader: {
    flexDirection: "row",
    backgroundColor: "#eff6ff",
    borderBottomWidth: 1,
    borderBottomColor: "#93c5fd",
    paddingVertical: 3,
    paddingHorizontal: 4,
  },
  tableHeaderText: {
    fontSize: 7,
    fontWeight: "bold",
    color: "#1e40af",
  },
  tableRow: {
    flexDirection: "row",
    borderBottomWidth: 0.5,
    borderBottomColor: "#e2e8f0",
    paddingVertical: 3,
    paddingHorizontal: 4,
  },
  tableCell: {
    fontSize: 7,
    color: "#1e293b",
  },
  codeC1: { color: "#dc2626", fontWeight: "bold" },
  codeC2: { color: "#ea580c", fontWeight: "bold" },
  codeC3: { color: "#ca8a04", fontWeight: "bold" },
  codeFI: { color: "#2563eb", fontWeight: "bold" },
  overallBox: {
    borderWidth: 1,
    borderColor: "#2563eb",
    borderRadius: 4,
    padding: 8,
    marginBottom: 10,
    backgroundColor: "#eff6ff",
  },
  overallLabel: {
    fontSize: 9,
    fontWeight: "bold",
    color: "#2563eb",
    marginBottom: 3,
  },
  overallText: {
    fontSize: 9,
    color: "#1e293b",
  },
  legendBox: {
    marginBottom: 10,
    padding: 6,
    backgroundColor: "#f8fafc",
  },
  legendTitle: {
    fontSize: 8,
    fontWeight: "bold",
    marginBottom: 4,
  },
  legendRow: {
    flexDirection: "row",
    marginBottom: 2,
  },
  legendCode: {
    width: 30,
    fontSize: 7,
    fontWeight: "bold",
  },
  legendDesc: {
    flex: 1,
    fontSize: 7,
    color: "#475569",
  },
  signatureSection: {
    marginTop: 14,
    borderTopWidth: 1,
    borderTopColor: "#d1d5db",
    paddingTop: 10,
  },
  signatureRow: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  signatureBlock: {
    width: "45%",
  },
  signatureLabel: {
    fontSize: 7,
    color: "#64748b",
    marginBottom: 3,
  },
  signatureLine: {
    borderBottomWidth: 1,
    borderBottomColor: "#94a3b8",
    marginBottom: 3,
    paddingBottom: 16,
  },
  footer: {
    position: "absolute",
    bottom: 20,
    left: 30,
    right: 30,
    flexDirection: "row",
    justifyContent: "space-between",
    borderTopWidth: 0.5,
    borderTopColor: "#d1d5db",
    paddingTop: 6,
  },
  footerText: {
    fontSize: 6,
    color: "#94a3b8",
  },
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

function getConditionColor(code: string) {
  if (code === "C1") return styles.codeC1;
  if (code === "C2") return styles.codeC2;
  if (code === "C3") return styles.codeC3;
  return styles.codeFI;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function EicrPdf({ certificate, business }: EicrPdfProps) {
  const data = (certificate.dataJson || {}) as DataJson;
  const observations = data.observations || [];

  return (
    <Document>
      <Page size="A4" style={styles.page}>
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <Text style={styles.businessName}>{business.name}</Text>
            {business.niceicRegistrationNumber && (
              <Text style={styles.detail}>NICEIC Registered: {business.niceicRegistrationNumber}</Text>
            )}
            {business.ecaRegistrationNumber && (
              <Text style={styles.detail}>ECA Registered: {business.ecaRegistrationNumber}</Text>
            )}
            {business.phone && <Text style={styles.detail}>Tel: {business.phone}</Text>}
            {business.email && <Text style={styles.detail}>{business.email}</Text>}
          </View>
          <View style={styles.headerRight}>
            {business.registrationNo && (
              <Text style={styles.detail}>Company Reg: {business.registrationNo}</Text>
            )}
          </View>
        </View>

        {/* Title */}
        <Text style={styles.title}>ELECTRICAL INSTALLATION CONDITION REPORT</Text>
        <Text style={styles.subtitle}>Certificate No: {certificate.certificateNumber}</Text>

        {/* Property & Inspection */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>1. Property and Inspection Details</Text>
          <View style={styles.row}>
            <Text style={styles.label}>Address:</Text>
            <Text style={styles.value}>
              {[
                certificate.propertyAddressLine1,
                certificate.propertyAddressLine2,
                certificate.propertyCity,
                certificate.propertyPostcode,
              ].filter(Boolean).join(", ") || "Not specified"}
            </Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Type of Premises:</Text>
            <Text style={styles.value}>{data.premisesType || "Not specified"}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Purpose of Report:</Text>
            <Text style={styles.value}>{data.purpose || "Periodic inspection"}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Inspection Date:</Text>
            <Text style={styles.value}>{formatDate(certificate.inspectionDate)}</Text>
          </View>
          {certificate.validUntil && (
            <View style={styles.row}>
              <Text style={styles.label}>Next Inspection Due:</Text>
              <Text style={styles.value}>{formatDate(certificate.validUntil)}</Text>
            </View>
          )}
          <View style={styles.row}>
            <Text style={styles.label}>Engineer:</Text>
            <Text style={styles.value}>{certificate.engineerName || "Not yet signed"}</Text>
          </View>
          {certificate.engineerRegNumber && (
            <View style={styles.row}>
              <Text style={styles.label}>Registration No:</Text>
              <Text style={styles.value}>{certificate.engineerRegNumber}</Text>
            </View>
          )}
        </View>

        {/* Condition Codes Legend */}
        <View style={styles.legendBox}>
          <Text style={styles.legendTitle}>Condition Codes:</Text>
          <View style={styles.legendRow}>
            <Text style={[styles.legendCode, getConditionColor("C1")]}>C1</Text>
            <Text style={styles.legendDesc}>Danger present — risk of injury. Immediate remedial action required.</Text>
          </View>
          <View style={styles.legendRow}>
            <Text style={[styles.legendCode, getConditionColor("C2")]}>C2</Text>
            <Text style={styles.legendDesc}>Potentially dangerous — urgent remedial action required.</Text>
          </View>
          <View style={styles.legendRow}>
            <Text style={[styles.legendCode, getConditionColor("C3")]}>C3</Text>
            <Text style={styles.legendDesc}>During the course of the inspection, safety concerns were identified.</Text>
          </View>
          <View style={styles.legendRow}>
            <Text style={[styles.legendCode, getConditionColor("FI")]}>FI</Text>
            <Text style={styles.legendDesc}>Further investigation required.</Text>
          </View>
        </View>

        {/* Observations */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>2. Observations and Recommended Actions</Text>
          {observations.length > 0 ? (
            <>
              <View style={styles.tableHeader}>
                <Text style={[styles.tableHeaderText, { width: "12%" }]}>Circuit</Text>
                <Text style={[styles.tableHeaderText, { width: "12%" }]}>Ref</Text>
                <Text style={[styles.tableHeaderText, { width: "10%" }]}>Code</Text>
                <Text style={[styles.tableHeaderText, { width: "66%" }]}>Observations / Actions</Text>
              </View>
              {observations.map((obs, i) => (
                <View key={i} style={styles.tableRow}>
                  <Text style={[styles.tableCell, { width: "12%" }]}>{obs.circuitDescription}</Text>
                  <Text style={[styles.tableCell, { width: "12%" }]}>{obs.circuitReference}</Text>
                  <Text style={[styles.tableCell, getConditionColor(obs.conditionCode), { width: "10%" }]}>
                    {obs.conditionCode}
                  </Text>
                  <Text style={[styles.tableCell, { width: "66%" }]}>{obs.observations}</Text>
                </View>
              ))}
            </>
          ) : (
            <Text style={styles.detail}>No observations recorded</Text>
          )}
        </View>

        {/* Overall Condition */}
        <View style={styles.overallBox}>
          <Text style={styles.overallLabel}>OVERALL CONDITION OF THE INSTALLATION</Text>
          <Text style={styles.overallText}>
            {data.overallCondition || "Not assessed"}
          </Text>
        </View>

        {/* Summary */}
        {data.recommendations && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>3. Recommendations</Text>
            <Text style={styles.detail}>{data.recommendations}</Text>
          </View>
        )}

        {/* Engineer Declaration */}
        <View style={styles.signatureSection}>
          <Text style={styles.sectionTitle}>Declaration</Text>
          <Text style={styles.detail}>
            I confirm that this electrical installation has been inspected and tested in accordance with
            BS 7671 and the results are as stated.
          </Text>
          {certificate.engineerName && (
            <View style={[styles.signatureRow, { marginTop: 10 }]}>
              <View style={styles.signatureBlock}>
                <Text style={styles.signatureLabel}>Engineer Signature</Text>
                <View style={styles.signatureLine} />
                <Text style={styles.detail}>{certificate.engineerName}</Text>
              </View>
              <View style={styles.signatureBlock}>
                <Text style={styles.signatureLabel}>Date</Text>
                <View style={styles.signatureLine} />
                <Text style={styles.detail}>
                  {certificate.engineerSignedAt ? formatDate(certificate.engineerSignedAt) : ""}
                </Text>
              </View>
            </View>
          )}
        </View>

        {/* Footer */}
        <View style={styles.footer}>
          <Text style={styles.footerText}>
            {business.name} · NICEIC: {business.niceicRegistrationNumber || "N/A"}
          </Text>
          <Text style={styles.footerText}>{certificate.certificateNumber}</Text>
        </View>
      </Page>
    </Document>
  );
}
