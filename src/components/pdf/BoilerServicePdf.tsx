import { Document, Page, Text, View, StyleSheet } from "@react-pdf/renderer";
import type { CertificateDto } from "@/server/certificates";
import type { CertificatePdfBusinessInfo } from "./CertificatePdf";

// ---------------------------------------------------------------------------
// Boiler Service Record — Annual boiler maintenance record
// ---------------------------------------------------------------------------

export interface BoilerServicePdfProps {
  certificate: CertificateDto;
  business: CertificatePdfBusinessInfo;
}

interface DataJson {
  boilerMake?: string;
  boilerModel?: string;
  boilerType?: string;
  boilerLocation?: string;
  gsisNumber?: string;
  installationDate?: string;
  lastServiceDate?: string;
  flueType?: string;
  flueCondition?: string;
  combustionReadings?: {
    workingPressure?: string;
    standingPressure?: string;
    combustionEfficiency?: string;
    co2Reading?: string;
    coReading?: string;
    flueFlowRate?: string;
    stackTemperature?: string;
  };
  burnerCondition?: string;
  heatExchangerCondition?: string;
  condensateTrap?: string;
  sealsCondition?: string;
  ventilationAdequate?: string;
  safetyDevicesOperational?: string;
  overallCondition?: string;
  defectsFound?: string;
  recommendations?: string;
  serviceType?: string;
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
    borderBottomColor: "#d97706",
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
    color: "#d97706",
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
    color: "#d97706",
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
    color: "#d97706",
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
  readingsBox: {
    borderWidth: 1,
    borderColor: "#d1d5db",
    borderRadius: 4,
    padding: 8,
    marginBottom: 10,
    backgroundColor: "#fffbeb",
  },
  readingsTitle: {
    fontSize: 8,
    fontWeight: "bold",
    color: "#92400e",
    marginBottom: 4,
  },
  outcomeBox: {
    borderWidth: 1,
    borderColor: "#d97706",
    borderRadius: 4,
    padding: 8,
    marginBottom: 10,
    backgroundColor: "#fffbeb",
  },
  outcomeLabel: {
    fontSize: 9,
    fontWeight: "bold",
    color: "#d97706",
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

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function BoilerServicePdf({ certificate, business }: BoilerServicePdfProps) {
  const data = (certificate.dataJson || {}) as DataJson;
  const readings = data.combustionReadings || {};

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
        <Text style={styles.title}>BOILER SERVICE RECORD</Text>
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

        {/* Boiler Details */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>2. Boiler Details</Text>
          <View style={styles.row}>
            <Text style={styles.label}>Make:</Text>
            <Text style={styles.value}>{data.boilerMake || "Not recorded"}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Model:</Text>
            <Text style={styles.value}>{data.boilerModel || "Not recorded"}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Type:</Text>
            <Text style={styles.value}>{data.boilerType || "Not recorded"}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Location:</Text>
            <Text style={styles.value}>{data.boilerLocation || "Not recorded"}</Text>
          </View>
          {data.gsisNumber && (
            <View style={styles.row}>
              <Text style={styles.label}>GC Number:</Text>
              <Text style={styles.value}>{data.gsisNumber}</Text>
            </View>
          )}
          {data.installationDate && (
            <View style={styles.row}>
              <Text style={styles.label}>Installation Date:</Text>
              <Text style={styles.value}>{formatDate(data.installationDate)}</Text>
            </View>
          )}
          <View style={styles.row}>
            <Text style={styles.label}>Flue Type:</Text>
            <Text style={styles.value}>{data.flueType || "Not recorded"}</Text>
          </View>
        </View>

        {/* Engineer Details */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>3. Service Details</Text>
          <View style={styles.row}>
            <Text style={styles.label}>Engineer:</Text>
            <Text style={styles.value}>{certificate.engineerName || "Not yet signed"}</Text>
          </View>
          {certificate.engineerRegNumber && (
            <View style={styles.row}>
              <Text style={styles.label}>Gas Safe Registration:</Text>
              <Text style={styles.value}>{certificate.engineerRegNumber}</Text>
            </View>
          )}
          <View style={styles.row}>
            <Text style={styles.label}>Service Date:</Text>
            <Text style={styles.value}>{formatDate(certificate.inspectionDate)}</Text>
          </View>
          {certificate.validUntil && (
            <View style={styles.row}>
              <Text style={styles.label}>Next Service Due:</Text>
              <Text style={styles.value}>{formatDate(certificate.validUntil)}</Text>
            </View>
          )}
          {data.serviceType && (
            <View style={styles.row}>
              <Text style={styles.label}>Service Type:</Text>
              <Text style={styles.value}>{data.serviceType}</Text>
            </View>
          )}
        </View>

        {/* Combustion Readings */}
        {(readings.workingPressure || readings.combustionEfficiency || readings.co2Reading) && (
          <View style={styles.readingsBox}>
            <Text style={styles.readingsTitle}>Combustion Analysis Readings</Text>
            <View style={styles.row}>
              <Text style={styles.label}>Working Pressure:</Text>
              <Text style={styles.value}>{readings.workingPressure || "N/A"}</Text>
            </View>
            {readings.standingPressure && (
              <View style={styles.row}>
                <Text style={styles.label}>Standing Pressure:</Text>
                <Text style={styles.value}>{readings.standingPressure}</Text>
              </View>
            )}
            {readings.combustionEfficiency && (
              <View style={styles.row}>
                <Text style={styles.label}>Combustion Efficiency:</Text>
                <Text style={styles.value}>{readings.combustionEfficiency}</Text>
              </View>
            )}
            {readings.co2Reading && (
              <View style={styles.row}>
                <Text style={styles.label}>CO2 Reading:</Text>
                <Text style={styles.value}>{readings.co2Reading}</Text>
              </View>
            )}
            {readings.coReading && (
              <View style={styles.row}>
                <Text style={styles.label}>CO Reading:</Text>
                <Text style={styles.value}>{readings.coReading}</Text>
              </View>
            )}
            {readings.flueFlowRate && (
              <View style={styles.row}>
                <Text style={styles.label}>Flue Flow Rate:</Text>
                <Text style={styles.value}>{readings.flueFlowRate}</Text>
              </View>
            )}
            {readings.stackTemperature && (
              <View style={styles.row}>
                <Text style={styles.label}>Stack Temperature:</Text>
                <Text style={styles.value}>{readings.stackTemperature}</Text>
              </View>
            )}
          </View>
        )}

        {/* Component Condition */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>4. Component Condition</Text>
          <View style={styles.row}>
            <Text style={styles.label}>Burner Condition:</Text>
            <Text style={styles.value}>{data.burnerCondition || "Not recorded"}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Heat Exchanger:</Text>
            <Text style={styles.value}>{data.heatExchangerCondition || "Not recorded"}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Condensate Trap:</Text>
            <Text style={styles.value}>{data.condensateTrap || "Not recorded"}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Seals:</Text>
            <Text style={styles.value}>{data.sealsCondition || "Not recorded"}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Flue Condition:</Text>
            <Text style={styles.value}>{data.flueCondition || "Not recorded"}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Ventilation Adequate:</Text>
            <Text style={styles.value}>{data.ventilationAdequate || "Not recorded"}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Safety Devices:</Text>
            <Text style={styles.value}>{data.safetyDevicesOperational || "Not recorded"}</Text>
          </View>
        </View>

        {/* Overall Outcome */}
        <View style={styles.outcomeBox}>
          <Text style={styles.outcomeLabel}>OVERALL CONDITION</Text>
          <Text style={styles.outcomeText}>
            {data.overallCondition || "Boiler has been serviced and is in satisfactory condition."}
          </Text>
        </View>

        {/* Defects / Recommendations */}
        {data.defectsFound && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>5. Defects Found</Text>
            <Text style={styles.detail}>{data.defectsFound}</Text>
          </View>
        )}
        {data.recommendations && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>6. Recommendations</Text>
            <Text style={styles.detail}>{data.recommendations}</Text>
          </View>
        )}

        {/* Engineer Declaration */}
        <View style={styles.signatureSection}>
          <Text style={styles.sectionTitle}>Engineer Declaration</Text>
          <Text style={styles.detail}>
            I have carried out a service of the above boiler in accordance with the
            manufacturer&apos;s instructions and current gas safety standards.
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
            {business.name} · Gas Safe: {business.gasSafeRegistrationNumber || "N/A"}
          </Text>
          <Text style={styles.footerText}>{certificate.certificateNumber}</Text>
        </View>
      </Page>
    </Document>
  );
}
