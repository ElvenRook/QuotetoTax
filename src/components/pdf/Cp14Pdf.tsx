import { Document, Page, Text, View, StyleSheet } from "@react-pdf/renderer";
import type { CertificateDto } from "@/server/certificates";
import type { CertificatePdfBusinessInfo } from "./CertificatePdf";

// ---------------------------------------------------------------------------
// CP14 — Gas Warning Notice (Immediate Danger)
// ---------------------------------------------------------------------------

export interface Cp14PdfProps {
  certificate: CertificateDto;
  business: CertificatePdfBusinessInfo;
}

interface DataJson {
  applianceLocation?: string;
  applianceType?: string;
  applianceMake?: string;
  applianceModel?: string;
  natureOfDanger?: string;
  actionTaken?: string;
  isEarthed?: boolean;
  hasSafetyDevice?: boolean;
  gasSupplyDisconnected?: boolean;
  warningIssuedTo?: string;
  warningIssuedByName?: string;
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
    borderBottomWidth: 3,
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
    fontSize: 18,
    fontWeight: "bold",
    textAlign: "center",
    color: "#dc2626",
    marginBottom: 4,
    textTransform: "uppercase",
  },
  subtitle: {
    fontSize: 10,
    textAlign: "center",
    color: "#64748b",
    marginBottom: 12,
  },
  dangerBanner: {
    backgroundColor: "#dc2626",
    padding: 10,
    marginBottom: 14,
    borderRadius: 4,
  },
  dangerText: {
    fontSize: 12,
    fontWeight: "bold",
    color: "#ffffff",
    textAlign: "center",
  },
  section: {
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 10,
    fontWeight: "bold",
    color: "#dc2626",
    marginBottom: 6,
    borderBottomWidth: 0.5,
    borderBottomColor: "#fca5a5",
    paddingBottom: 3,
  },
  row: {
    flexDirection: "row",
    marginBottom: 4,
  },
  label: {
    width: 140,
    fontSize: 8,
    color: "#64748b",
  },
  value: {
    flex: 1,
    fontSize: 8,
    color: "#1e293b",
  },
  dangerBox: {
    borderWidth: 2,
    borderColor: "#dc2626",
    borderRadius: 4,
    padding: 12,
    marginBottom: 14,
    backgroundColor: "#fef2f2",
  },
  dangerLabel: {
    fontSize: 10,
    fontWeight: "bold",
    color: "#dc2626",
    marginBottom: 6,
    textTransform: "uppercase",
  },
  dangerDesc: {
    fontSize: 9,
    color: "#991b1b",
    lineHeight: 1.4,
  },
  actionBox: {
    borderWidth: 1,
    borderColor: "#f59e0b",
    borderRadius: 4,
    padding: 10,
    marginBottom: 12,
    backgroundColor: "#fffbeb",
  },
  actionLabel: {
    fontSize: 9,
    fontWeight: "bold",
    color: "#b45309",
    marginBottom: 4,
  },
  actionText: {
    fontSize: 8,
    color: "#92400e",
  },
  checkboxRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 4,
  },
  checkbox: {
    width: 10,
    height: 10,
    borderWidth: 1,
    borderColor: "#94a3b8",
    borderRadius: 2,
    marginRight: 6,
    backgroundColor: "#f8fafc",
  },
  checkboxChecked: {
    width: 10,
    height: 10,
    borderWidth: 1,
    borderColor: "#dc2626",
    borderRadius: 2,
    marginRight: 6,
    backgroundColor: "#fecaca",
  },
  checkboxLabel: {
    fontSize: 8,
    color: "#1e293b",
  },
  signatureSection: {
    marginTop: 16,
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
  warningFooter: {
    position: "absolute",
    bottom: 36,
    left: 30,
    right: 30,
    backgroundColor: "#dc2626",
    padding: 8,
    borderRadius: 4,
    marginBottom: 10,
  },
  warningFooterText: {
    fontSize: 8,
    color: "#ffffff",
    textAlign: "center",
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

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function Cp14Pdf({ certificate, business }: Cp14PdfProps) {
  const data = (certificate.dataJson || {}) as DataJson;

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
        <Text style={styles.title}>WARNING NOTICE</Text>
        <Text style={styles.subtitle}>Certificate No: {certificate.certificateNumber}</Text>

        {/* Danger Banner */}
        <View style={styles.dangerBanner}>
          <Text style={styles.dangerText}>
            DO NOT USE THIS APPLIANCE — IMMEDIATE ACTION REQUIRED
          </Text>
        </View>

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

        {/* Appliance Details */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>2. Appliance Details</Text>
          <View style={styles.row}>
            <Text style={styles.label}>Location:</Text>
            <Text style={styles.value}>{data.applianceLocation || "Not specified"}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Type:</Text>
            <Text style={styles.value}>{data.applianceType || "Not specified"}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Make:</Text>
            <Text style={styles.value}>{data.applianceMake || "Not specified"}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Model:</Text>
            <Text style={styles.value}>{data.applianceModel || "Not specified"}</Text>
          </View>
        </View>

        {/* Nature of Danger */}
        <View style={styles.dangerBox}>
          <Text style={styles.dangerLabel}>3. Nature of Danger</Text>
          <Text style={styles.dangerDesc}>
            {data.natureOfDanger || "Dangerous gas appliance — risk of gas leak, fire, explosion, or carbon monoxide poisoning."}
          </Text>
        </View>

        {/* Checks Performed */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>4. Checks Performed</Text>
          <View style={styles.checkboxRow}>
            <View style={data.isEarthed ? styles.checkboxChecked : styles.checkbox} />
            <Text style={styles.checkboxLabel}>Installation is earthed</Text>
          </View>
          <View style={styles.checkboxRow}>
            <View style={data.hasSafetyDevice ? styles.checkboxChecked : styles.checkbox} />
            <Text style={styles.checkboxLabel}>Safety device present and functioning</Text>
          </View>
          <View style={styles.checkboxRow}>
            <View style={data.gasSupplyDisconnected ? styles.checkboxChecked : styles.checkbox} />
            <Text style={styles.checkboxLabel}>Gas supply disconnected / isolated</Text>
          </View>
        </View>

        {/* Action Taken */}
        <View style={styles.actionBox}>
          <Text style={styles.actionLabel}>5. Action Taken</Text>
          <Text style={styles.actionText}>
            {data.actionTaken || "Immediate danger warning issued. Gas supply isolated pending repair or replacement."}
          </Text>
        </View>

        {/* Warning Issued To */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>6. Warning Issued To</Text>
          <View style={styles.row}>
            <Text style={styles.label}>Name:</Text>
            <Text style={styles.value}>{data.warningIssuedTo || "Tenant / Occupier"}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Date of Issue:</Text>
            <Text style={styles.value}>{formatDate(certificate.inspectionDate)}</Text>
          </View>
        </View>

        {/* Engineer Declaration */}
        <View style={styles.signatureSection}>
          <Text style={styles.sectionTitle}>Engineer Declaration</Text>
          <Text style={styles.detail}>
            I certify that I have issued this warning notice in accordance with the Gas Safety
            (Installation and Use) Regulations 1998. The appliance has been found to be dangerous
            and must not be used until repaired or replaced by a Gas Safe registered engineer.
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
                <Text style={styles.detail}>{formatDate(certificate.inspectionDate)}</Text>
              </View>
            </View>
          )}
        </View>

        {/* Warning Footer */}
        <View style={styles.warningFooter}>
          <Text style={styles.warningFooterText}>
            THIS WARNING MUST NOT BE REMOVED UNTIL THE APPLIANCE HAS BEEN MADE SAFE
          </Text>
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
