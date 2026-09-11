import { Document, Page, Text, View, StyleSheet } from "@react-pdf/renderer";
import type { CertificateDto } from "@/server/certificates";

// ---------------------------------------------------------------------------
// Base certificate PDF layout — shared across all certificate types
// ---------------------------------------------------------------------------

export interface CertificatePdfBusinessInfo {
  name: string;
  contactName?: string | null;
  addressLine1?: string | null;
  addressLine2?: string | null;
  city?: string | null;
  county?: string | null;
  postcode?: string | null;
  phone?: string | null;
  email?: string | null;
  registrationNo?: string | null;
  gasSafeRegistrationNumber?: string | null;
  niceicRegistrationNumber?: string | null;
  ecaRegistrationNumber?: string | null;
  logoDataUri?: string | null;
}

export interface CertificatePdfProps {
  certificate: CertificateDto;
  business: CertificatePdfBusinessInfo;
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const styles = StyleSheet.create({
  page: {
    padding: 36,
    fontSize: 10,
    color: "#1e293b",
    fontFamily: "Helvetica",
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 20,
    borderBottomWidth: 2,
    borderBottomColor: "#059669",
    paddingBottom: 12,
  },
  headerLeft: {
    flex: 1,
  },
  headerRight: {
    alignItems: "flex-end",
  },
  businessName: {
    fontSize: 16,
    fontWeight: "bold",
    color: "#059669",
    marginBottom: 4,
  },
  businessDetail: {
    fontSize: 8,
    color: "#64748b",
    marginBottom: 2,
  },
  certTitle: {
    fontSize: 18,
    fontWeight: "bold",
    textAlign: "center",
    marginBottom: 4,
    color: "#059669",
  },
  certNumber: {
    fontSize: 11,
    textAlign: "center",
    color: "#64748b",
    marginBottom: 16,
  },
  section: {
    marginBottom: 14,
  },
  sectionTitle: {
    fontSize: 11,
    fontWeight: "bold",
    color: "#059669",
    marginBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: "#d1d5db",
    paddingBottom: 4,
  },
  row: {
    flexDirection: "row",
    marginBottom: 4,
  },
  label: {
    width: 130,
    fontSize: 9,
    color: "#64748b",
  },
  value: {
    flex: 1,
    fontSize: 9,
    color: "#1e293b",
  },
  addressBlock: {
    marginBottom: 4,
  },
  addressLine: {
    fontSize: 9,
    color: "#1e293b",
    marginBottom: 2,
  },
  table: {
    marginBottom: 12,
  },
  tableHeader: {
    flexDirection: "row",
    backgroundColor: "#f1f5f9",
    borderBottomWidth: 1,
    borderBottomColor: "#d1d5db",
    paddingVertical: 4,
    paddingHorizontal: 6,
  },
  tableHeaderText: {
    fontSize: 8,
    fontWeight: "bold",
    color: "#475569",
  },
  tableRow: {
    flexDirection: "row",
    borderBottomWidth: 0.5,
    borderBottomColor: "#e2e8f0",
    paddingVertical: 4,
    paddingHorizontal: 6,
  },
  tableCell: {
    fontSize: 8,
    color: "#1e293b",
  },
  outcomeBox: {
    borderWidth: 1,
    borderColor: "#059669",
    borderRadius: 4,
    padding: 10,
    marginBottom: 12,
    backgroundColor: "#f0fdf4",
  },
  outcomeLabel: {
    fontSize: 9,
    fontWeight: "bold",
    color: "#059669",
    marginBottom: 4,
  },
  outcomeText: {
    fontSize: 9,
    color: "#1e293b",
  },
  signatureSection: {
    marginTop: 20,
    borderTopWidth: 1,
    borderTopColor: "#d1d5db",
    paddingTop: 12,
  },
  signatureRow: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  signatureBlock: {
    width: "45%",
  },
  signatureLabel: {
    fontSize: 8,
    color: "#64748b",
    marginBottom: 4,
  },
  signatureLine: {
    borderBottomWidth: 1,
    borderBottomColor: "#94a3b8",
    marginBottom: 4,
    paddingBottom: 20,
  },
  signatureValue: {
    fontSize: 9,
    color: "#1e293b",
    fontStyle: "italic",
  },
  footer: {
    position: "absolute",
    bottom: 24,
    left: 36,
    right: 36,
    flexDirection: "row",
    justifyContent: "space-between",
    borderTopWidth: 0.5,
    borderTopColor: "#d1d5db",
    paddingTop: 8,
  },
  footerText: {
    fontSize: 7,
    color: "#94a3b8",
  },
  warningBox: {
    borderWidth: 1,
    borderColor: "#dc2626",
    borderRadius: 4,
    padding: 10,
    marginBottom: 12,
    backgroundColor: "#fef2f2",
  },
  warningText: {
    fontSize: 9,
    color: "#dc2626",
    fontWeight: "bold",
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

function AddressBlock({ line1, line2, city, postcode }: {
  line1?: string | null;
  line2?: string | null;
  city?: string | null;
  postcode?: string | null;
}) {
  if (!line1 && !line2 && !city && !postcode) {
    return <Text style={styles.addressLine}>Not specified</Text>;
  }
  return (
    <View style={styles.addressBlock}>
      {line1 && <Text style={styles.addressLine}>{line1}</Text>}
      {line2 && <Text style={styles.addressLine}>{line2}</Text>}
      {city && <Text style={styles.addressLine}>{city}</Text>}
      {postcode && <Text style={styles.addressLine}>{postcode}</Text>}
    </View>
  );
}

// ---------------------------------------------------------------------------
// Main PDF Component
// ---------------------------------------------------------------------------

export function CertificatePdf({ certificate, business }: CertificatePdfProps) {
  const certTitle = getCertTitle(certificate.certificateType);

  return (
    <Document>
      <Page size="A4" style={styles.page}>
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <Text style={styles.businessName}>{business.name}</Text>
            {business.contactName && (
              <Text style={styles.businessDetail}>{business.contactName}</Text>
            )}
            {business.addressLine1 && (
              <Text style={styles.businessDetail}>{business.addressLine1}</Text>
            )}
            {(business.city || business.postcode) && (
              <Text style={styles.businessDetail}>
                {[business.city, business.postcode].filter(Boolean).join(", ")}
              </Text>
            )}
            {business.phone && <Text style={styles.businessDetail}>Tel: {business.phone}</Text>}
            {business.email && <Text style={styles.businessDetail}>{business.email}</Text>}
          </View>
          <View style={styles.headerRight}>
            {business.gasSafeRegistrationNumber && (
              <Text style={styles.businessDetail}>Gas Safe: {business.gasSafeRegistrationNumber}</Text>
            )}
            {business.niceicRegistrationNumber && (
              <Text style={styles.businessDetail}>NICEIC: {business.niceicRegistrationNumber}</Text>
            )}
            {business.ecaRegistrationNumber && (
              <Text style={styles.businessDetail}>ECA: {business.ecaRegistrationNumber}</Text>
            )}
            {business.registrationNo && (
              <Text style={styles.businessDetail}>Reg: {business.registrationNo}</Text>
            )}
          </View>
        </View>

        {/* Certificate Title */}
        <Text style={styles.certTitle}>{certTitle}</Text>
        <Text style={styles.certNumber}>{certificate.certificateNumber}</Text>

        {/* Property Address */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Property Address</Text>
          <AddressBlock
            line1={certificate.propertyAddressLine1}
            line2={certificate.propertyAddressLine2}
            city={certificate.propertyCity}
            postcode={certificate.propertyPostcode}
          />
        </View>

        {/* Certificate Details */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Certificate Details</Text>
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
          {certificate.customLabel && (
            <View style={styles.row}>
              <Text style={styles.label}>Description:</Text>
              <Text style={styles.value}>{certificate.customLabel}</Text>
            </View>
          )}
        </View>

        {/* Engineer Sign-off */}
        {certificate.engineerName && (
          <View style={styles.signatureSection}>
            <Text style={styles.sectionTitle}>Engineer Declaration</Text>
            <View style={styles.row}>
              <Text style={styles.label}>Engineer Name:</Text>
              <Text style={styles.value}>{certificate.engineerName}</Text>
            </View>
            {certificate.engineerRegNumber && (
              <View style={styles.row}>
                <Text style={styles.label}>Registration No:</Text>
                <Text style={styles.value}>{certificate.engineerRegNumber}</Text>
              </View>
            )}
            {certificate.engineerSignedAt && (
              <View style={styles.row}>
                <Text style={styles.label}>Date Signed:</Text>
                <Text style={styles.value}>{formatDate(certificate.engineerSignedAt)}</Text>
              </View>
            )}
          </View>
        )}

        {/* Footer */}
        <View style={styles.footer}>
          <Text style={styles.footerText}>
            Generated by {business.name} · {business.email || ""}
          </Text>
          <Text style={styles.footerText}>{certificate.certificateNumber}</Text>
        </View>
      </Page>
    </Document>
  );
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function getCertTitle(type: string): string {
  const titles: Record<string, string> = {
    CP12: "Gas Safety Certificate",
    CP14: "Gas Warning Notice",
    EICR: "Electrical Installation Condition Report",
    MINOR_WORKS: "Minor Works Electrical Certificate",
    EIC: "Electrical Installation Certificate",
    PAT: "Portable Appliance Testing Certificate",
    BOILER_INSTALL: "Boiler Installation Certificate",
    BOILER_SERVICE: "Boiler Service Record",
    LEGIONELLA: "Legionella Risk Assessment",
    FIRE_ALARM: "Fire Alarm Installation Certificate",
    EMERGENCY_LIGHT: "Emergency Lighting Completion Certificate",
    FIRE_RISK: "Fire Risk Assessment",
    COMMERCIAL_GAS: "Commercial Catering Gas Inspection",
    EV_CHARGER: "EV Charger Installation Certificate",
    SOLAR_PV: "Solar PV Installation Certificate",
    RISK_ASSESSMENT: "Risk Assessment",
    METHOD_STATEMENT: "Method Statement",
    ASBESTOS: "Asbestos Management Certificate",
    PASMA: "PASMA Certificate",
    IPAF: "IPAF Certificate",
    CSCS: "CSCS Card",
    WATER_REGS: "Water Regulations Certificate",
    F_GAS: "F-Gas Certificate",
    MCS: "MCS Installation Certificate",
    EPC: "Energy Performance Certificate",
    UPLOAD: "Certificate",
  };
  return titles[type] ?? "Certificate";
}
