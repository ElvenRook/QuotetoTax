import { Document, Page, Text, View, StyleSheet } from "@react-pdf/renderer";
import type { CertificateDto } from "@/server/certificates";
import type { CertificatePdfBusinessInfo } from "./CertificatePdf";

// ---------------------------------------------------------------------------
// CP12 — Gas Safety Certificate (Landlord's Gas Safety Record)
// ---------------------------------------------------------------------------

export interface Cp12PdfProps {
  certificate: CertificateDto;
  business: CertificatePdfBusinessInfo;
}

interface Appliance {
  location: string;
  type: string;
  manufacturer: string;
  model: string;
  serialNumber: string;
  installationDate: string;
  lastServiceDate: string;
  flueType: string;
  VentilationOk: boolean;
  VisualCondition: string;
  SafetyWarning?: string;
  combustionReadings?: {
    workingPressure: string;
    combustionEfficiency: string;
    flueFlowRate: string;
    standingPressure: string;
    AirFreeCO: string;
    CO2Reading: string;
  };
}

interface DataJson {
  appliances?: Appliance[];
  pipeworkOutcome?: string;
  tightnessTest?: string;
  tightnessTestResult?: string;
  emergencyControlOperation?: string;
  sufficiencyOfVentilation?: string;
  smokeCarbonMonoxideAlarms?: string;
  engineerDeclaration?: string;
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
    width: 120,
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
  outcomeBox: {
    borderWidth: 1,
    borderColor: "#dc2626",
    borderRadius: 4,
    padding: 8,
    marginBottom: 10,
    backgroundColor: "#fef2f2",
  },
  outcomeLabel: {
    fontSize: 8,
    fontWeight: "bold",
    color: "#dc2626",
    marginBottom: 3,
  },
  outcomeText: {
    fontSize: 8,
    color: "#1e293b",
  },
  warningBox: {
    borderWidth: 1,
    borderColor: "#dc2626",
    borderRadius: 4,
    padding: 8,
    marginBottom: 10,
    backgroundColor: "#fef2f2",
  },
  warningTitle: {
    fontSize: 9,
    fontWeight: "bold",
    color: "#dc2626",
    marginBottom: 4,
  },
  warningText: {
    fontSize: 8,
    color: "#991b1b",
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

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function Cp12Pdf({ certificate, business }: Cp12PdfProps) {
  const data = (certificate.dataJson || {}) as DataJson;
  const appliances = data.appliances || [];

  return (
    <Document>
      <Page size="A4" style={styles.page}>
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <Text style={styles.businessName}>{business.name}</Text>
            {business.gasSafeRegistrationNumber && (
              <Text style={styles.detail}>Gas Safe Registered: {business.gasSafeRegistrationNumber}</Text>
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
        <Text style={styles.title}>LANDLORD&apos;S GAS SAFETY RECORD</Text>
        <Text style={styles.subtitle}>Certificate No: {certificate.certificateNumber}</Text>

        {/* Property Details */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>1. Property Details</Text>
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
        </View>

        {/* Engineer Details */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>2. Engineer Details</Text>
          <View style={styles.row}>
            <Text style={styles.label}>Name:</Text>
            <Text style={styles.value}>{certificate.engineerName || "Not yet signed"}</Text>
          </View>
          {certificate.engineerRegNumber && (
            <View style={styles.row}>
              <Text style={styles.label}>Gas Safe Registration:</Text>
              <Text style={styles.value}>{certificate.engineerRegNumber}</Text>
            </View>
          )}
          <View style={styles.row}>
            <Text style={styles.label}>Inspection Date:</Text>
            <Text style={styles.value}>{formatDate(certificate.inspectionDate)}</Text>
          </View>
          {certificate.validUntil && (
            <View style={styles.row}>
              <Text style={styles.label}>Valid Until:</Text>
              <Text style={styles.value}>{formatDate(certificate.validUntil)}</Text>
            </View>
          )}
        </View>

        {/* Appliances */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>3. Appliances Checked</Text>
          {appliances.length > 0 ? (
            <>
              <View style={styles.tableHeader}>
                <Text style={[styles.tableHeaderText, { width: "15%" }]}>Location</Text>
                <Text style={[styles.tableHeaderText, { width: "15%" }]}>Type</Text>
                <Text style={[styles.tableHeaderText, { width: "15%" }]}>Make</Text>
                <Text style={[styles.tableHeaderText, { width: "15%" }]}>Model</Text>
                <Text style={[styles.tableHeaderText, { width: "12%" }]}>Flue</Text>
                <Text style={[styles.tableHeaderText, { width: "14%" }]}>Condition</Text>
                <Text style={[styles.tableHeaderText, { width: "14%" }]}>Warning</Text>
              </View>
              {appliances.map((appliance, i) => (
                <View key={i} style={styles.tableRow}>
                  <Text style={[styles.tableCell, { width: "15%" }]}>{appliance.location}</Text>
                  <Text style={[styles.tableCell, { width: "15%" }]}>{appliance.type}</Text>
                  <Text style={[styles.tableCell, { width: "15%" }]}>{appliance.manufacturer}</Text>
                  <Text style={[styles.tableCell, { width: "15%" }]}>{appliance.model}</Text>
                  <Text style={[styles.tableCell, { width: "12%" }]}>{appliance.flueType}</Text>
                  <Text style={[styles.tableCell, { width: "14%" }]}>{appliance.VisualCondition}</Text>
                  <Text style={[styles.tableCell, { width: "14%" }]}>{appliance.SafetyWarning || "-"}</Text>
                </View>
              ))}
            </>
          ) : (
            <Text style={styles.detail}>No appliance data recorded</Text>
          )}
        </View>

        {/* Tightness Test */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>4. Gas Tightness Test</Text>
          <View style={styles.row}>
            <Text style={styles.label}>Test Performed:</Text>
            <Text style={styles.value}>{data.tightnessTest || "Not recorded"}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Result:</Text>
            <Text style={styles.value}>{data.tightnessTestResult || "Not recorded"}</Text>
          </View>
        </View>

        {/* Overall Outcome */}
        <View style={styles.outcomeBox}>
          <Text style={styles.outcomeLabel}>OVERALL OUTCOME</Text>
          <Text style={styles.outcomeText}>
            {data.pipeworkOutcome || "This record must be retained by the tenant or kept with the premises."}
          </Text>
        </View>

        {/* Safety Warning */}
        {data.engineerDeclaration === "AT_RISK" && (
          <View style={styles.warningBox}>
            <Text style={styles.warningTitle}>WARNING — IMMEDIATE DANGER</Text>
            <Text style={styles.warningText}>
              This appliance has been classified as AT RISK. The gas supplier and/or
              the Health and Safety Executive must be notified immediately.
            </Text>
          </View>
        )}

        {/* Engineer Declaration */}
        <View style={styles.signatureSection}>
          <Text style={styles.sectionTitle}>5. Engineer Declaration</Text>
          <Text style={styles.detail}>
            I have carried out a visual safety check and safety test of the above appliances
            in accordance with the Gas Safety (Installation and Use) Regulations 1998.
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
            {business.name} · Gas Safe Registration: {business.gasSafeRegistrationNumber || "N/A"}
          </Text>
          <Text style={styles.footerText}>{certificate.certificateNumber}</Text>
        </View>
      </Page>
    </Document>
  );
}
