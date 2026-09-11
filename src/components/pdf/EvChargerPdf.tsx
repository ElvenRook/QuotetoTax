import { Document, Page, Text, View, StyleSheet } from "@react-pdf/renderer";
import type { CertificateDto } from "@/server/certificates";
import type { CertificatePdfBusinessInfo } from "./CertificatePdf";

// ---------------------------------------------------------------------------
// EV Charger Installation Certificate (EVEIC)
// ---------------------------------------------------------------------------

export interface EvChargerPdfProps {
  certificate: CertificateDto;
  business: CertificatePdfBusinessInfo;
}

interface DataJson {
  chargerMake?: string;
  chargerModel?: string;
  chargerSerial?: string;
  chargerRating?: string;
  chargerType?: string;
  installationType?: string;
  supplyType?: string;
  supplyVoltage?: string;
  supplyCurrent?: string;
  protectiveDevice?: string;
  cableSize?: string;
  cableType?: string;
  earthingArrangement?: string;
  rcdProtection?: string;
  rcdType?: string;
  rcdRating?: string;
  maxDemand?: string;
  diversity?: string;
  segregationFromLs?: string;
  cableRouting?: string;
  ventilationAdequate?: string;
  labellingComplete?: string;
  overallResult?: string;
  defectsFound?: string;
  recommendations?: string;
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const styles = StyleSheet.create({
  page: { padding: 30, fontSize: 9, color: "#1e293b", fontFamily: "Helvetica" },
  header: { flexDirection: "row", justifyContent: "space-between", borderBottomWidth: 2, borderBottomColor: "#2563eb", paddingBottom: 10, marginBottom: 14 },
  headerLeft: { flex: 1 },
  headerRight: { alignItems: "flex-end" },
  businessName: { fontSize: 14, fontWeight: "bold", color: "#2563eb", marginBottom: 3 },
  detail: { fontSize: 7, color: "#64748b", marginBottom: 1 },
  title: { fontSize: 15, fontWeight: "bold", textAlign: "center", color: "#2563eb", marginBottom: 2 },
  subtitle: { fontSize: 10, textAlign: "center", color: "#64748b", marginBottom: 12 },
  section: { marginBottom: 10 },
  sectionTitle: { fontSize: 10, fontWeight: "bold", color: "#2563eb", marginBottom: 6, borderBottomWidth: 0.5, borderBottomColor: "#e2e8f0", paddingBottom: 3 },
  row: { flexDirection: "row", marginBottom: 3 },
  label: { width: 140, fontSize: 8, color: "#64748b" },
  value: { flex: 1, fontSize: 8, color: "#1e293b" },
  outcomeBox: { borderWidth: 1, borderColor: "#2563eb", borderRadius: 4, padding: 8, marginBottom: 10, backgroundColor: "#eff6ff" },
  outcomeLabel: { fontSize: 9, fontWeight: "bold", color: "#2563eb", marginBottom: 3 },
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

export function EvChargerPdf({ certificate, business }: EvChargerPdfProps) {
  const data = (certificate.dataJson || {}) as DataJson;

  return (
    <Document>
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <Text style={styles.businessName}>{business.name}</Text>
            {business.niceicRegistrationNumber && <Text style={styles.detail}>NICEIC: {business.niceicRegistrationNumber}</Text>}
            {business.ecaRegistrationNumber && <Text style={styles.detail}>ECA: {business.ecaRegistrationNumber}</Text>}
            {business.phone && <Text style={styles.detail}>Tel: {business.phone}</Text>}
            {business.email && <Text style={styles.detail}>{business.email}</Text>}
          </View>
          <View style={styles.headerRight}>
            {business.registrationNo && <Text style={styles.detail}>Reg: {business.registrationNo}</Text>}
          </View>
        </View>

        <Text style={styles.title}>EV CHARGER INSTALLATION CERTIFICATE</Text>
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
          <Text style={styles.sectionTitle}>2. Charger Details</Text>
          <View style={styles.row}><Text style={styles.label}>Make:</Text><Text style={styles.value}>{data.chargerMake || "Not recorded"}</Text></View>
          <View style={styles.row}><Text style={styles.label}>Model:</Text><Text style={styles.value}>{data.chargerModel || "Not recorded"}</Text></View>
          <View style={styles.row}><Text style={styles.label}>Serial Number:</Text><Text style={styles.value}>{data.chargerSerial || "Not recorded"}</Text></View>
          <View style={styles.row}><Text style={styles.label}>Rating:</Text><Text style={styles.value}>{data.chargerRating || "Not recorded"}</Text></View>
          <View style={styles.row}><Text style={styles.label}>Type:</Text><Text style={styles.value}>{data.chargerType || "Not recorded"}</Text></View>
          <View style={styles.row}><Text style={styles.label}>Installation Type:</Text><Text style={styles.value}>{data.installationType || "Not recorded"}</Text></View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>3. Electrical Supply</Text>
          <View style={styles.row}><Text style={styles.label}>Supply Voltage:</Text><Text style={styles.value}>{data.supplyVoltage || "Not recorded"}</Text></View>
          <View style={styles.row}><Text style={styles.label}>Supply Current:</Text><Text style={styles.value}>{data.supplyCurrent || "Not recorded"}</Text></View>
          <View style={styles.row}><Text style={styles.label}>Protective Device:</Text><Text style={styles.value}>{data.protectiveDevice || "Not recorded"}</Text></View>
          <View style={styles.row}><Text style={styles.label}>Cable Size:</Text><Text style={styles.value}>{data.cableSize || "Not recorded"}</Text></View>
          <View style={styles.row}><Text style={styles.label}>Cable Type:</Text><Text style={styles.value}>{data.cableType || "Not recorded"}</Text></View>
          <View style={styles.row}><Text style={styles.label}>Earthing:</Text><Text style={styles.value}>{data.earthingArrangement || "Not recorded"}</Text></View>
          <View style={styles.row}><Text style={styles.label}>RCD Protection:</Text><Text style={styles.value}>{data.rcdProtection || "Not recorded"}</Text></View>
          {data.rcdType && <View style={styles.row}><Text style={styles.label}>RCD Type:</Text><Text style={styles.value}>{data.rcdType}</Text></View>}
          {data.rcdRating && <View style={styles.row}><Text style={styles.label}>RCD Rating:</Text><Text style={styles.value}>{data.rcdRating}</Text></View>}
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>4. Installation Checks</Text>
          <View style={styles.row}><Text style={styles.label}>Max Demand:</Text><Text style={styles.value}>{data.maxDemand || "Not recorded"}</Text></View>
          <View style={styles.row}><Text style={styles.label}>Diversity:</Text><Text style={styles.value}>{data.diversity || "Not recorded"}</Text></View>
          <View style={styles.row}><Text style={styles.label}>Segregation from Ls:</Text><Text style={styles.value}>{data.segregationFromLs || "Not recorded"}</Text></View>
          <View style={styles.row}><Text style={styles.label}>Cable Routing:</Text><Text style={styles.value}>{data.cableRouting || "Not recorded"}</Text></View>
          <View style={styles.row}><Text style={styles.label}>Ventilation:</Text><Text style={styles.value}>{data.ventilationAdequate || "Not recorded"}</Text></View>
          <View style={styles.row}><Text style={styles.label}>Labelling:</Text><Text style={styles.value}>{data.labellingComplete || "Not recorded"}</Text></View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>5. Inspector Details</Text>
          <View style={styles.row}><Text style={styles.label}>Name:</Text><Text style={styles.value}>{certificate.engineerName || "Not yet signed"}</Text></View>
          {certificate.engineerRegNumber && <View style={styles.row}><Text style={styles.label}>Registration No:</Text><Text style={styles.value}>{certificate.engineerRegNumber}</Text></View>}
          <View style={styles.row}><Text style={styles.label}>Inspection Date:</Text><Text style={styles.value}>{formatDate(certificate.inspectionDate)}</Text></View>
          {certificate.validUntil && <View style={styles.row}><Text style={styles.label}>Next Inspection Due:</Text><Text style={styles.value}>{formatDate(certificate.validUntil)}</Text></View>}
        </View>

        <View style={styles.outcomeBox}>
          <Text style={styles.outcomeLabel}>OVERALL RESULT</Text>
          <Text style={styles.outcomeText}>{data.overallResult || "EV charger installation completed and tested."}</Text>
        </View>

        <View style={styles.signatureSection}>
          <Text style={styles.sectionTitle}>Declaration</Text>
          <Text style={styles.detail}>I confirm that this EV charger installation has been carried out in accordance with BS 7671 and the IET guidelines for EV charging.</Text>
          {certificate.engineerName && (
            <View style={[styles.signatureRow, { marginTop: 10 }]}>
              <View style={styles.signatureBlock}><Text style={styles.signatureLabel}>Engineer Signature</Text><View style={styles.signatureLine} /><Text style={styles.detail}>{certificate.engineerName}</Text></View>
              <View style={styles.signatureBlock}><Text style={styles.signatureLabel}>Date</Text><View style={styles.signatureLine} /><Text style={styles.detail}>{certificate.engineerSignedAt ? formatDate(certificate.engineerSignedAt) : ""}</Text></View>
            </View>
          )}
        </View>

        <View style={styles.footer}>
          <Text style={styles.footerText}>{business.name} · {business.niceicRegistrationNumber || business.ecaRegistrationNumber || "N/A"}</Text>
          <Text style={styles.footerText}>{certificate.certificateNumber}</Text>
        </View>
      </Page>
    </Document>
  );
}
