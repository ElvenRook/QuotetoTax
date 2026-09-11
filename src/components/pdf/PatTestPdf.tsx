import { Document, Page, Text, View, StyleSheet } from "@react-pdf/renderer";
import type { CertificateDto } from "@/server/certificates";
import type { CertificatePdfBusinessInfo } from "./CertificatePdf";

// ---------------------------------------------------------------------------
// PAT — Portable Appliance Testing Certificate
// ---------------------------------------------------------------------------

export interface PatTestPdfProps {
  certificate: CertificateDto;
  business: CertificatePdfBusinessInfo;
}

interface Appliance {
  description: string;
  location: string;
  make: string;
  model: string;
  serialNumber: string;
  type: string;
  fuseRating: string;
  visualInspection: string;
  earthBondTest: string;
  earthBondReading: string;
  insulationTest: string;
  insulationReading: string;
  flashTest: string;
  flashReading: string;
  polarityCheck: string;
  result: string;
  notes: string;
}

interface DataJson {
  appliances?: Appliance[];
  testEquipmentMake?: string;
  testEquipmentModel?: string;
  testEquipmentSerial?: string;
  testEquipmentCalibratedUntil?: string;
  overallResult?: string;
  environmentConditions?: string;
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
    width: 120,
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
    backgroundColor: "#eff6ff",
    borderBottomWidth: 1,
    borderBottomColor: "#93c5fd",
    paddingVertical: 3,
    paddingHorizontal: 4,
  },
  tableHeaderText: {
    fontSize: 6,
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
    borderColor: "#2563eb",
    borderRadius: 4,
    padding: 8,
    marginBottom: 10,
    backgroundColor: "#eff6ff",
  },
  outcomeLabel: {
    fontSize: 9,
    fontWeight: "bold",
    color: "#2563eb",
    marginBottom: 3,
  },
  outcomeText: {
    fontSize: 8,
    color: "#1e293b",
  },
  equipmentBox: {
    borderWidth: 1,
    borderColor: "#d1d5db",
    borderRadius: 4,
    padding: 8,
    marginBottom: 10,
    backgroundColor: "#f8fafc",
  },
  equipmentTitle: {
    fontSize: 8,
    fontWeight: "bold",
    color: "#475569",
    marginBottom: 4,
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

export function PatTestPdf({ certificate, business }: PatTestPdfProps) {
  const data = (certificate.dataJson || {}) as DataJson;
  const appliances = data.appliances || [];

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
        <Text style={styles.title}>PORTABLE APPLIANCE TESTING CERTIFICATE</Text>
        <Text style={styles.subtitle}>Certificate No: {certificate.certificateNumber}</Text>

        {/* Property & Engineer Details */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>1. Details</Text>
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
            <Text style={styles.label}>Inspection Date:</Text>
            <Text style={styles.value}>{formatDate(certificate.inspectionDate)}</Text>
          </View>
          {certificate.validUntil && (
            <View style={styles.row}>
              <Text style={styles.label}>Next Test Due:</Text>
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
          {data.environmentConditions && (
            <View style={styles.row}>
              <Text style={styles.label}>Conditions:</Text>
              <Text style={styles.value}>{data.environmentConditions}</Text>
            </View>
          )}
        </View>

        {/* Test Equipment */}
        {(data.testEquipmentMake || data.testEquipmentModel) && (
          <View style={styles.equipmentBox}>
            <Text style={styles.equipmentTitle}>Test Equipment</Text>
            {data.testEquipmentMake && (
              <View style={styles.row}>
                <Text style={styles.label}>Make:</Text>
                <Text style={styles.value}>{data.testEquipmentMake}</Text>
              </View>
            )}
            {data.testEquipmentModel && (
              <View style={styles.row}>
                <Text style={styles.label}>Model:</Text>
                <Text style={styles.value}>{data.testEquipmentModel}</Text>
              </View>
            )}
            {data.testEquipmentSerial && (
              <View style={styles.row}>
                <Text style={styles.label}>Serial No:</Text>
                <Text style={styles.value}>{data.testEquipmentSerial}</Text>
              </View>
            )}
            {data.testEquipmentCalibratedUntil && (
              <View style={styles.row}>
                <Text style={styles.label}>Calibrated Until:</Text>
                <Text style={styles.value}>{formatDate(data.testEquipmentCalibratedUntil)}</Text>
              </View>
            )}
          </View>
        )}

        {/* Appliances */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>2. Appliance Test Results</Text>
          {appliances.length > 0 ? (
            <>
              <View style={styles.tableHeader}>
                <Text style={[styles.tableHeaderText, { width: "14%" }]}>Description</Text>
                <Text style={[styles.tableHeaderText, { width: "10%" }]}>Location</Text>
                <Text style={[styles.tableHeaderText, { width: "10%" }]}>Make</Text>
                <Text style={[styles.tableHeaderText, { width: "10%" }]}>Model</Text>
                <Text style={[styles.tableHeaderText, { width: "10%" }]}>Type</Text>
                <Text style={[styles.tableHeaderText, { width: "8%" }]}>Fuse</Text>
                <Text style={[styles.tableHeaderText, { width: "10%" }]}>Visual</Text>
                <Text style={[styles.tableHeaderText, { width: "10%" }]}>Earth</Text>
                <Text style={[styles.tableHeaderText, { width: "10%" }]}>Insul</Text>
                <Text style={[styles.tableHeaderText, { width: "8%" }]}>Result</Text>
              </View>
              {appliances.map((a, i) => (
                <View key={i} style={styles.tableRow}>
                  <Text style={[styles.tableCell, { width: "14%" }]}>{a.description}</Text>
                  <Text style={[styles.tableCell, { width: "10%" }]}>{a.location}</Text>
                  <Text style={[styles.tableCell, { width: "10%" }]}>{a.make}</Text>
                  <Text style={[styles.tableCell, { width: "10%" }]}>{a.model}</Text>
                  <Text style={[styles.tableCell, { width: "10%" }]}>{a.type}</Text>
                  <Text style={[styles.tableCell, { width: "8%" }]}>{a.fuseRating}</Text>
                  <Text style={[styles.tableCell, { width: "10%" }]}>{a.visualInspection}</Text>
                  <Text style={[styles.tableCell, { width: "10%" }]}>
                    {a.earthBondReading || a.earthBondTest}
                  </Text>
                  <Text style={[styles.tableCell, { width: "10%" }]}>
                    {a.insulationReading || a.insulationTest}
                  </Text>
                  <Text
                    style={[
                      a.result === "PASS" ? styles.passCell : styles.failCell,
                      { width: "8%" },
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
          <Text style={styles.outcomeLabel}>OVERALL RESULT</Text>
          <Text style={styles.outcomeText}>
            {data.overallResult || "All tested appliances have been deemed satisfactory."}
          </Text>
        </View>

        {/* Engineer Declaration */}
        <View style={styles.signatureSection}>
          <Text style={styles.sectionTitle}>3. Declaration</Text>
          <Text style={styles.detail}>
            I confirm that the above appliances have been visually inspected and electrically tested
            in accordance with the IET Code of Practice for In-Service Inspection and Testing of
            Electrical Equipment.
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
            {business.name} · {business.niceicRegistrationNumber || business.ecaRegistrationNumber || "N/A"}
          </Text>
          <Text style={styles.footerText}>{certificate.certificateNumber}</Text>
        </View>
      </Page>
    </Document>
  );
}
