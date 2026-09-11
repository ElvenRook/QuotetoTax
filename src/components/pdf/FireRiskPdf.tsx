import { Document, Page, Text, View, StyleSheet } from "@react-pdf/renderer";
import type { CertificateDto } from "@/server/certificates";
import type { CertificatePdfBusinessInfo } from "./CertificatePdf";

// ---------------------------------------------------------------------------
// Fire Risk Assessment
// ---------------------------------------------------------------------------

export interface FireRiskPdfProps {
  certificate: CertificateDto;
  business: CertificatePdfBusinessInfo;
}

interface FireHazard {
  location: string;
  hazard: string;
  personsAtRisk: string;
  existingControls: string;
  riskLevel: string;
  additionalActions: string;
}

interface DataJson {
  premisesType?: string;
  premisesDescription?: string;
  responsiblePerson?: string;
  responsiblePersonContact?: string;
  fireHazards?: FireHazard[];
  escapeRoutes?: string;
  fireDetectionSystem?: string;
  fireExtinguishers?: string;
  emergencyLighting?: string;
  fireDoors?: string;
  signage?: string;
  trainingProvided?: string;
  fireDrillDate?: string;
  overallRiskLevel?: string;
  recommendations?: string;
  reviewDate?: string;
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
    borderBottomColor: "#dc2626",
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
    color: "#dc2626",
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
    color: "#dc2626",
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
    color: "#dc2626",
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
  tableHeader: {
    flexDirection: "row",
    backgroundColor: "#fef2f2",
    borderBottomWidth: 1,
    borderBottomColor: "#fca5a5",
    paddingVertical: 3,
    paddingHorizontal: 4,
  },
  tableHeaderText: {
    fontSize: 7,
    fontWeight: "bold",
    color: "#991b1b",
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
  riskHigh: { color: "#dc2626", fontWeight: "bold" },
  riskMed: { color: "#d97706", fontWeight: "bold" },
  riskLow: { color: "#16a34a", fontWeight: "bold" },
  checksGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 4,
    marginBottom: 10,
  },
  checkItem: {
    width: "48%",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 4,
    padding: 6,
    backgroundColor: "#fef2f2",
  },
  checkLabel: {
    fontSize: 7,
    fontWeight: "bold",
    color: "#991b1b",
    marginBottom: 2,
  },
  checkValue: {
    fontSize: 7,
    color: "#1e293b",
  },
  outcomeBox: {
    borderWidth: 1,
    borderColor: "#dc2626",
    borderRadius: 4,
    padding: 8,
    marginBottom: 10,
    backgroundColor: "#fef2f2",
  },
  outcomeLabel: {
    fontSize: 9,
    fontWeight: "bold",
    color: "#dc2626",
    marginBottom: 3,
  },
  outcomeText: {
    fontSize: 8,
    color: "#1e293b",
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

function getRiskStyle(level: string) {
  const l = level.toLowerCase();
  if (l.includes("high")) return styles.riskHigh;
  if (l.includes("medium") || l.includes("med")) return styles.riskMed;
  return styles.riskLow;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function FireRiskPdf({ certificate, business }: FireRiskPdfProps) {
  const data = (certificate.dataJson || {}) as DataJson;
  const hazards = data.fireHazards || [];

  return (
    <Document>
      <Page size="A4" style={styles.page}>
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <Text style={styles.businessName}>{business.name}</Text>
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
        <Text style={styles.title}>FIRE RISK ASSESSMENT</Text>
        <Text style={styles.subtitle}>Certificate No: {certificate.certificateNumber}</Text>

        {/* Premises */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>1. Premises Details</Text>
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
            <Text style={styles.label}>Assessment Date:</Text>
            <Text style={styles.value}>{formatDate(certificate.inspectionDate)}</Text>
          </View>
          {certificate.validUntil && (
            <View style={styles.row}>
              <Text style={styles.label}>Review Date:</Text>
              <Text style={styles.value}>{formatDate(certificate.validUntil)}</Text>
            </View>
          )}
        </View>

        {/* Responsible Person */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>2. Responsible Person</Text>
          <View style={styles.row}>
            <Text style={styles.label}>Name:</Text>
            <Text style={styles.value}>{data.responsiblePerson || "Not specified"}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Contact:</Text>
            <Text style={styles.value}>{data.responsiblePersonContact || "Not specified"}</Text>
          </View>
        </View>

        {/* Fire Safety Features */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>3. Fire Safety Features</Text>
          <View style={styles.checksGrid}>
            {[
              { label: "Fire Detection System", value: data.fireDetectionSystem },
              { label: "Fire Extinguishers", value: data.fireExtinguishers },
              { label: "Emergency Lighting", value: data.emergencyLighting },
              { label: "Fire Doors", value: data.fireDoors },
              { label: "Escape Routes", value: data.escapeRoutes },
              { label: "Signage", value: data.signage },
            ].map((item, i) => (
              <View key={i} style={styles.checkItem}>
                <Text style={styles.checkLabel}>{item.label}</Text>
                <Text style={styles.checkValue}>{item.value || "Not assessed"}</Text>
              </View>
            ))}
          </View>
        </View>

        {/* Fire Hazards */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>4. Fire Hazards Identified</Text>
          {hazards.length > 0 ? (
            <>
              <View style={styles.tableHeader}>
                <Text style={[styles.tableHeaderText, { width: "16%" }]}>Location</Text>
                <Text style={[styles.tableHeaderText, { width: "18%" }]}>Hazard</Text>
                <Text style={[styles.tableHeaderText, { width: "16%" }]}>Persons at Risk</Text>
                <Text style={[styles.tableHeaderText, { width: "18%" }]}>Existing Controls</Text>
                <Text style={[styles.tableHeaderText, { width: "12%" }]}>Risk</Text>
                <Text style={[styles.tableHeaderText, { width: "20%" }]}>Additional Actions</Text>
              </View>
              {hazards.map((h, i) => (
                <View key={i} style={styles.tableRow}>
                  <Text style={[styles.tableCell, { width: "16%" }]}>{h.location}</Text>
                  <Text style={[styles.tableCell, { width: "18%" }]}>{h.hazard}</Text>
                  <Text style={[styles.tableCell, { width: "16%" }]}>{h.personsAtRisk}</Text>
                  <Text style={[styles.tableCell, { width: "18%" }]}>{h.existingControls}</Text>
                  <Text style={[styles.tableCell, getRiskStyle(h.riskLevel), { width: "12%" }]}>
                    {h.riskLevel}
                  </Text>
                  <Text style={[styles.tableCell, { width: "20%" }]}>{h.additionalActions}</Text>
                </View>
              ))}
            </>
          ) : (
            <Text style={styles.detail}>No fire hazards recorded</Text>
          )}
        </View>

        {/* Overall Risk */}
        <View style={styles.outcomeBox}>
          <Text style={styles.outcomeLabel}>OVERALL FIRE RISK LEVEL</Text>
          <Text style={styles.outcomeText}>
            {data.overallRiskLevel || "Risk assessment completed — see details above."}
          </Text>
        </View>

        {/* Recommendations */}
        {data.recommendations && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>5. Recommendations</Text>
            <Text style={styles.detail}>{data.recommendations}</Text>
          </View>
        )}

        {/* Engineer Declaration */}
        <View style={styles.signatureSection}>
          <Text style={styles.sectionTitle}>Declaration</Text>
          <Text style={styles.detail}>
            I confirm that this fire risk assessment has been carried out in accordance with
            the Regulatory Reform (Fire Safety) Order 2005.
          </Text>
          {certificate.engineerName && (
            <View style={[styles.signatureRow, { marginTop: 10 }]}>
              <View style={styles.signatureBlock}>
                <Text style={styles.signatureLabel}>Assessor Signature</Text>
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
            {business.name} · {business.registrationNo || "N/A"}
          </Text>
          <Text style={styles.footerText}>{certificate.certificateNumber}</Text>
        </View>
      </Page>
    </Document>
  );
}
