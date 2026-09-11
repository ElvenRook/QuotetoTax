import { Document, Page, Text, View, StyleSheet } from "@react-pdf/renderer";
import type { CertificateDto } from "@/server/certificates";
import type { CertificatePdfBusinessInfo } from "./CertificatePdf";

// ---------------------------------------------------------------------------
// Commercial Catering Gas Inspection
// ---------------------------------------------------------------------------

export interface CommercialGasPdfProps {
  certificate: CertificateDto;
  business: CertificatePdfBusinessInfo;
}

interface Appliance {
  description: string;
  location: string;
  make: string;
  model: string;
  serialNumber: string;
  gasType: string;
  gasRate: string;
  workingPressure: string;
  combustionReading: string;
  flueType: string;
  flueCondition: string;
  ventilationOk: string;
  condition: string;
  result: string;
}

interface DataJson {
  premisesType?: string;
  gasSafeRegistration?: string;
  appliances?: Appliance[];
  gasTightnessTest?: string;
  gasTightnessResult?: string;
  gasMeterDetails?: string;
  emergencyControlOk?: string;
  ventilationAdequate?: string;
  overallResult?: string;
  defectsFound?: string;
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
    borderBottomColor: "#ea580c",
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
    color: "#ea580c",
    marginBottom: 3,
  },
  detail: {
    fontSize: 7,
    color: "#64748b",
    marginBottom: 1,
  },
  title: {
    fontSize: 14,
    fontWeight: "bold",
    textAlign: "center",
    color: "#ea580c",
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
    color: "#ea580c",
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
    backgroundColor: "#fff7ed",
    borderBottomWidth: 1,
    borderBottomColor: "#fdba74",
    paddingVertical: 3,
    paddingHorizontal: 4,
  },
  tableHeaderText: {
    fontSize: 6,
    fontWeight: "bold",
    color: "#9a3412",
  },
  tableRow: {
    flexDirection: "row",
    borderBottomWidth: 0.5,
    borderBottomColor: "#e2e8f0",
    paddingVertical: 3,
    paddingHorizontal: 4,
  },
  tableCell: {
    fontSize: 6,
    color: "#1e293b",
  },
  passCell: {
    fontSize: 6,
    color: "#16a34a",
    fontWeight: "bold",
  },
  failCell: {
    fontSize: 6,
    color: "#dc2626",
    fontWeight: "bold",
  },
  outcomeBox: {
    borderWidth: 1,
    borderColor: "#ea580c",
    borderRadius: 4,
    padding: 8,
    marginBottom: 10,
    backgroundColor: "#fff7ed",
  },
  outcomeLabel: {
    fontSize: 9,
    fontWeight: "bold",
    color: "#ea580c",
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

export function CommercialGasPdf({ certificate, business }: CommercialGasPdfProps) {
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
        <Text style={styles.title}>COMMERCIAL CATERING GAS INSPECTION</Text>
        <Text style={styles.subtitle}>Certificate No: {certificate.certificateNumber}</Text>

        {/* Property Details */}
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
            <Text style={styles.value}>{data.premisesType || "Commercial catering establishment"}</Text>
          </View>
        </View>

        {/* Engineer Details */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>2. Inspector Details</Text>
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
              <Text style={styles.label}>Next Inspection Due:</Text>
              <Text style={styles.value}>{formatDate(certificate.validUntil)}</Text>
            </View>
          )}
        </View>

        {/* Gas Supply */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>3. Gas Supply</Text>
          <View style={styles.row}>
            <Text style={styles.label}>Gas Meter Details:</Text>
            <Text style={styles.value}>{data.gasMeterDetails || "Not recorded"}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Tightness Test:</Text>
            <Text style={styles.value}>{data.gasTightnessTest || "Not recorded"}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Test Result:</Text>
            <Text style={styles.value}>{data.gasTightnessResult || "Not recorded"}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Emergency Control:</Text>
            <Text style={styles.value}>{data.emergencyControlOk || "Not recorded"}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Ventilation:</Text>
            <Text style={styles.value}>{data.ventilationAdequate || "Not recorded"}</Text>
          </View>
        </View>

        {/* Appliances */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>4. Appliance Inspection</Text>
          {appliances.length > 0 ? (
            <>
              <View style={styles.tableHeader}>
                <Text style={[styles.tableHeaderText, { width: "14%" }]}>Description</Text>
                <Text style={[styles.tableHeaderText, { width: "12%" }]}>Location</Text>
                <Text style={[styles.tableHeaderText, { width: "10%" }]}>Make</Text>
                <Text style={[styles.tableHeaderText, { width: "10%" }]}>Model</Text>
                <Text style={[styles.tableHeaderText, { width: "10%" }]}>Gas Rate</Text>
                <Text style={[styles.tableHeaderText, { width: "10%" }]}>Pressure</Text>
                <Text style={[styles.tableHeaderText, { width: "10%" }]}>Flue</Text>
                <Text style={[styles.tableHeaderText, { width: "12%" }]}>Condition</Text>
                <Text style={[styles.tableHeaderText, { width: "12%" }]}>Result</Text>
              </View>
              {appliances.map((a, i) => (
                <View key={i} style={styles.tableRow}>
                  <Text style={[styles.tableCell, { width: "14%" }]}>{a.description}</Text>
                  <Text style={[styles.tableCell, { width: "12%" }]}>{a.location}</Text>
                  <Text style={[styles.tableCell, { width: "10%" }]}>{a.make}</Text>
                  <Text style={[styles.tableCell, { width: "10%" }]}>{a.model}</Text>
                  <Text style={[styles.tableCell, { width: "10%" }]}>{a.gasRate}</Text>
                  <Text style={[styles.tableCell, { width: "10%" }]}>{a.workingPressure}</Text>
                  <Text style={[styles.tableCell, { width: "10%" }]}>{a.flueType}</Text>
                  <Text style={[styles.tableCell, { width: "12%" }]}>{a.condition}</Text>
                  <Text
                    style={[
                      a.result === "SATISFACTORY" ? styles.passCell : styles.failCell,
                      { width: "12%" },
                    ]}
                  >
                    {a.result}
                  </Text>
                </View>
              ))}
            </>
          ) : (
            <Text style={styles.detail}>No appliance data recorded</Text>
          )}
        </View>

        {/* Overall Outcome */}
        <View style={styles.outcomeBox}>
          <Text style={styles.outcomeLabel}>OVERALL OUTCOME</Text>
          <Text style={styles.outcomeText}>
            {data.overallResult || "Inspection completed — see individual appliance results above."}
          </Text>
        </View>

        {/* Defects */}
        {data.defectsFound && (
          <View style={styles.warningBox}>
            <Text style={styles.warningTitle}>DEFECTS NOTED</Text>
            <Text style={styles.warningText}>{data.defectsFound}</Text>
          </View>
        )}

        {/* Recommendations */}
        {data.recommendations && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>5. Recommendations</Text>
            <Text style={styles.detail}>{data.recommendations}</Text>
          </View>
        )}

        {/* Engineer Declaration */}
        <View style={styles.signatureSection}>
          <Text style={styles.sectionTitle}>6. Declaration</Text>
          <Text style={styles.detail}>
            I confirm that I have inspected the above gas appliances and installations in
            accordance with the Gas Safety (Installation and Use) Regulations 1998 and
            suitable commercial catering standards.
          </Text>
          {certificate.engineerName && (
            <View style={[styles.signatureRow, { marginTop: 10 }]}>
              <View style={styles.signatureBlock}>
                <Text style={styles.signatureLabel}>Inspector Signature</Text>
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
            {business.name} · Gas Safe: {business.gasSafeRegistrationNumber || "N/A"}
          </Text>
          <Text style={styles.footerText}>{certificate.certificateNumber}</Text>
        </View>
      </Page>
    </Document>
  );
}
