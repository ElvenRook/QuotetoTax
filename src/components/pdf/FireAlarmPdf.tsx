import { Document, Page, Text, View, StyleSheet } from "@react-pdf/renderer";
import type { CertificateDto } from "@/server/certificates";
import type { CertificatePdfBusinessInfo } from "./CertificatePdf";

// ---------------------------------------------------------------------------
// Fire Alarm Installation Certificate
// ---------------------------------------------------------------------------

export interface FireAlarmPdfProps {
  certificate: CertificateDto;
  business: CertificatePdfBusinessInfo;
}

interface Detector {
  location: string;
  type: string;
  zone: string;
  manufacturer: string;
  model: string;
  installedDate: string;
  lastTested: string;
  testResult: string;
  notes: string;
}

interface DataJson {
  systemType?: string;
  panelMake?: string;
  panelModel?: string;
  panelLocation?: string;
  detectors?: Detector[];
  soundersOperational?: string;
  callPointsTested?: string;
  panelIndicatorsOk?: string;
  batteryBackup?: string;
  causeAndEffect?: string;
  overallResult?: string;
  defectsFound?: string;
  recommendations?: string;
  bsStandard?: string;
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const styles = StyleSheet.create({
  page: { padding: 30, fontSize: 9, color: "#1e293b", fontFamily: "Helvetica" },
  header: { flexDirection: "row", justifyContent: "space-between", borderBottomWidth: 2, borderBottomColor: "#dc2626", paddingBottom: 10, marginBottom: 14 },
  headerLeft: { flex: 1 },
  headerRight: { alignItems: "flex-end" },
  businessName: { fontSize: 14, fontWeight: "bold", color: "#dc2626", marginBottom: 3 },
  detail: { fontSize: 7, color: "#64748b", marginBottom: 1 },
  title: { fontSize: 15, fontWeight: "bold", textAlign: "center", color: "#dc2626", marginBottom: 2 },
  subtitle: { fontSize: 10, textAlign: "center", color: "#64748b", marginBottom: 12 },
  section: { marginBottom: 10 },
  sectionTitle: { fontSize: 10, fontWeight: "bold", color: "#dc2626", marginBottom: 6, borderBottomWidth: 0.5, borderBottomColor: "#e2e8f0", paddingBottom: 3 },
  row: { flexDirection: "row", marginBottom: 3 },
  label: { width: 130, fontSize: 8, color: "#64748b" },
  value: { flex: 1, fontSize: 8, color: "#1e293b" },
  tableHeader: { flexDirection: "row", backgroundColor: "#fef2f2", borderBottomWidth: 1, borderBottomColor: "#fca5a5", paddingVertical: 3, paddingHorizontal: 4 },
  tableHeaderText: { fontSize: 7, fontWeight: "bold", color: "#991b1b" },
  tableRow: { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: "#e2e8f0", paddingVertical: 3, paddingHorizontal: 4 },
  tableCell: { fontSize: 7, color: "#1e293b" },
  passCell: { fontSize: 7, color: "#16a34a", fontWeight: "bold" },
  failCell: { fontSize: 7, color: "#dc2626", fontWeight: "bold" },
  checksGrid: { flexDirection: "row", flexWrap: "wrap", gap: 4, marginBottom: 10 },
  checkItem: { width: "48%", borderWidth: 1, borderColor: "#e2e8f0", borderRadius: 4, padding: 6, backgroundColor: "#fef2f2" },
  checkLabel: { fontSize: 7, fontWeight: "bold", color: "#991b1b", marginBottom: 2 },
  checkValue: { fontSize: 7, color: "#1e293b" },
  outcomeBox: { borderWidth: 1, borderColor: "#dc2626", borderRadius: 4, padding: 8, marginBottom: 10, backgroundColor: "#fef2f2" },
  outcomeLabel: { fontSize: 9, fontWeight: "bold", color: "#dc2626", marginBottom: 3 },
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

export function FireAlarmPdf({ certificate, business }: FireAlarmPdfProps) {
  const data = (certificate.dataJson || {}) as DataJson;
  const detectors = data.detectors || [];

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

        <Text style={styles.title}>FIRE ALARM INSTALLATION CERTIFICATE</Text>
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
          <Text style={styles.sectionTitle}>2. System Details</Text>
          <View style={styles.row}><Text style={styles.label}>System Type:</Text><Text style={styles.value}>{data.systemType || "Not recorded"}</Text></View>
          <View style={styles.row}><Text style={styles.label}>Panel Make:</Text><Text style={styles.value}>{data.panelMake || "Not recorded"}</Text></View>
          <View style={styles.row}><Text style={styles.label}>Panel Model:</Text><Text style={styles.value}>{data.panelModel || "Not recorded"}</Text></View>
          <View style={styles.row}><Text style={styles.label}>Panel Location:</Text><Text style={styles.value}>{data.panelLocation || "Not recorded"}</Text></View>
          <View style={styles.row}><Text style={styles.label}>BS Standard:</Text><Text style={styles.value}>{data.bsStandard || "BS 5839"}</Text></View>
          <View style={styles.row}><Text style={styles.label}>Inspection Date:</Text><Text style={styles.value}>{formatDate(certificate.inspectionDate)}</Text></View>
          {certificate.validUntil && <View style={styles.row}><Text style={styles.label}>Next Test Due:</Text><Text style={styles.value}>{formatDate(certificate.validUntil)}</Text></View>}
          <View style={styles.row}><Text style={styles.label}>Engineer:</Text><Text style={styles.value}>{certificate.engineerName || "Not yet signed"}</Text></View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>3. System Checks</Text>
          <View style={styles.checksGrid}>
            {[
              { label: "Sounders Operational", value: data.soundersOperational },
              { label: "Call Points Tested", value: data.callPointsTested },
              { label: "Panel Indicators OK", value: data.panelIndicatorsOk },
              { label: "Battery Backup", value: data.batteryBackup },
              { label: "Cause & Effect", value: data.causeAndEffect },
            ].map((item, i) => (
              <View key={i} style={styles.checkItem}>
                <Text style={styles.checkLabel}>{item.label}</Text>
                <Text style={styles.checkValue}>{item.value || "Not tested"}</Text>
              </View>
            ))}
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>4. Detector Details</Text>
          {detectors.length > 0 ? (
            <>
              <View style={styles.tableHeader}>
                <Text style={[styles.tableHeaderText, { width: "20%" }]}>Location</Text>
                <Text style={[styles.tableHeaderText, { width: "15%" }]}>Type</Text>
                <Text style={[styles.tableHeaderText, { width: "12%" }]}>Zone</Text>
                <Text style={[styles.tableHeaderText, { width: "15%" }]}>Make</Text>
                <Text style={[styles.tableHeaderText, { width: "15%" }]}>Tested</Text>
                <Text style={[styles.tableHeaderText, { width: "10%" }]}>Result</Text>
                <Text style={[styles.tableHeaderText, { width: "13%" }]}>Notes</Text>
              </View>
              {detectors.map((d, i) => (
                <View key={i} style={styles.tableRow}>
                  <Text style={[styles.tableCell, { width: "20%" }]}>{d.location}</Text>
                  <Text style={[styles.tableCell, { width: "15%" }]}>{d.type}</Text>
                  <Text style={[styles.tableCell, { width: "12%" }]}>{d.zone}</Text>
                  <Text style={[styles.tableCell, { width: "15%" }]}>{d.manufacturer}</Text>
                  <Text style={[styles.tableCell, { width: "15%" }]}>{d.lastTested}</Text>
                  <Text style={[d.testResult === "PASS" ? styles.passCell : styles.failCell, { width: "10%" }]}>{d.testResult}</Text>
                  <Text style={[styles.tableCell, { width: "13%" }]}>{d.notes}</Text>
                </View>
              ))}
            </>
          ) : <Text style={styles.detail}>No detector data recorded</Text>}
        </View>

        <View style={styles.outcomeBox}>
          <Text style={styles.outcomeLabel}>OVERALL RESULT</Text>
          <Text style={styles.outcomeText}>{data.overallResult || "Fire alarm system tested and operational."}</Text>
        </View>

        <View style={styles.signatureSection}>
          <Text style={styles.sectionTitle}>Declaration</Text>
          <Text style={styles.detail}>I confirm that the fire alarm system has been installed/tested in accordance with BS 5839.</Text>
          {certificate.engineerName && (
            <View style={[styles.signatureRow, { marginTop: 10 }]}>
              <View style={styles.signatureBlock}><Text style={styles.signatureLabel}>Engineer Signature</Text><View style={styles.signatureLine} /><Text style={styles.detail}>{certificate.engineerName}</Text></View>
              <View style={styles.signatureBlock}><Text style={styles.signatureLabel}>Date</Text><View style={styles.signatureLine} /><Text style={styles.detail}>{certificate.engineerSignedAt ? formatDate(certificate.engineerSignedAt) : ""}</Text></View>
            </View>
          )}
        </View>

        <View style={styles.footer}>
          <Text style={styles.footerText}>{business.name} · NICEIC: {business.niceicRegistrationNumber || "N/A"}</Text>
          <Text style={styles.footerText}>{certificate.certificateNumber}</Text>
        </View>
      </Page>
    </Document>
  );
}
