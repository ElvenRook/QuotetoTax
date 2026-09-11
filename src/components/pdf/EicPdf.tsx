import { Document, Page, Text, View, StyleSheet } from "@react-pdf/renderer";
import type { CertificateDto } from "@/server/certificates";
import type { CertificatePdfBusinessInfo } from "./CertificatePdf";

// ---------------------------------------------------------------------------
// EIC — Electrical Installation Certificate (BS 7671)
// Based on IET Model Forms for Certification and Reporting
// ---------------------------------------------------------------------------

export interface EicPdfProps {
  certificate: CertificateDto;
  business: CertificatePdfBusinessInfo;
}

interface CircuitDetail {
  circuitDescription: string;
  circuitReference: string;
  designLoad: string;
  breakerType: string;
  breakerRating: string;
  rcdType: string;
}

interface TestResult {
  circuitReference: string;
  r1: string;
  r2: string;
  r1R2: string;
  zS: string;
  zDB: string;
  polarity: string;
  rcdOperation: string;
}

interface DataJson {
  purpose?: string;
  premisesType?: string;
  descriptionOfElectricalInstallation?: string;
  maxDemand?: string;
  earthingArrangement?: string;
  mainBondingConductors?: string;
  protectiveDevices?: string;
  rcdProtection?: string;
  specialLocations?: string;
  circuits?: CircuitDetail[];
  testResults?: TestResult[];
  designerName?: string;
  designerSignature?: string;
  designerDate?: string;
  installerName?: string;
  installerSignature?: string;
  installerDate?: string;
  testerName?: string;
  testerSignature?: string;
  testerDate?: string;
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
    borderBottomColor: "#1e40af",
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
    color: "#1e40af",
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
    color: "#1e40af",
    marginBottom: 2,
  },
  subtitle: {
    fontSize: 10,
    textAlign: "center",
    color: "#64748b",
    marginBottom: 12,
  },
  bsRef: {
    fontSize: 8,
    textAlign: "center",
    color: "#475569",
    marginBottom: 12,
    fontStyle: "italic",
  },
  section: {
    marginBottom: 10,
  },
  sectionTitle: {
    fontSize: 10,
    fontWeight: "bold",
    color: "#1e40af",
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
    width: 150,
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
  declarationBox: {
    borderWidth: 1,
    borderColor: "#1e40af",
    borderRadius: 4,
    padding: 10,
    marginBottom: 12,
    backgroundColor: "#f8fafc",
  },
  declarationTitle: {
    fontSize: 10,
    fontWeight: "bold",
    color: "#1e40af",
    marginBottom: 6,
  },
  declarationText: {
    fontSize: 8,
    color: "#475569",
    marginBottom: 6,
    lineHeight: 1.4,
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
    width: "30%",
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
    paddingBottom: 20,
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
  pageBreak: {
    marginTop: 20,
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

export function EicPdf({ certificate, business }: EicPdfProps) {
  const data = (certificate.dataJson || {}) as DataJson;
  const circuits = data.circuits || [];
  const testResults = data.testResults || [];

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
        <Text style={styles.title}>ELECTRICAL INSTALLATION CERTIFICATE</Text>
        <Text style={styles.subtitle}>Certificate No: {certificate.certificateNumber}</Text>
        <Text style={styles.bsRef}>Based on BS 7671:2018+A4:2026 Model Forms</Text>

        {/* Property & Installation Details */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>1. Property and Installation Details</Text>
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
            <Text style={styles.label}>Description of Electrical Installation:</Text>
            <Text style={styles.value}>{data.descriptionOfElectricalInstallation || "Not specified"}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Purpose of Certificate:</Text>
            <Text style={styles.value}>{data.purpose || "New installation / Major alteration"}</Text>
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
            <Text style={styles.label}>Max Demand:</Text>
            <Text style={styles.value}>{data.maxDemand || "Not specified"}</Text>
          </View>
        </View>

        {/* Earthing & Bonding */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>2. Earthing Arrangement and Main Bonding</Text>
          <View style={styles.row}>
            <Text style={styles.label}>Earthing Arrangement:</Text>
            <Text style={styles.value}>{data.earthingArrangement || "Not specified"}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Main Bonding Conductors:</Text>
            <Text style={styles.value}>{data.mainBondingConductors || "Not specified"}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Protective Devices:</Text>
            <Text style={styles.value}>{data.protectiveDevices || "Not specified"}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>RCD Protection:</Text>
            <Text style={styles.value}>{data.rcdProtection || "Not specified"}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Special Locations:</Text>
            <Text style={styles.value}>{data.specialLocations || "None"}</Text>
          </View>
        </View>

        {/* Distribution Board Details */}
        {circuits.length > 0 && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>3. Circuit Details</Text>
            <View style={styles.tableHeader}>
              <Text style={[styles.tableHeaderText, { width: "25%" }]}>Circuit Description</Text>
              <Text style={[styles.tableHeaderText, { width: "12%" }]}>Reference</Text>
              <Text style={[styles.tableHeaderText, { width: "15%" }]}>Design Load</Text>
              <Text style={[styles.tableHeaderText, { width: "15%" }]}>Breaker Type</Text>
              <Text style={[styles.tableHeaderText, { width: "15%" }]}>Breaker Rating</Text>
              <Text style={[styles.tableHeaderText, { width: "18%" }]}>RCD Type</Text>
            </View>
            {circuits.map((circuit, i) => (
              <View key={i} style={styles.tableRow}>
                <Text style={[styles.tableCell, { width: "25%" }]}>{circuit.circuitDescription}</Text>
                <Text style={[styles.tableCell, { width: "12%" }]}>{circuit.circuitReference}</Text>
                <Text style={[styles.tableCell, { width: "15%" }]}>{circuit.designLoad}</Text>
                <Text style={[styles.tableCell, { width: "15%" }]}>{circuit.breakerType}</Text>
                <Text style={[styles.tableCell, { width: "15%" }]}>{circuit.breakerRating}</Text>
                <Text style={[styles.tableCell, { width: "18%" }]}>{circuit.rcdType}</Text>
              </View>
            ))}
          </View>
        )}

        {/* Test Results */}
        {testResults.length > 0 && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>4. Test Results</Text>
            <View style={styles.tableHeader}>
              <Text style={[styles.tableHeaderText, { width: "12%" }]}>Ref</Text>
              <Text style={[styles.tableHeaderText, { width: "10%" }]}>R1</Text>
              <Text style={[styles.tableHeaderText, { width: "10%" }]}>R2</Text>
              <Text style={[styles.tableHeaderText, { width: "12%" }]}>R1+R2</Text>
              <Text style={[styles.tableHeaderText, { width: "12%" }]}>Zs</Text>
              <Text style={[styles.tableHeaderText, { width: "12%" }]}>Zdb</Text>
              <Text style={[styles.tableHeaderText, { width: "14%" }]}>Polarity</Text>
              <Text style={[styles.tableHeaderText, { width: "18%" }]}>RCD Trip</Text>
            </View>
            {testResults.map((result, i) => (
              <View key={i} style={styles.tableRow}>
                <Text style={[styles.tableCell, { width: "12%" }]}>{result.circuitReference}</Text>
                <Text style={[styles.tableCell, { width: "10%" }]}>{result.r1}</Text>
                <Text style={[styles.tableCell, { width: "10%" }]}>{result.r2}</Text>
                <Text style={[styles.tableCell, { width: "12%" }]}>{result.r1R2}</Text>
                <Text style={[styles.tableCell, { width: "12%" }]}>{result.zS}</Text>
                <Text style={[styles.tableCell, { width: "12%" }]}>{result.zDB}</Text>
                <Text style={[styles.tableCell, { width: "14%" }]}>{result.polarity}</Text>
                <Text style={[styles.tableCell, { width: "18%" }]}>{result.rcdOperation}</Text>
              </View>
            ))}
          </View>
        )}

        {/* Declaration */}
        <View style={styles.declarationBox}>
          <Text style={styles.declarationTitle}>DECLARATION</Text>
          <Text style={styles.declarationText}>
            I confirm that this electrical installation has been designed, installed, tested, and inspected
            in accordance with BS 7671:2018+A4:2026 (IET Wiring Regulations, Eighteenth Edition) and
            the results are as stated in this certificate.
          </Text>
          <Text style={styles.declarationText}>
            This certificate should be issued to the owner/occupier of the electrical installation and
            a copy retained by the installer.
          </Text>
        </View>

        {/* Signatures */}
        <View style={styles.signatureSection}>
          <Text style={styles.sectionTitle}>Signatures</Text>
          <View style={styles.signatureRow}>
            <View style={styles.signatureBlock}>
              <Text style={styles.signatureLabel}>Designer</Text>
              <View style={styles.signatureLine} />
              <Text style={styles.detail}>{data.designerName || ""}</Text>
              <Text style={styles.detail}>{data.designerDate ? formatDate(data.designerDate) : ""}</Text>
            </View>
            <View style={styles.signatureBlock}>
              <Text style={styles.signatureLabel}>Installer</Text>
              <View style={styles.signatureLine} />
              <Text style={styles.detail}>{data.installerName || ""}</Text>
              <Text style={styles.detail}>{data.installerDate ? formatDate(data.installerDate) : ""}</Text>
            </View>
            <View style={styles.signatureBlock}>
              <Text style={styles.signatureLabel}>Tester</Text>
              <View style={styles.signatureLine} />
              <Text style={styles.detail}>{data.testerName || certificate.engineerName || ""}</Text>
              <Text style={styles.detail}>{data.testerDate ? formatDate(data.testerDate) : ""}</Text>
            </View>
          </View>
        </View>

        {/* Engineer Declaration */}
        {certificate.engineerName && (
          <View style={[styles.signatureSection, { marginTop: 20 }]}>
            <Text style={styles.sectionTitle}>Engineer Declaration</Text>
            <Text style={styles.detail}>
              I confirm that this electrical installation has been inspected and tested in accordance with
              BS 7671 and the results are as stated.
            </Text>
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
              <View style={styles.signatureBlock}>
                <Text style={styles.signatureLabel}>Registration No</Text>
                <View style={styles.signatureLine} />
                <Text style={styles.detail}>{certificate.engineerRegNumber || ""}</Text>
              </View>
            </View>
          </View>
        )}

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
