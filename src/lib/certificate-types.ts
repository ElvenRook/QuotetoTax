/**
 * Shared certificate type definitions, labels, and categories.
 * Import from here in both server and client code.
 */

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type CertificateType =
  // Gas & Oil
  | "CP12"
  | "CP14"
  | "BOILER_INSTALL"
  | "BOILER_SERVICE"
  | "COMMERCIAL_GAS"
  | "OIL_INSTALL"
  | "OIL_SERVICE"
  | "OIL_LANDLORD"
  | "OIL_WARNING"
  // Electrical
  | "EICR"
  | "EIC"
  | "MINOR_WORKS"
  | "PAT"
  | "DANGER_NOTICE"
  | "EV_CHARGER"
  | "SOLAR_PV"
  // Fire Safety
  | "FIRE_ALARM"
  | "EMERGENCY_LIGHT"
  | "FIRE_RISK"
  // Safety & Access
  | "LEGIONELLA"
  | "RISK_ASSESSMENT"
  | "METHOD_STATEMENT"
  | "ASBESTOS"
  | "PASMA"
  | "IPAF"
  | "CSCS"
  // Water & Environmental
  | "WATER_REGS"
  | "F_GAS"
  // Renewables & Energy
  | "MCS"
  | "EPC"
  // Catch-all
  | "UPLOAD";

export type CertificateStatus = "DRAFT" | "COMPLETED" | "ARCHIVED";
export type CertificateSource = "GENERATED" | "UPLOADED";

export type CertificateCategory =
  | "gas"
  | "oil"
  | "electrical"
  | "fire"
  | "safety"
  | "water"
  | "renewables"
  | "general";

// ---------------------------------------------------------------------------
// Labels
// ---------------------------------------------------------------------------

export const CERT_TYPE_LABELS: Record<CertificateType, string> = {
  CP12: "Gas Safety Certificate (CP12)",
  CP14: "Gas Warning Notice (CP14)",
  BOILER_INSTALL: "Boiler Installation Certificate",
  BOILER_SERVICE: "Boiler Service Record",
  COMMERCIAL_GAS: "Commercial Catering Gas Inspection",
  OIL_INSTALL: "Oil Installation Completion (CD/10)",
  OIL_SERVICE: "Oil Service & Commissioning (CD/11)",
  OIL_LANDLORD: "Landlord Oil Safety Check (CD/12)",
  OIL_WARNING: "Oil Warning Notice (CD/14)",
  EICR: "EICR (Electrical Installation Condition Report)",
  EIC: "Electrical Installation Certificate",
  MINOR_WORKS: "Minor Works Certificate",
  PAT: "PAT Test Certificate",
  DANGER_NOTICE: "Electrical Danger Notice",
  EV_CHARGER: "EV Charger Installation Certificate",
  SOLAR_PV: "Solar PV Installation Certificate",
  FIRE_ALARM: "Fire Alarm Certificate",
  EMERGENCY_LIGHT: "Emergency Lighting Certificate",
  FIRE_RISK: "Fire Risk Assessment",
  LEGIONELLA: "Legionella Risk Assessment",
  RISK_ASSESSMENT: "Generic Risk Assessment",
  METHOD_STATEMENT: "Method Statement",
  ASBESTOS: "Asbestos Management Certificate",
  PASMA: "PASMA Certificate",
  IPAF: "IPAF Certificate",
  CSCS: "CSCS Card",
  WATER_REGS: "Water Regulations Certificate",
  F_GAS: "F-Gas Certificate",
  MCS: "MCS Installation Certificate",
  EPC: "Energy Performance Certificate",
  UPLOAD: "Other Certificate",
};

export const CERT_TYPE_DESCRIPTIONS: Record<CertificateType, string> = {
  CP12: "Annual gas safety check for landlords",
  CP14: "Immediate danger notice for gas appliances",
  BOILER_INSTALL: "Boiler commissioning certificate",
  BOILER_SERVICE: "Annual boiler maintenance record",
  COMMERCIAL_GAS: "Commercial kitchen gas appliance inspection",
  OIL_INSTALL: "Oil firing installation completion report",
  OIL_SERVICE: "Oil firing servicing & commissioning report",
  OIL_LANDLORD: "Landlord oil installation safety check",
  OIL_WARNING: "Oil warning and advice notice",
  EICR: "5-yearly electrical safety report (BS 7671)",
  EIC: "New installation or major alteration (BS 7671)",
  MINOR_WORKS: "Small electrical installation works (BS 7671)",
  PAT: "Portable appliance testing",
  DANGER_NOTICE: "Immediate electrical danger notification",
  EV_CHARGER: "Electric vehicle charger installation (EVEIC)",
  SOLAR_PV: "Solar photovoltaic system installation",
  FIRE_ALARM: "Fire detection & alarm system installation/testing",
  EMERGENCY_LIGHT: "Emergency lighting installation/testing",
  FIRE_RISK: "Fire safety risk assessment",
  LEGIONELLA: "Water hygiene risk assessment",
  RISK_ASSESSMENT: "General health & safety risk assessment",
  METHOD_STATEMENT: "Safe work method statement",
  ASBESTOS: "Asbestos survey/management/removal",
  PASMA: "Mobile tower scaffolding competency",
  IPAF: "Mobile elevating work platform competency",
  CSCS: "Construction skills certification",
  WATER_REGS: "Water regulations compliance (G3/WRAS)",
  F_GAS: "F-gas refrigerant handling certification",
  MCS: "Microgeneration certification (renewables)",
  EPC: "EPC rating assessment",
  UPLOAD: "Upload your own certificate",
};

// ---------------------------------------------------------------------------
// Category mappings
// ---------------------------------------------------------------------------

export const CERT_TYPE_CATEGORY: Record<CertificateType, CertificateCategory> = {
  CP12: "gas",
  CP14: "gas",
  BOILER_INSTALL: "gas",
  BOILER_SERVICE: "gas",
  COMMERCIAL_GAS: "gas",
  OIL_INSTALL: "oil",
  OIL_SERVICE: "oil",
  OIL_LANDLORD: "oil",
  OIL_WARNING: "oil",
  EICR: "electrical",
  EIC: "electrical",
  MINOR_WORKS: "electrical",
  PAT: "electrical",
  DANGER_NOTICE: "electrical",
  EV_CHARGER: "electrical",
  SOLAR_PV: "renewables",
  FIRE_ALARM: "fire",
  EMERGENCY_LIGHT: "fire",
  FIRE_RISK: "fire",
  LEGIONELLA: "safety",
  RISK_ASSESSMENT: "safety",
  METHOD_STATEMENT: "safety",
  ASBESTOS: "safety",
  PASMA: "safety",
  IPAF: "safety",
  CSCS: "safety",
  WATER_REGS: "water",
  F_GAS: "water",
  MCS: "renewables",
  EPC: "renewables",
  UPLOAD: "general",
};

export const CATEGORY_LABELS: Record<CertificateCategory, string> = {
  gas: "Gas",
  oil: "Oil",
  electrical: "Electrical",
  fire: "Fire Safety",
  safety: "Safety & Access",
  water: "Water & Environmental",
  renewables: "Renewables",
  general: "General",
};

export const CATEGORY_COLORS: Record<CertificateCategory, string> = {
  gas: "bg-amber-100 text-amber-800 border-amber-200",
  oil: "bg-orange-100 text-orange-800 border-orange-200",
  electrical: "bg-blue-100 text-blue-800 border-blue-200",
  fire: "bg-red-100 text-red-800 border-red-200",
  safety: "bg-yellow-100 text-yellow-800 border-yellow-200",
  water: "bg-cyan-100 text-cyan-800 border-cyan-200",
  renewables: "bg-green-100 text-green-800 border-green-200",
  general: "bg-gray-100 text-gray-800 border-gray-200",
};

export const CATEGORY_ACTIVE_COLORS: Record<CertificateCategory, string> = {
  gas: "bg-amber-200 text-amber-900 border-amber-400 ring-2 ring-amber-400",
  oil: "bg-orange-200 text-orange-900 border-orange-400 ring-2 ring-orange-400",
  electrical: "bg-blue-200 text-blue-900 border-blue-400 ring-2 ring-blue-400",
  fire: "bg-red-200 text-red-900 border-red-400 ring-2 ring-red-400",
  safety: "bg-yellow-200 text-yellow-900 border-yellow-400 ring-2 ring-yellow-400",
  water: "bg-cyan-200 text-cyan-900 border-cyan-400 ring-2 ring-cyan-400",
  renewables: "bg-green-200 text-green-900 border-green-400 ring-2 ring-green-400",
  general: "bg-gray-200 text-gray-900 border-gray-400 ring-2 ring-gray-400",
};

// ---------------------------------------------------------------------------
// Status
// ---------------------------------------------------------------------------

export const STATUS_LABELS: Record<CertificateStatus, string> = {
  DRAFT: "Draft",
  COMPLETED: "Active",
  ARCHIVED: "Archived",
};

export const STATUS_COLORS: Record<CertificateStatus, string> = {
  DRAFT: "bg-gray-100 text-gray-700",
  COMPLETED: "bg-emerald-100 text-emerald-700",
  ARCHIVED: "bg-slate-100 text-slate-500",
};

// ---------------------------------------------------------------------------
// Validity periods (days) — used for auto-suggesting validUntil
// ---------------------------------------------------------------------------

export const DEFAULT_VALIDITY_DAYS: Partial<Record<CertificateType, number>> = {
  CP12: 365,
  CP14: 365,
  BOILER_INSTALL: 365,
  BOILER_SERVICE: 365,
  COMMERCIAL_GAS: 365,
  OIL_INSTALL: 365,
  OIL_SERVICE: 365,
  OIL_LANDLORD: 365,
  OIL_WARNING: 365,
  EICR: 1825,
  EIC: 3650,
  MINOR_WORKS: 3650,
  PAT: 365,
  DANGER_NOTICE: 365,
  EV_CHARGER: 3650,
  SOLAR_PV: 3650,
  FIRE_ALARM: 365,
  EMERGENCY_LIGHT: 365,
  FIRE_RISK: 365,
  LEGIONELLA: 730,
  RISK_ASSESSMENT: 365,
  METHOD_STATEMENT: 365,
  ASBESTOS: 365,
  PASMA: 1095,
  IPAF: 1095,
  CSCS: 365,
  WATER_REGS: 3650,
  F_GAS: 1825,
  MCS: 3650,
  EPC: 3650,
};

// ---------------------------------------------------------------------------
// Ordered list for rendering (grouped by category)
// ---------------------------------------------------------------------------

export const CERT_TYPES_ORDERED: CertificateType[] = [
  "CP12", "CP14", "BOILER_INSTALL", "BOILER_SERVICE", "COMMERCIAL_GAS",
  "OIL_INSTALL", "OIL_SERVICE", "OIL_LANDLORD", "OIL_WARNING",
  "EICR", "EIC", "MINOR_WORKS", "PAT", "DANGER_NOTICE", "EV_CHARGER",
  "SOLAR_PV",
  "FIRE_ALARM", "EMERGENCY_LIGHT", "FIRE_RISK",
  "LEGIONELLA", "RISK_ASSESSMENT", "METHOD_STATEMENT", "ASBESTOS", "PASMA", "IPAF", "CSCS",
  "WATER_REGS", "F_GAS",
  "MCS", "EPC",
  "UPLOAD",
];
