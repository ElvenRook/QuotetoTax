import { Document, Page, Text, View, StyleSheet } from "@react-pdf/renderer";
import type { CertificateDto } from "@/server/certificates";
import type { CertificatePdfBusinessInfo } from "./CertificatePdf";

// ---------------------------------------------------------------------------
// Solar PV Installation Certificate
// ---------------------------------------------------------------------------

export interface SolarPvPdfProps {
  certificate: CertificateDto;
  business: CertificatePdfBusinessInfo;
}

interface DataJson {
  arrayMake?: string;
  arrayModel?: string;
  arrayCapacity?: string;
  arrayTilt?: string;
  arrayOrientation?: string;
  inverterMake?: string;
  inverterModel?: string;
  inverterRating?: string;
  inverterSerial?: string;
  installDate?: string;
  gridConnectionDate?: string;
  mcsNumber?: string;
  dnoReference?: string;
  supplyAuthorityNotified?: string;
  generationMeterInstalled?: string;
  earthingArrangement?: string;
  acConnectorType?: string;
  dcConnectorType?: string;
  cableSize?: string;
  protectionDevice?: string;
  labelingComplete?: string;
  isolationSwitch?: string;
  overallResult?: string;
  defectsFound?: string;
  recommendations?: string;
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const styles = StyleSheet.create({
  page: { padding: 30, fontSize: 9, color: "#1e293b", fontFamily: "Helvetica" },
  header: { flexDirection: "row", justifyContent: "space-between", borderBottomWidth: 2, borderBottomColor: "#16a34a", paddingBottom: 10, marginBottom: 14 },
  headerLeft: { flex: 1 },
  headerRight: { alignItems: "flex-end" },
  businessName: { fontSize: 14, fontWeight: "bold", color: "#16a34a", marginBottom: 3 },
  detail: { fontSize: 7, color: "#64748b", marginBottom: 1 },
  title: { fontSize: 15, fontWeight: "bold", textAlign: "center", color: "#16a34a", marginBottom: 2 },
  subtitle: { fontSize: 10, textAlign: "center", color: "#64748b", marginBottom: 12 },
  section: { marginBottom: 10 },
  sectionTitle: { fontSize: 10, fontWeight: "bold", color: "#16a34a", marginBottom: 6, borderBottomWidth: 0.5, borderBottomColor: "#e2e8f0", paddingBottom: 3 },
  row: { flexDirection: "row", marginBottom: 3 },
  label: { width: 140, fontSize: 8, color: "#64748b" },
  value: { flex: 1, fontSize: 8, color: "#1e293b" },
  outcomeBox: { borderWidth: 1, borderColor: "#16a34a", borderRadius: 4, padding: 8, marginBottom: 10, backgroundColor: "#f0fdf4" },
  outcomeLabel: { fontSize: 9, fontWeight: "bold", color: "#16a34a", marginBottom: 3 },
  outcomeText: { fontSize: 8, color: "#1e293b" },
  signatureSection: { marginTop: 14, borderTopWidth: 1, borderTopColor: "#d1d5db", paddingTop: 10 },
  signatureRow: { flexDirection: "row", justifyContent: "space-between" },
  signatureBlock: { width: "45%" },
  signatureLabel: { fontSize: 7, color: "#64748b", marginBottom: 3 },
  signatureLine: { borderBottomWidth: 1, borderBottomColor: "#94a3b8", marginBottom: 3, paddingBottom: 16 },
  footer: { position: "absolute", bottom: 20, left: 30, right: 30, flexDirection: "row", justifyContent: "space-between", borderTopWidth: 0.5, borderTopColor: "#d1d5db", paddingTop: 6 },
  footerText: { fontSize: 6, color: "#94a3b8" },
});

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
}

export function SolarPvPdf({ certificate, business }: SolarPvPdfProps) {
  const data = (certificate.dataJson || {}) as DataJson;

  return (
    <Document>
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <Text style={styles.businessName}>{business.name}</Text>
            {business.niceicRegistrationNumber && <Text style={styles.detail}>NICEIC: {business.niceicRegistrationNumber}</Text>}
            {business.phone && <Text style={styles.detail}>Tel: {business.phone}</Text>}
            {business.email && <Text style={styles.detail}>{business.email}</Text>}
          </View>
          <View style={styles.headerRight}>
            {business.registrationNo && <Text style={styles.detail}>Reg: {business.registrationNo}</Text>}
          </View>
        </View>

        <Text style={styles.title}>SOLAR PV INSTALLATION CERTIFICATE</Text>
        <Text style={styles.subtitle}>Certificate No: {certificate.certificateNumber}</Text>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>1. Property Details</Text>
          <View style={styles.row}>
            <Text style={styles.label}>Address:</Text>
            <Text style={styles.value}>
              {[certificate.propertyAddressLine1, certificate.propertyAddressLine2, certificate.propertyCity, certificate.propertyPostcode].filter(Boolean).join(", ") || "Not specified"}
            </Text>
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>2. PV Array Details</Text>
          <View style={styles.row}><Text style={styles.label}>Array Make:</Text><Text style={styles.value}>{data.arrayMake || "Not recorded"}</Text></View>
          <View style={styles.row}><Text style={styles.label}>Array Model:</Text><Text style={styles.value}>{data.arrayModel || "Not recorded"}</Text></View>
          <View style={styles.row}><Text style={styles.label}>Capacity (kWp):</Text><Text style={styles.value}>{data.arrayCapacity || "Not recorded"}</Text></View>
          <View style={styles.row}><Text style={styles.label}>Tilt:</Text><Text style={styles.value}>{data.arrayTilt || "Not recorded"}</Text></View>
          <View style={styles.row}><Text style={styles.label}>Orientation:</Text><Text style={styles.value}>{data.arrayOrientation || "Not recorded"}</Text></View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>3. Inverter Details</Text>
          <View style={styles.row}><Text style={styles.label}>Make:</Text><Text style={styles.value}>{data.inverterMake || "Not recorded"}</Text></View>
          <View style={styles.row}><Text style={styles.label}>Model:</Text><Text style={styles.value}>{data.inverterModel || "Not recorded"}</Text></View>
          <View style={styles.row}><Text style={styles.label}>Rating:</Text><Text style={styles.value}>{data.inverterRating || "Not recorded"}</Text></View>
          <View style={styles.row}><Text style={styles.label}>Serial:</Text><Text style={styles.value}>{data.inverterSerial || "Not recorded"}</Text></View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>4. Electrical Installation</Text>
          <View style={styles.row}><Text style={styles.label}>Earthing:</Text><Text style={styles.value}>{data.earthingArrangement || "Not recorded"}</Text></View>
          <View style={styles.row}><Text style={styles.label}>AC Connector:</Text><Text style={styles.value}>{data.acConnectorType || "Not recorded"}</Text></View>
          <View style={styles.row}><Text style={styles.label}>DC Connector:</Text><Text style={styles.value}>{data.dcConnectorType || "Not recorded"}</Text></View>
          <View style={styles.row}><Text style={styles.label}>Cable Size:</Text><Text style={styles.value}>{data.cableSize || "Not recorded"}</Text></View>
          <View style={styles.row}><Text style={styles.label}>Protection Device:</Text><Text style={styles.value}>{data.protectionDevice || "Not recorded"}</Text></View>
          <View style={styles.row}><Text style={styles.label}>Isolation Switch:</Text><Text style={styles.value}>{data.isolationSwitch || "Not recorded"}</Text></View>
          <View style={styles.row}><Text style={styles.label}>Labelling:</Text><Text style={styles.value}>{data.labelingComplete || "Not recorded"}</Text></View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>5. Grid Connection</Text>
          <View style={styles.row}><Text style={styles.label}>MCS Number:</Text><Text style={styles.value}>{data.mcsNumber || "Not recorded"}</Text></View>
          <View style={styles.row}><Text style={styles.label}>DNO Reference:</Text><Text style={styles.value}>{data.dnoReference || "Not recorded"}</Text></View>
          <View style={styles.row}><Text style={styles.label}>Supply Authority Notified:</Text><Text style={styles.value}>{data.supplyAuthorityNotified || "Not recorded"}</Text></View>
          <View style={styles.row}><Text style={styles.label}>Generation Meter:</Text><Text style={styles.value}>{data.generationMeterInstalled || "Not recorded"}</Text></View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>6. Inspector Details</Text>
          <View style={styles.row}><Text style={styles.label}>Name:</Text><Text style={styles.value}>{certificate.engineerName || "Not yet signed"}</Text></View>
          {certificate.engineerRegNumber && <View style={styles.row}><Text style={styles.label}>Registration No:</Text><Text style={styles.value}>{certificate.engineerRegNumber}</Text></View>}
          <View style={styles.row}><Text style={styles.label}>Inspection Date:</Text><Text style={styles.value}>{formatDate(certificate.inspectionDate)}</Text></View>
          {certificate.validUntil && <View style={styles.row}><Text style={styles.label}>Next Inspection Due:</Text><Text style={styles.value}>{formatDate(certificate.validUntil)}</Text></View>}
        </View>

        <View style={styles.outcomeBox}>
          <Text style={styles.outcomeLabel}>OVERALL RESULT</Text>
          <Text style={styles.outcomeText}>{data.overallResult || "Solar PV installation completed and commissioned."}</Text>
        </View>

        <View style={styles.signatureSection}>
          <Text style={styles.sectionTitle}>Declaration</Text>
          <Text style={styles.detail}>I confirm that this solar PV installation has been carried out in accordance with BS 7671 and MCS standards.</Text>
          {certificate.engineerName && (
            <View style={[styles.signatureRow, { marginTop: 10 }]}>
              <View style={styles.signatureBlock}><Text style={styles.signatureLabel}>Engineer Signature</Text><View style={styles.signatureLine} /><Text style={styles.detail}>{certificate.engineerName}</Text></View>
              <View style={styles.signatureBlock}><Text style={styles.signatureLabel}>Date</Text><View style={styles.signatureLine} /><Text style={styles.detail}>{certificate.engineerSignedAt ? formatDate(certificate.engineerSignedAt) : ""}</Text></View>
            </View>
          )}
        </View>

        <View style={styles.footer}>
          <Text style={styles.footerText}>{business.name} · {business.niceicRegistrationNumber || "N/A"}</Text>
          <Text style={styles.footerText}>{certificate.certificateNumber}</Text>
        </View>
      </Page>
    </Document>
  );
}
