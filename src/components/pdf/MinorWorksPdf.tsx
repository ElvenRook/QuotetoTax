import { Document, Page, Text, View, StyleSheet } from "@react-pdf/renderer";
import type { CertificateDto } from "@/server/certificates";
import type { CertificatePdfBusinessInfo } from "./CertificatePdf";

// ---------------------------------------------------------------------------
// Minor Works Electrical Certificate
// ---------------------------------------------------------------------------

export interface MinorWorksPdfProps {
  certificate: CertificateDto;
  business: CertificatePdfBusinessInfo;
}

interface CircuitDetail {
  circuitDescription: string;
  circuitReference: string;
  protectiveDevice: string;
  rating: string;
  type: string;
  maxDemand: string;
  diversity: string;
}

interface DataJson {
  installationType?: string;
  description?: string;
  limitationsOfInspection?: string;
  scheduleOfCircuits?: CircuitDetail[];
  testsPerformed?: {
    continuity?: string;
    insulation?: string;
    polarity?: string;
    rcdTrip?: string;
    earthFault?: string;
  };
  overallResult?: string;
  declaration?: string;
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
    borderBottomColor: "#7c3aed",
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
    color: "#7c3aed",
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
    color: "#7c3aed",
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
    color: "#7c3aed",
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
    backgroundColor: "#f5f3ff",
    borderBottomWidth: 1,
    borderBottomColor: "#c4b5fd",
    paddingVertical: 3,
    paddingHorizontal: 4,
  },
  tableHeaderText: {
    fontSize: 7,
    fontWeight: "bold",
    color: "#5b21b6",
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
  testsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  testItem: {
    width: "45%",
    marginBottom: 4,
  },
  testLabel: {
    fontSize: 8,
    color: "#64748b",
    marginBottom: 2,
  },
  testValue: {
    fontSize: 8,
    color: "#1e293b",
    fontWeight: "bold",
  },
  overallBox: {
    borderWidth: 1,
    borderColor: "#7c3aed",
    borderRadius: 4,
    padding: 8,
    marginBottom: 10,
    backgroundColor: "#f5f3ff",
  },
  overallLabel: {
    fontSize: 9,
    fontWeight: "bold",
    color: "#7c3aed",
    marginBottom: 3,
  },
  overallText: {
    fontSize: 9,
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

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function MinorWorksPdf({ certificate, business }: MinorWorksPdfProps) {
  const data = (certificate.dataJson || {}) as DataJson;
  const circuits = data.scheduleOfCircuits || [];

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
        <Text style={styles.title}>MINOR WORKS ELECTRICAL CERTIFICATE</Text>
        <Text style={styles.subtitle}>Certificate No: {certificate.certificateNumber}</Text>

        {/* Property & Installation */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>1. Installation Details</Text>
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
            <Text style={styles.label}>Type of Installation:</Text>
            <Text style={styles.value}>{data.installationType || "Not specified"}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Description of Work:</Text>
            <Text style={styles.value}>{data.description || "Not specified"}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Date of Completion:</Text>
            <Text style={styles.value}>{formatDate(certificate.inspectionDate)}</Text>
          </View>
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

        {/* Schedule of Circuits */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>2. Schedule of Circuits</Text>
          {circuits.length > 0 ? (
            <>
              <View style={styles.tableHeader}>
                <Text style={[styles.tableHeaderText, { width: "20%" }]}>Description</Text>
                <Text style={[styles.tableHeaderText, { width: "12%" }]}>Ref</Text>
                <Text style={[styles.tableHeaderText, { width: "18%" }]}>Device</Text>
                <Text style={[styles.tableHeaderText, { width: "12%" }]}>Rating</Text>
                <Text style={[styles.tableHeaderText, { width: "14%" }]}>Type</Text>
                <Text style={[styles.tableHeaderText, { width: "12%" }]}>Demand</Text>
                <Text style={[styles.tableHeaderText, { width: "12%" }]}>Diversity</Text>
              </View>
              {circuits.map((circuit, i) => (
                <View key={i} style={styles.tableRow}>
                  <Text style={[styles.tableCell, { width: "20%" }]}>{circuit.circuitDescription}</Text>
                  <Text style={[styles.tableCell, { width: "12%" }]}>{circuit.circuitReference}</Text>
                  <Text style={[styles.tableCell, { width: "18%" }]}>{circuit.protectiveDevice}</Text>
                  <Text style={[styles.tableCell, { width: "12%" }]}>{circuit.rating}</Text>
                  <Text style={[styles.tableCell, { width: "14%" }]}>{circuit.type}</Text>
                  <Text style={[styles.tableCell, { width: "12%" }]}>{circuit.maxDemand}</Text>
                  <Text style={[styles.tableCell, { width: "12%" }]}>{circuit.diversity}</Text>
                </View>
              ))}
            </>
          ) : (
            <Text style={styles.detail}>No circuit data recorded</Text>
          )}
        </View>

        {/* Tests Performed */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>3. Tests Performed</Text>
          {data.testsPerformed ? (
            <View style={styles.testsGrid}>
              {data.testsPerformed.continuity && (
                <View style={styles.testItem}>
                  <Text style={styles.testLabel}>Continuity of Protective Conductors</Text>
                  <Text style={styles.testValue}>{data.testsPerformed.continuity}</Text>
                </View>
              )}
              {data.testsPerformed.insulation && (
                <View style={styles.testItem}>
                  <Text style={styles.testLabel}>Insulation Resistance</Text>
                  <Text style={styles.testValue}>{data.testsPerformed.insulation}</Text>
                </View>
              )}
              {data.testsPerformed.polarity && (
                <View style={styles.testItem}>
                  <Text style={styles.testLabel}>Polarity</Text>
                  <Text style={styles.testValue}>{data.testsPerformed.polarity}</Text>
                </View>
              )}
              {data.testsPerformed.rcdTrip && (
                <View style={styles.testItem}>
                  <Text style={styles.testLabel}>RCD Trip Time</Text>
                  <Text style={styles.testValue}>{data.testsPerformed.rcdTrip}</Text>
                </View>
              )}
              {data.testsPerformed.earthFault && (
                <View style={styles.testItem}>
                  <Text style={styles.testLabel}>Earth Fault Loop Impedance</Text>
                  <Text style={styles.testValue}>{data.testsPerformed.earthFault}</Text>
                </View>
              )}
            </View>
          ) : (
            <Text style={styles.detail}>No test results recorded</Text>
          )}
        </View>

        {/* Overall Result */}
        <View style={styles.overallBox}>
          <Text style={styles.overallLabel}>OVERALL RESULT</Text>
          <Text style={styles.overallText}>
            {data.overallResult || "Satisfactory"}
          </Text>
        </View>

        {/* Limitations */}
        {data.limitationsOfInspection && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>4. Limitations of Inspection</Text>
            <Text style={styles.detail}>{data.limitationsOfInspection}</Text>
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
