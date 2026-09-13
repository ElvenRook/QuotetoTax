import { Text, View } from "@react-pdf/renderer";
import type { CertificateDto } from "@/server/certificates";
import type { CertificatePdfBusinessInfo } from "./CertificatePdf";
import { CertificateLayout, createCertificateStyles } from "./CertificateLayout";

// ---------------------------------------------------------------------------
// CP12 — Gas Safety Certificate (Landlord's Gas Safety Record)
// ---------------------------------------------------------------------------

export interface Cp12PdfProps {
  certificate: CertificateDto;
  business: CertificatePdfBusinessInfo;
}

interface Appliance {
  location: string;
  type: string;
  manufacturer: string;
  model: string;
  serialNumber: string;
  installationDate: string;
  lastServiceDate: string;
  flueType: string;
  VentilationOk: boolean;
  VisualCondition: string;
  SafetyWarning?: string;
  combustionReadings?: {
    workingPressure: string;
    combustionEfficiency: string;
    flueFlowRate: string;
    standingPressure: string;
    AirFreeCO: string;
    CO2Reading: string;
  };
}

interface DataJson {
  appliances?: Appliance[];
  pipeworkOutcome?: string;
  tightnessTest?: string;
  tightnessTestResult?: string;
  emergencyControlOperation?: string;
  sufficiencyOfVentilation?: string;
  smokeCarbonMonoxideAlarms?: string;
  engineerDeclaration?: string;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function Cp12Pdf({ certificate, business }: Cp12PdfProps) {
  const data = (certificate.dataJson || {}) as DataJson;
  const appliances = data.appliances || [];
  const styles = createCertificateStyles("#dc2626");

  return (
    <CertificateLayout
      certificate={certificate}
      business={business}
      title="LANDLORD'S GAS SAFETY RECORD"
      accentColor="#dc2626"
      registrationLabel="Gas Safe Registration"
      registrationValue={business.gasSafeRegistrationNumber || undefined}
      declarationText={
        data.engineerDeclaration === "AT_RISK"
          ? undefined
          : "I have carried out a visual safety check and safety test of the above appliances in accordance with the Gas Safety (Installation and Use) Regulations 1998."
      }
      signatureLabel="Engineer Signature"
    >
      {/* Appliances */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>3. Appliances Checked</Text>
        {appliances.length > 0 ? (
          <>
            <View style={styles.tableHeader}>
              <Text style={[styles.tableHeaderText, { width: "15%" }]}>Location</Text>
              <Text style={[styles.tableHeaderText, { width: "15%" }]}>Type</Text>
              <Text style={[styles.tableHeaderText, { width: "15%" }]}>Make</Text>
              <Text style={[styles.tableHeaderText, { width: "15%" }]}>Model</Text>
              <Text style={[styles.tableHeaderText, { width: "12%" }]}>Flue</Text>
              <Text style={[styles.tableHeaderText, { width: "14%" }]}>Condition</Text>
              <Text style={[styles.tableHeaderText, { width: "14%" }]}>Warning</Text>
            </View>
            {appliances.map((appliance, i) => (
              <View key={i} style={styles.tableRow}>
                <Text style={[styles.tableCell, { width: "15%" }]}>{appliance.location}</Text>
                <Text style={[styles.tableCell, { width: "15%" }]}>{appliance.type}</Text>
                <Text style={[styles.tableCell, { width: "15%" }]}>{appliance.manufacturer}</Text>
                <Text style={[styles.tableCell, { width: "15%" }]}>{appliance.model}</Text>
                <Text style={[styles.tableCell, { width: "12%" }]}>{appliance.flueType}</Text>
                <Text style={[styles.tableCell, { width: "14%" }]}>{appliance.VisualCondition}</Text>
                <Text style={[styles.tableCell, { width: "14%" }]}>{appliance.SafetyWarning || "-"}</Text>
              </View>
            ))}
          </>
        ) : (
          <Text style={styles.detail}>No appliance data recorded</Text>
        )}
      </View>

      {/* Tightness Test */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>4. Gas Tightness Test</Text>
        <View style={styles.row}>
          <Text style={styles.label}>Test Performed:</Text>
          <Text style={styles.value}>{data.tightnessTest || "Not recorded"}</Text>
        </View>
        <View style={styles.row}>
          <Text style={styles.label}>Result:</Text>
          <Text style={styles.value}>{data.tightnessTestResult || "Not recorded"}</Text>
        </View>
      </View>

      {/* Overall Outcome */}
      <View style={styles.outcomeBox}>
        <Text style={styles.outcomeLabel}>OVERALL OUTCOME</Text>
        <Text style={styles.outcomeText}>
          {data.pipeworkOutcome || "This record must be retained by the tenant or kept with the premises."}
        </Text>
      </View>

      {/* Safety Warning */}
      {data.engineerDeclaration === "AT_RISK" && (
        <View style={styles.warningBox}>
          <Text style={styles.warningTitle}>WARNING — IMMEDIATE DANGER</Text>
          <Text style={styles.warningText}>
            This appliance has been classified as AT RISK. The gas supplier and/or
            the Health and Safety Executive must be notified immediately.
          </Text>
        </View>
      )}
    </CertificateLayout>
  );
}
