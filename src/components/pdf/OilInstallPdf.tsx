import { Document, Page, Text, View, StyleSheet } from "@react-pdf/renderer";
import type { CertificateDto } from "@/server/certificates";
import type { CertificatePdfBusinessInfo } from "./CertificatePdf";

// ---------------------------------------------------------------------------
// CD/10 — Oil Firing Installation Completion Report
// Based on OFTEC Industry Standards
// ---------------------------------------------------------------------------

export interface OilInstallPdfProps {
  certificate: CertificateDto;
  business: CertificatePdfBusinessInfo;
}

interface DataJson {
  applianceType?: string;
  applianceMake?: string;
  applianceModel?: string;
  applianceOutput?: string;
  fuelType?: string;
  tankLocation?: string;
  tankType?: string;
  tankCapacity?: string;
  pipeworkMaterial?: string;
  burnerMake?: string;
  burnerModel?: string;
  flueType?: string;
  flueSize?: string;
  combustionAnalysis?: {
    co2?: string;
    co?: string;
    efficiency?: string;
    smokeNumber?: string;
  };
  visualInspection?: {
    tankCondition?: string;
    pipeworkCondition?: string;
    applianceCondition?: string;
    flueCondition?: string;
    ventilationAdequate?: string;
  };
  testsCompleted?: {
    tightnessTest?: string;
    oilPressure?: string;
    combustionAnalysis?: string;
    flueGasAnalysis?: string;
    safetyDeviceFunction?: string;
  };
  defectsNoted?: string;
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
    borderBottomColor: "#c2410c",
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
    color: "#c2410c",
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
    color: "#c2410c",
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
    color: "#c2410c",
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
    backgroundColor: "#fff7ed",
    borderBottomWidth: 1,
    borderBottomColor: "#fdba74",
    paddingVertical: 3,
    paddingHorizontal: 4,
  },
  tableHeaderText: {
    fontSize: 7,
    fontWeight: "bold",
    color: "#c2410c",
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
  overallBox: {
    borderWidth: 1,
    borderColor: "#c2410c",
    borderRadius: 4,
    padding: 8,
    marginBottom: 10,
    backgroundColor: "#fff7ed",
  },
  overallLabel: {
    fontSize: 9,
    fontWeight: "bold",
    color: "#c2410c",
    marginBottom: 3,
  },
  overallText: {
    fontSize: 9,
    color: "#1e293b",
  },
  declarationBox: {
    borderWidth: 1,
    borderColor: "#c2410c",
    borderRadius: 4,
    padding: 10,
    marginBottom: 12,
    backgroundColor: "#f8fafc",
  },
  declarationTitle: {
    fontSize: 10,
    fontWeight: "bold",
    color: "#c2410c",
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

export function OilInstallPdf({ certificate, business }: OilInstallPdfProps) {
  const data = (certificate.dataJson || {}) as DataJson;
  const combustion = data.combustionAnalysis || {};
  const visual = data.visualInspection || {};
  const tests = data.testsCompleted || {};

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
        <Text style={styles.title}>OIL FIRING INSTALLATION COMPLETION REPORT</Text>
        <Text style={styles.subtitle}>CD/10 — Certificate No: {certificate.certificateNumber}</Text>

        {/* Property Details */}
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

        {/* Appliance Details */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>2. Appliance Details</Text>
          <View style={styles.row}>
            <Text style={styles.label}>Appliance Type:</Text>
            <Text style={styles.value}>{data.applianceType || "Not specified"}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Make / Model:</Text>
            <Text style={styles.value}>
              {[data.applianceMake, data.applianceModel].filter(Boolean).join(" / ") || "Not specified"}
            </Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Output (kW):</Text>
            <Text style={styles.value}>{data.applianceOutput || "Not specified"}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Fuel Type:</Text>
            <Text style={styles.value}>{data.fuelType || "Heating Oil (Kerosene)"}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Burner Make / Model:</Text>
            <Text style={styles.value}>
              {[data.burnerMake, data.burnerModel].filter(Boolean).join(" / ") || "Not specified"}
            </Text>
          </View>
        </View>

        {/* Tank & Pipework */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>3. Tank and Pipework</Text>
          <View style={styles.row}>
            <Text style={styles.label}>Tank Location:</Text>
            <Text style={styles.value}>{data.tankLocation || "Not specified"}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Tank Type:</Text>
            <Text style={styles.value}>{data.tankType || "Not specified"}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Tank Capacity (litres):</Text>
            <Text style={styles.value}>{data.tankCapacity || "Not specified"}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Pipework Material:</Text>
            <Text style={styles.value}>{data.pipeworkMaterial || "Not specified"}</Text>
          </View>
        </View>

        {/* Flue Details */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>4. Flue Details</Text>
          <View style={styles.row}>
            <Text style={styles.label}>Flue Type:</Text>
            <Text style={styles.value}>{data.flueType || "Not specified"}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Flue Size (mm):</Text>
            <Text style={styles.value}>{data.flueSize || "Not specified"}</Text>
          </View>
        </View>

        {/* Visual Inspection */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>5. Visual Inspection</Text>
          <View style={styles.tableHeader}>
            <Text style={[styles.tableHeaderText, { width: "50%" }]}>Item</Text>
            <Text style={[styles.tableHeaderText, { width: "50%" }]}>Condition / Notes</Text>
          </View>
          <View style={styles.tableRow}>
            <Text style={[styles.tableCell, { width: "50%" }]}>Oil Storage Tank</Text>
            <Text style={[styles.tableCell, { width: "50%" }]}>{visual.tankCondition || "Not inspected"}</Text>
          </View>
          <View style={styles.tableRow}>
            <Text style={[styles.tableCell, { width: "50%" }]}>Oil Supply Pipework</Text>
            <Text style={[styles.tableCell, { width: "50%" }]}>{visual.pipeworkCondition || "Not inspected"}</Text>
          </View>
          <View style={styles.tableRow}>
            <Text style={[styles.tableCell, { width: "50%" }]}>Appliance</Text>
            <Text style={[styles.tableCell, { width: "50%" }]}>{visual.applianceCondition || "Not inspected"}</Text>
          </View>
          <View style={styles.tableRow}>
            <Text style={[styles.tableCell, { width: "50%" }]}>Flue and Terminal</Text>
            <Text style={[styles.tableCell, { width: "50%" }]}>{visual.flueCondition || "Not inspected"}</Text>
          </View>
          <View style={styles.tableRow}>
            <Text style={[styles.tableCell, { width: "50%" }]}>Ventilation</Text>
            <Text style={[styles.tableCell, { width: "50%" }]}>{visual.ventilationAdequate || "Not inspected"}</Text>
          </View>
        </View>

        {/* Tests Completed */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>6. Tests Completed</Text>
          <View style={styles.tableHeader}>
            <Text style={[styles.tableHeaderText, { width: "50%" }]}>Test</Text>
            <Text style={[styles.tableHeaderText, { width: "50%" }]}>Result / Notes</Text>
          </View>
          <View style={styles.tableRow}>
            <Text style={[styles.tableCell, { width: "50%" }]}>Tightness Test</Text>
            <Text style={[styles.tableCell, { width: "50%" }]}>{tests.tightnessTest || "Not tested"}</Text>
          </View>
          <View style={styles.tableRow}>
            <Text style={[styles.tableCell, { width: "50%" }]}>Oil Pressure</Text>
            <Text style={[styles.tableCell, { width: "50%" }]}>{tests.oilPressure || "Not tested"}</Text>
          </View>
          <View style={styles.tableRow}>
            <Text style={[styles.tableCell, { width: "50%" }]}>Combustion Analysis</Text>
            <Text style={[styles.tableCell, { width: "50%" }]}>{tests.combustionAnalysis || "Not tested"}</Text>
          </View>
          <View style={styles.tableRow}>
            <Text style={[styles.tableCell, { width: "50%" }]}>Flue Gas Analysis</Text>
            <Text style={[styles.tableCell, { width: "50%" }]}>{tests.flueGasAnalysis || "Not tested"}</Text>
          </View>
          <View style={styles.tableRow}>
            <Text style={[styles.tableCell, { width: "50%" }]}>Safety Device Function</Text>
            <Text style={[styles.tableCell, { width: "50%" }]}>{tests.safetyDeviceFunction || "Not tested"}</Text>
          </View>
        </View>

        {/* Combustion Analysis Results */}
        {(combustion.co2 || combustion.co || combustion.efficiency || combustion.smokeNumber) && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>7. Combustion Analysis Results</Text>
            <View style={styles.tableHeader}>
              <Text style={[styles.tableHeaderText, { width: "25%" }]}>CO2 %</Text>
              <Text style={[styles.tableHeaderText, { width: "25%" }]}>CO ppm</Text>
              <Text style={[styles.tableHeaderText, { width: "25%" }]}>Efficiency %</Text>
              <Text style={[styles.tableHeaderText, { width: "25%" }]}>Smoke Number</Text>
            </View>
            <View style={styles.tableRow}>
              <Text style={[styles.tableCell, { width: "25%" }]}>{combustion.co2 || "-"}</Text>
              <Text style={[styles.tableCell, { width: "25%" }]}>{combustion.co || "-"}</Text>
              <Text style={[styles.tableCell, { width: "25%" }]}>{combustion.efficiency || "-"}</Text>
              <Text style={[styles.tableCell, { width: "25%" }]}>{combustion.smokeNumber || "-"}</Text>
            </View>
          </View>
        )}

        {/* Defects & Recommendations */}
        {data.defectsNoted && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>8. Defects Noted</Text>
            <Text style={styles.detail}>{data.defectsNoted}</Text>
          </View>
        )}

        {data.recommendations && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>9. Recommendations</Text>
            <Text style={styles.detail}>{data.recommendations}</Text>
          </View>
        )}

        {/* Declaration */}
        <View style={styles.declarationBox}>
          <Text style={styles.declarationTitle}>DECLARATION</Text>
          <Text style={styles.declarationText}>
            I confirm that this oil firing installation has been completed and tested in accordance with
            OFTEC Industry Standards and the requirements of the Oil Firing Technical Association.
            The installation is safe to operate and complies with the relevant regulations.
          </Text>
        </View>

        {/* Engineer Declaration */}
        <View style={styles.signatureSection}>
          <Text style={styles.sectionTitle}>Engineer Declaration</Text>
          {certificate.engineerName && (
            <View style={styles.signatureRow}>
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
            {business.name} · OFTEC Registered
          </Text>
          <Text style={styles.footerText}>{certificate.certificateNumber}</Text>
        </View>
      </Page>
    </Document>
  );
}
