import { Document, Page, Text, View, StyleSheet } from "@react-pdf/renderer";
import type { CertificateDto } from "@/server/certificates";
import type { CertificatePdfBusinessInfo } from "./CertificatePdf";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface CertificateLayoutProps {
  business: CertificatePdfBusinessInfo;
  certificate: CertificateDto;
  title: string;
  accentColor: string;
  registrationLabel?: string;
  registrationValue?: string;
  children: React.ReactNode;
  declarationText?: string;
  signatureLabel?: string;
}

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

function AddressBlock({
  line1,
  line2,
  city,
  postcode,
}: {
  line1?: string | null;
  line2?: string | null;
  city?: string | null;
  postcode?: string | null;
}) {
  const addr = [line1, line2, city, postcode].filter(Boolean).join(", ");
  return (
    <Text style={{ fontSize: 8, color: "#1e293b" }}>
      {addr || "Not specified"}
    </Text>
  );
}

// ---------------------------------------------------------------------------
// Theme generator
// ---------------------------------------------------------------------------

export function createCertificateStyles(accentColor: string) {
  return StyleSheet.create({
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
      borderBottomColor: accentColor,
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
      color: accentColor,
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
      color: accentColor,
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
      color: accentColor,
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
    outcomeBox: {
      borderWidth: 1,
      borderColor: accentColor,
      borderRadius: 4,
      padding: 8,
      marginBottom: 10,
      backgroundColor: "#f8fafc",
    },
    outcomeLabel: {
      fontSize: 8,
      fontWeight: "bold",
      color: accentColor,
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
    tableHeader: {
      flexDirection: "row",
      backgroundColor: "#f8fafc",
      borderBottomWidth: 1,
      borderBottomColor: "#e2e8f0",
      paddingVertical: 3,
      paddingHorizontal: 4,
    },
    tableHeaderText: {
      fontSize: 7,
      fontWeight: "bold",
      color: "#475569",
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
    footerText: {
      fontSize: 6,
      color: "#94a3b8",
    },
  });
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function CertificateLayout({
  business,
  certificate,
  title,
  accentColor,
  registrationLabel,
  registrationValue,
  children,
  declarationText,
  signatureLabel = "Engineer Signature",
}: CertificateLayoutProps) {
  const styles = createCertificateStyles(accentColor);

  return (
    <Document>
      <Page size="A4" style={styles.page}>
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <Text style={styles.businessName}>{business.name}</Text>
            {registrationLabel && registrationValue && (
              <Text style={styles.detail}>
                {registrationLabel}: {registrationValue}
              </Text>
            )}
            {business.phone && (
              <Text style={styles.detail}>Tel: {business.phone}</Text>
            )}
            {business.email && (
              <Text style={styles.detail}>{business.email}</Text>
            )}
          </View>
          <View style={styles.headerRight}>
            {business.registrationNo && (
              <Text style={styles.detail}>
                Company Reg: {business.registrationNo}
              </Text>
            )}
          </View>
        </View>

        {/* Title */}
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.subtitle}>
          Certificate No: {certificate.certificateNumber}
        </Text>

        {/* Property Details */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Property Details</Text>
          <View style={styles.row}>
            <Text style={styles.label}>Address:</Text>
            <Text style={styles.value}>
              <AddressBlock
                line1={certificate.propertyAddressLine1}
                line2={certificate.propertyAddressLine2}
                city={certificate.propertyCity}
                postcode={certificate.propertyPostcode}
              />
            </Text>
          </View>
        </View>

        {/* Engineer Details */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Engineer Details</Text>
          <View style={styles.row}>
            <Text style={styles.label}>Name:</Text>
            <Text style={styles.value}>
              {certificate.engineerName || "Not yet signed"}
            </Text>
          </View>
          {certificate.engineerRegNumber && (
            <View style={styles.row}>
              <Text style={styles.label}>Registration:</Text>
              <Text style={styles.value}>
                {certificate.engineerRegNumber}
              </Text>
            </View>
          )}
          <View style={styles.row}>
            <Text style={styles.label}>Inspection Date:</Text>
            <Text style={styles.value}>
              {formatDate(certificate.inspectionDate)}
            </Text>
          </View>
          {certificate.validUntil && (
            <View style={styles.row}>
              <Text style={styles.label}>Valid Until:</Text>
              <Text style={styles.value}>
                {formatDate(certificate.validUntil)}
              </Text>
            </View>
          )}
        </View>

        {/* Domain-specific content */}
        {children}

        {/* Signature section */}
        {declarationText && (
          <View style={styles.signatureSection}>
            <Text style={styles.sectionTitle}>Declaration</Text>
            <Text style={styles.detail}>{declarationText}</Text>
            {certificate.engineerName && (
              <View style={[styles.signatureRow, { marginTop: 10 }]}>
                <View style={styles.signatureBlock}>
                  <Text style={styles.signatureLabel}>{signatureLabel}</Text>
                  <View style={styles.signatureLine} />
                  <Text style={styles.detail}>
                    {certificate.engineerName}
                  </Text>
                </View>
                <View style={styles.signatureBlock}>
                  <Text style={styles.signatureLabel}>Date</Text>
                  <View style={styles.signatureLine} />
                  <Text style={styles.detail}>
                    {certificate.engineerSignedAt
                      ? formatDate(certificate.engineerSignedAt)
                      : ""}
                  </Text>
                </View>
              </View>
            )}
          </View>
        )}

        {/* Footer */}
        <View style={styles.footer}>
          <Text style={styles.footerText}>
            {business.name}
            {registrationLabel && registrationValue
              ? ` · ${registrationLabel}: ${registrationValue}`
              : ""}
          </Text>
          <Text style={styles.footerText}>
            {certificate.certificateNumber}
          </Text>
        </View>
      </Page>
    </Document>
  );
}
