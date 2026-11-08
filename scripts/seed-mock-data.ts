import "dotenv/config";
import { createPrismaClient } from "@/server/prisma-client";

// Inline quarter definitions to avoid importing from src (this is a script).
function quarterDefinitions(taxYear: number) {
  return [
    { quarter: 1, startDate: new Date(taxYear - 1, 3, 6), endDate: new Date(taxYear - 1, 6, 5), deadline: new Date(taxYear - 1, 6, 31) },
    { quarter: 2, startDate: new Date(taxYear - 1, 6, 6), endDate: new Date(taxYear - 1, 9, 5), deadline: new Date(taxYear - 1, 9, 31) },
    { quarter: 3, startDate: new Date(taxYear - 1, 9, 6), endDate: new Date(taxYear, 0, 5), deadline: new Date(taxYear, 0, 31) },
    { quarter: 4, startDate: new Date(taxYear, 0, 6), endDate: new Date(taxYear, 3, 5), deadline: new Date(taxYear, 3, 30) },
  ];
}

/**
 * Populate the dev database with realistic mock data.
 *
 *   npx tsx scripts/seed-mock-data.ts
 *
 * Creates:
 *  - 8 clients with realistic UK addresses
 *  - 15+ quotations across various statuses (DRAFT → ARCHIVED)
 *  - 10+ invoices with line items and payments
 *  - Calendar events for upcoming jobs
 *  - Email records
 *  - Business settings with realistic UK defaults
 */

const db = createPrismaClient();

const SEED_EMAIL = "owner@example.com";

// --- Helpers ---
function daysFromNow(days: number): Date {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d;
}

function daysAgo(days: number): Date {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type LineItem = { description: string; quantity: number; unit: string; unitCostPence?: bigint; labourHours?: number; labourRatePencePerHour?: bigint; subtotalPence?: bigint; [key: string]: any };

// --- Data ---
const CLIENTS = [
  {
    name: "John Smith",
    companyName: "Smith Property Management",
    addressLine1: "45 Oakwood Drive",
    city: "Leeds",
    county: "West Yorkshire",
    postcode: "LS6 2QR",
    phone: "0113 496 7890",
    mobile: "07700 900123",
    email: "john@smithproperty.co.uk",
    notes: "Regular customer — multiple properties across Leeds area",
  },
  {
    name: "Sarah Chen",
    companyName: "Chen & Partners Architects",
    addressLine1: "12 Princess Street",
    city: "Manchester",
    county: "Greater Manchester",
    postcode: "M1 4JB",
    phone: "0161 537 2345",
    mobile: "07700 900234",
    email: "sarah@chenpartners.co.uk",
    notes: "Architect — often requests detailed spec sheets",
  },
  {
    name: "David Williams",
    companyName: "Williams Construction Ltd",
    addressLine1: "Unit 3, Riverside Industrial Estate",
    city: "Birmingham",
    county: "West Midlands",
    postcode: "B1 2HT",
    phone: "0121 456 7891",
    mobile: "07700 900345",
    email: "david@williamsconstruction.co.uk",
    notes: "Large construction firm — CIS registered",
  },
  {
    name: "Emma Thompson",
    companyName: null,
    addressLine1: "7 Rose Lane",
    city: "Liverpool",
    county: "Merseyside",
    postcode: "L1 9JQ",
    phone: "0151 234 5678",
    mobile: "07700 900456",
    email: "emma.thompson@email.co.uk",
    notes: "Residential customer — has rented property on Rose Lane",
  },
  {
    name: "James O'Brien",
    companyName: "O'Brien Facilities Management",
    addressLine1: "28 Commerce Park",
    city: "Bristol",
    county: "City of Bristol",
    postcode: "BS1 5UY",
    phone: "0117 908 1234",
    mobile: "07700 900567",
    email: "james@obrienfm.co.uk",
    notes: "Facilities management — monthly recurring maintenance contract",
  },
  {
    name: "Fatima Hassan",
    companyName: "Hassan Property Developments",
    addressLine1: "90 Albion Road",
    city: "Bradford",
    county: "West Yorkshire",
    postcode: "BD8 9SJ",
    phone: "01274 543 210",
    mobile: "07700 900678",
    email: "fatima@hassanproperties.co.uk",
    notes: "Developer — bulk work, expects discount on large jobs",
  },
  {
    name: "Robert Taylor",
    companyName: "Taylor & Sons Roofing",
    addressLine1: "15 King Street",
    city: "Sheffield",
    county: "South Yorkshire",
    postcode: "S1 2GH",
    phone: "0114 276 8901",
    mobile: "07700 900789",
    email: "robert@taylorandsons.co.uk",
    notes: "Subcontractor referral — commercial roofing projects",
  },
  {
    name: "Priya Patel",
    companyName: "Patel Hotels Group",
    addressLine1: "Hotel & Conference Centre, York Road",
    city: "Leeds",
    county: "West Yorkshire",
    postcode: "LS9 0AA",
    phone: "0113 243 0000",
    mobile: "07700 900890",
    email: "priya@patelhotels.co.uk",
    notes: "Hotel group — emergency callouts + planned maintenance",
  },
];

const QUOTATIONS: Array<{
  clientIdx: number;
  title: string;
  description: string;
  tradeType: string;
  status: "DRAFT" | "SENT" | "ACCEPTED" | "REJECTED" | "EXPIRED" | "ARCHIVED";
  siteAddressLine1?: string;
  siteCity?: string;
  sitePostcode?: string;
  siteContact?: string;
  issuedAt?: Date;
  sentAt?: Date;
  acceptedAt?: Date;
  rejectedAt?: Date;
  expiredAt?: Date;
  validUntil?: Date;
  retainedUntil?: Date;
  numWorkers?: number;
  estimatedManHours?: number;
  items: LineItem[];
  grandTotalPence: bigint;
  netSubtotalPence: bigint;
  vatAmountPence: bigint;
  labourSubtotalPence?: bigint;
  materialSubtotalPence?: bigint;
  equipmentSubtotalPence?: bigint;
  disposalSubtotalPence?: bigint;
}> = [
  // --- DRAFT quotes ---
  {
    clientIdx: 0,
    title: "Flat Roof Replacement — 45 Oakwood Drive",
    description: "Full strip and re-cover of flat roof to rear extension. Replace felt with EPDM rubber membrane.",
    tradeType: "Roofing",
    status: "DRAFT" as const,
    siteAddressLine1: "45 Oakwood Drive",
    siteCity: "Leeds",
    sitePostcode: "LS6 2QR",
    siteContact: "John Smith",
    numWorkers: 2,
    estimatedManHours: 16,
    items: [
      { category: "MATERIAL" as const, description: "EPDM Rubber Membrane — 30m²", quantity: 30, unit: "m²", unitCostPence: 2800n, subtotalPence: 84000n },
      { category: "MATERIAL" as const, description: "Timber firring strips", quantity: 20, unit: "m", unitCostPence: 350n, subtotalPence: 7000n },
      { category: "MATERIAL" as const, description: "Felt adhesive & sealant", quantity: 1, unit: "lot", unitCostPence: 4500n, subtotalPence: 4500n },
      { category: "LABOUR" as const, description: "Roof strip-out and disposal", quantity: 8, unit: "hrs", labourHours: 8, labourRatePencePerHour: 4500n, subtotalPence: 36000n },
      { category: "LABOUR" as const, description: "EPDM installation", quantity: 12, unit: "hrs", labourHours: 12, labourRatePencePerHour: 5000n, subtotalPence: 60000n },
      { category: "DISPOSAL" as const, description: "Skip hire — old felt disposal", quantity: 1, unit: "lot", unitCostPence: 28000n, subtotalPence: 28000n },
    ],
    grandTotalPence: 219500n,
    netSubtotalPence: 182917n,
    vatAmountPence: 36583n,
    labourSubtotalPence: 96000n,
    materialSubtotalPence: 95500n,
    disposalSubtotalPence: 28000n,
  },
  {
    clientIdx: 1,
    title: "Office Refurbishment — Fit-Out Works",
    description: "Interior office refurbishment including suspended ceiling replacement and LED lighting upgrade.",
    tradeType: "General Building",
    status: "DRAFT" as const,
    siteAddressLine1: "12 Princess Street",
    siteCity: "Manchester",
    sitePostcode: "M1 4JB",
    numWorkers: 4,
    estimatedManHours: 40,
    items: [
      { category: "MATERIAL" as const, description: "Suspended ceiling grid & tiles — 80m²", quantity: 80, unit: "m²", unitCostPence: 2200n, subtotalPence: 176000n },
      { category: "MATERIAL" as const, description: "LED panel lights — 600×600mm", quantity: 24, unit: "ea", unitCostPence: 4500n, subtotalPence: 108000n },
      { category: "LABOUR" as const, description: "Ceiling strip-out & disposal", quantity: 12, unit: "hrs", labourHours: 12, labourRatePencePerHour: 4000n, subtotalPence: 48000n },
      { category: "LABOUR" as const, description: "New ceiling installation", quantity: 16, unit: "hrs", labourHours: 16, labourRatePencePerHour: 4500n, subtotalPence: 72000n },
      { category: "LABOUR" as const, description: "LED light fitting & wiring", quantity: 12, unit: "hrs", labourHours: 12, labourRatePencePerHour: 5000n, subtotalPence: 60000n },
      { category: "DISPOSAL" as const, description: "Skip hire — ceiling waste", quantity: 1, unit: "lot", unitCostPence: 32000n, subtotalPence: 32000n },
    ],
    grandTotalPence: 548600n,
    netSubtotalPence: 457167n,
    vatAmountPence: 91433n,
    labourSubtotalPence: 180000n,
    materialSubtotalPence: 284000n,
    disposalSubtotalPence: 32000n,
  },
  // --- SENT quotes ---
  {
    clientIdx: 2,
    title: "Warehouse Roof Repair — Phase 1",
    description: "Emergency repairs to damaged warehouse roof panels following storm damage. Temporary weatherproofing and permanent replacement.",
    tradeType: "Roofing",
    status: "SENT" as const,
    siteAddressLine1: "Unit 3, Riverside Industrial Estate",
    siteCity: "Birmingham",
    sitePostcode: "B1 2HT",
    issuedAt: daysAgo(10),
    sentAt: daysAgo(9),
    validUntil: daysFromNow(20),
    numWorkers: 3,
    estimatedManHours: 24,
    items: [
      { category: "MATERIAL" as const, description: "Profiled steel roof sheets — 40m²", quantity: 40, unit: "m²", unitCostPence: 3500n, subtotalPence: 140000n },
      { category: "MATERIAL" as const, description: "Fixings, clips & flashings", quantity: 1, unit: "lot", unitCostPence: 15000n, subtotalPence: 15000n },
      { category: "MATERIAL" as const, description: "Weatherproof sealant & tape", quantity: 1, unit: "lot", unitCostPence: 3500n, subtotalPence: 3500n },
      { category: "LABOUR" as const, description: "Roof panel removal & replacement", quantity: 16, unit: "hrs", labourHours: 16, labourRatePencePerHour: 5500n, subtotalPence: 88000n },
      { category: "LABOUR" as const, description: "Temporary weatherproofing", quantity: 4, unit: "hrs", labourHours: 4, labourRatePencePerHour: 5500n, subtotalPence: 22000n },
      { category: "EQUIPMENT" as const, description: "Cherry picker hire — 2 days", quantity: 2, unit: "days", unitCostPence: 35000n, subtotalPence: 70000n },
    ],
    grandTotalPence: 394700n,
    netSubtotalPence: 328917n,
    vatAmountPence: 65783n,
    labourSubtotalPence: 110000n,
    materialSubtotalPence: 158500n,
    equipmentSubtotalPence: 70000n,
  },
  {
    clientIdx: 3,
    title: "Bathroom Renovation — 7 Rose Lane",
    description: "Full bathroom rip-out and refit. New suite, tiling, and ventilation.",
    tradeType: "Plumbing",
    status: "SENT" as const,
    siteAddressLine1: "7 Rose Lane",
    siteCity: "Liverpool",
    sitePostcode: "L1 9JQ",
    issuedAt: daysAgo(5),
    sentAt: daysAgo(4),
    validUntil: daysFromNow(25),
    numWorkers: 2,
    estimatedManHours: 20,
    items: [
      { category: "MATERIAL" as const, description: "Bathroom suite (bath, WC, basin)", quantity: 1, unit: "lot", unitCostPence: 280000n, subtotalPence: 280000n },
      { category: "MATERIAL" as const, description: "Ceramic wall & floor tiles — 15m²", quantity: 15, unit: "m²", unitCostPence: 4500n, subtotalPence: 67500n },
      { category: "MATERIAL" as const, description: "Adhesive, grout & trim", quantity: 1, unit: "lot", unitCostPence: 8500n, subtotalPence: 8500n },
      { category: "MATERIAL" as const, description: "Extractor fan — 100mm inline", quantity: 1, unit: "ea", unitCostPence: 6500n, subtotalPence: 6500n },
      { category: "LABOUR" as const, description: "Rip-out & disposal", quantity: 6, unit: "hrs", labourHours: 6, labourRatePencePerHour: 4000n, subtotalPence: 24000n },
      { category: "LABOUR" as const, description: "Tiling", quantity: 10, unit: "hrs", labourHours: 10, labourRatePencePerHour: 4500n, subtotalPence: 45000n },
      { category: "LABOUR" as const, description: "Suite install & plumbing", quantity: 8, unit: "hrs", labourHours: 8, labourRatePencePerHour: 5500n, subtotalPence: 44000n },
      { category: "DISPOSAL" as const, description: "Skip hire", quantity: 1, unit: "lot", unitCostPence: 25000n, subtotalPence: 25000n },
    ],
    grandTotalPence: 574500n,
    netSubtotalPence: 478750n,
    vatAmountPence: 95750n,
    labourSubtotalPence: 113000n,
    materialSubtotalPence: 362500n,
    disposalSubtotalPence: 25000n,
  },
  // --- ACCEPTED quotes ---
  {
    clientIdx: 4,
    title: "Quarterly Fire Safety Inspection & Remedials",
    description: "Scheduled Q3 fire safety inspection plus remedial works to fire doors and alarm panel.",
    tradeType: "Fire Safety",
    status: "ACCEPTED" as const,
    siteAddressLine1: "28 Commerce Park",
    siteCity: "Bristol",
    sitePostcode: "BS1 5UY",
    issuedAt: daysAgo(20),
    sentAt: daysAgo(19),
    acceptedAt: daysAgo(15),
    validUntil: daysAgo(5),
    numWorkers: 2,
    estimatedManHours: 8,
    items: [
      { category: "LABOUR" as const, description: "Fire door inspection (12 doors)", quantity: 4, unit: "hrs", labourHours: 4, labourRatePencePerHour: 5000n, subtotalPence: 20000n },
      { category: "LABOUR" as const, description: "Door closer adjustment & seal replacement", quantity: 3, unit: "hrs", labourHours: 3, labourRatePencePerHour: 5000n, subtotalPence: 15000n },
      { category: "LABOUR" as const, description: "Alarm panel service & test", quantity: 1, unit: "hrs", labourHours: 1, labourRatePencePerHour: 6000n, subtotalPence: 6000n },
      { category: "MATERIAL" as const, description: "Fire door seals (intumescent)", quantity: 12, unit: "ea", unitCostPence: 850n, subtotalPence: 10200n },
      { category: "MATERIAL" as const, description: "Door closers (replacement)", quantity: 3, unit: "ea", unitCostPence: 6500n, subtotalPence: 19500n },
    ],
    grandTotalPence: 84840n,
    netSubtotalPence: 70700n,
    vatAmountPence: 14140n,
    labourSubtotalPence: 41000n,
    materialSubtotalPence: 29700n,
  },
  {
    clientIdx: 5,
    title: "New Build — Plot 14 & 15 (Roofing Package)",
    description: "Roofing package for two 3-bed semi-detached houses. Includes trusses, felt, battens and concrete tiles.",
    tradeType: "Roofing",
    status: "ACCEPTED" as const,
    siteAddressLine1: "Plot 14-15, Greenfield Estate",
    siteCity: "Bradford",
    sitePostcode: "BD5 8QJ",
    issuedAt: daysAgo(45),
    sentAt: daysAgo(44),
    acceptedAt: daysAgo(30),
    validUntil: daysAgo(15),
    numWorkers: 4,
    estimatedManHours: 80,
    items: [
      { category: "MATERIAL" as const, description: "Roof trusses (pre-fab)", quantity: 24, unit: "ea", unitCostPence: 18500n, subtotalPence: 444000n },
      { category: "MATERIAL" as const, description: "Breathable roofing membrane", quantity: 200, unit: "m²", unitCostPence: 350n, subtotalPence: 70000n },
      { category: "MATERIAL" as const, description: "Timber battens 25×50mm", quantity: 400, unit: "m", unitCostPence: 180n, subtotalPence: 72000n },
      { category: "MATERIAL" as const, description: "Concrete roof tiles", quantity: 200, unit: "m²", unitCostPence: 4800n, subtotalPence: 960000n },
      { category: "MATERIAL" as const, description: "Ridge tiles & fittings", quantity: 1, unit: "lot", unitCostPence: 32000n, subtotalPence: 32000n },
      { category: "LABOUR" as const, description: "Truss installation", quantity: 24, unit: "hrs", labourHours: 24, labourRatePencePerHour: 5000n, subtotalPence: 120000n },
      { category: "LABOUR" as const, description: "Membrane & battens", quantity: 16, unit: "hrs", labourHours: 16, labourRatePencePerHour: 4500n, subtotalPence: 72000n },
      { category: "LABOUR" as const, description: "Tile laying", quantity: 32, unit: "hrs", labourHours: 32, labourRatePencePerHour: 5000n, subtotalPence: 160000n },
      { category: "EQUIPMENT" as const, description: "Scaffolding hire — 4 weeks", quantity: 4, unit: "wks", unitCostPence: 95000n, subtotalPence: 380000n },
    ],
    grandTotalPence: 2647560n,
    netSubtotalPence: 2206300n,
    vatAmountPence: 441260n,
    labourSubtotalPence: 352000n,
    materialSubtotalPence: 1578000n,
    equipmentSubtotalPence: 380000n,
  },
  // --- REJECTED quotes ---
  {
    clientIdx: 6,
    title: "Commercial Roof Replacement — Steel Framework",
    description: "Complete roof replacement on 500m² commercial unit. New steel framework with insulated composite panels.",
    tradeType: "Roofing",
    status: "REJECTED" as const,
    siteAddressLine1: "15 King Street",
    siteCity: "Sheffield",
    sitePostcode: "S1 2GH",
    issuedAt: daysAgo(60),
    sentAt: daysAgo(59),
    rejectedAt: daysAgo(35),
    retainedUntil: daysFromNow(330),
    numWorkers: 6,
    estimatedManHours: 160,
    items: [
      { category: "MATERIAL" as const, description: "Composite insulated panels — 500m²", quantity: 500, unit: "m²", unitCostPence: 12000n, subtotalPence: 6000000n },
      { category: "MATERIAL" as const, description: "Steel purlins & flashings", quantity: 1, unit: "lot", unitCostPence: 1800000n, subtotalPence: 1800000n },
      { category: "LABOUR" as const, description: "Old roof strip-out", quantity: 40, unit: "hrs", labourHours: 40, labourRatePencePerHour: 5500n, subtotalPence: 220000n },
      { category: "LABOUR" as const, description: "Steel erection", quantity: 48, unit: "hrs", labourHours: 48, labourRatePencePerHour: 6000n, subtotalPence: 288000n },
      { category: "LABOUR" as const, description: "Panel installation & flashings", quantity: 40, unit: "hrs", labourHours: 40, labourRatePencePerHour: 5500n, subtotalPence: 220000n },
      { category: "EQUIPMENT" as const, description: "Mobile crane hire — 3 days", quantity: 3, unit: "days", unitCostPence: 450000n, subtotalPence: 1350000n },
      { category: "EQUIPMENT" as const, description: "Scaffolding — full perimeter", quantity: 1, unit: "lot", unitCostPence: 1200000n, subtotalPence: 1200000n },
    ],
    grandTotalPence: 13125000n,
    netSubtotalPence: 10937500n,
    vatAmountPence: 2187500n,
    labourSubtotalPence: 728000n,
    materialSubtotalPence: 7800000n,
    equipmentSubtotalPence: 2550000n,
  },
  // --- EXPIRED quotes ---
  {
    clientIdx: 7,
    title: "Hotel Lobby Floor Tiling",
    description: "Replace worn carpet tiles in main lobby with porcelain. Out-of-hours working to minimise disruption.",
    tradeType: "Flooring",
    status: "EXPIRED" as const,
    siteAddressLine1: "Hotel & Conference Centre, York Road",
    siteCity: "Leeds",
    sitePostcode: "LS9 0AA",
    issuedAt: daysAgo(90),
    sentAt: daysAgo(89),
    expiredAt: daysAgo(59),
    numWorkers: 3,
    estimatedManHours: 30,
    items: [
      { category: "MATERIAL" as const, description: "Porcelain floor tiles — 120m²", quantity: 120, unit: "m²", unitCostPence: 5500n, subtotalPence: 660000n },
      { category: "MATERIAL" as const, description: "Self-levelling compound", quantity: 120, unit: "m²", unitCostPence: 650n, subtotalPence: 78000n },
      { category: "MATERIAL" as const, description: "Adhesive & grout", quantity: 1, unit: "lot", unitCostPence: 35000n, subtotalPence: 35000n },
      { category: "LABOUR" as const, description: "Carpet tile removal", quantity: 8, unit: "hrs", labourHours: 8, labourRatePencePerHour: 4000n, subtotalPence: 32000n },
      { category: "LABOUR" as const, description: "Floor prep & levelling", quantity: 10, unit: "hrs", labourHours: 10, labourRatePencePerHour: 4500n, subtotalPence: 45000n },
      { category: "LABOUR" as const, description: "Porcelain tile laying", quantity: 16, unit: "hrs", labourHours: 16, labourRatePencePerHour: 5500n, subtotalPence: 88000n },
      { category: "DISPOSAL" as const, description: "Old carpet tile disposal", quantity: 1, unit: "lot", unitCostPence: 18000n, subtotalPence: 18000n },
    ],
    grandTotalPence: 1027600n,
    netSubtotalPence: 856333n,
    vatAmountPence: 171267n,
    labourSubtotalPence: 165000n,
    materialSubtotalPence: 773000n,
    disposalSubtotalPence: 18000n,
  },
  // --- More DRAFT quotes for variety ---
  {
    clientIdx: 0,
    title: "Guttering & Downpipe Replacement",
    description: "Remove damaged cast iron gutters and replace with UPVC. New downpipes to surface water drainage.",
    tradeType: "Roofing",
    status: "DRAFT" as const,
    siteAddressLine1: "45 Oakwood Drive",
    siteCity: "Leeds",
    sitePostcode: "LS6 2QR",
    siteContact: "John Smith",
    numWorkers: 1,
    estimatedManHours: 6,
    items: [
      { category: "MATERIAL" as const, description: "UPVC guttering — 12m", quantity: 12, unit: "m", unitCostPence: 1200n, subtotalPence: 14400n },
      { category: "MATERIAL" as const, description: "Downpipes — 2× 3m lengths", quantity: 6, unit: "m", unitCostPence: 950n, subtotalPence: 5700n },
      { category: "MATERIAL" as const, description: "Brackets, clips & joints", quantity: 1, unit: "lot", unitCostPence: 3200n, subtotalPence: 3200n },
      { category: "LABOUR" as const, description: "Strip old gutters & fix new", quantity: 6, unit: "hrs", labourHours: 6, labourRatePencePerHour: 4500n, subtotalPence: 27000n },
    ],
    grandTotalPence: 55080n,
    netSubtotalPence: 45900n,
    vatAmountPence: 9180n,
    labourSubtotalPence: 27000n,
    materialSubtotalPence: 23300n,
  },
  {
    clientIdx: 3,
    title: "Kitchen Re-Plumb & Boiler Relocation",
    description: "Move boiler from kitchen to utility room. Extend gas, water and waste pipework.",
    tradeType: "Plumbing",
    status: "DRAFT" as const,
    siteAddressLine1: "7 Rose Lane",
    siteCity: "Liverpool",
    sitePostcode: "L1 9JQ",
    numWorkers: 1,
    estimatedManHours: 10,
    items: [
      { category: "MATERIAL" as const, description: "Copper pipe & fittings", quantity: 1, unit: "lot", unitCostPence: 8500n, subtotalPence: 8500n },
      { category: "MATERIAL" as const, description: "Gas pipe & isolation valve", quantity: 1, unit: "lot", unitCostPence: 4200n, subtotalPence: 4200n },
      { category: "LABOUR" as const, description: "Gas pipework extension", quantity: 4, unit: "hrs", labourHours: 4, labourRatePencePerHour: 6000n, subtotalPence: 24000n },
      { category: "LABOUR" as const, description: "Water & waste relocation", quantity: 4, unit: "hrs", labourHours: 4, labourRatePencePerHour: 5500n, subtotalPence: 22000n },
      { category: "LABOUR" as const, description: "Boiler decommission & recommission", quantity: 2, unit: "hrs", labourHours: 2, labourRatePencePerHour: 6500n, subtotalPence: 13000n },
    ],
    grandTotalPence: 80040n,
    netSubtotalPence: 66700n,
    vatAmountPence: 13340n,
    labourSubtotalPence: 59000n,
    materialSubtotalPence: 12700n,
  },
];

const INVOICES: Array<{
  clientIdx: number;
  title: string;
  description: string;
  status: "DRAFT" | "SENT" | "PARTIAL" | "PAID" | "OVERDUE" | "VOID";
  invoiceNumber?: string;
  issuedAt?: Date | null;
  dueAt?: Date | null;
  sentAt?: Date | null;
  paidAt?: Date | null;
  voidedAt?: Date | null;
  voidReason?: string;
  billToName?: string;
  billToCompanyName?: string;
  billToAddressLine1?: string;
  billToCity?: string;
  billToPostcode?: string;
  billToEmail?: string;
  items: LineItem[];
  netSubtotalPence: bigint;
  vatAmountPence: bigint;
  grandTotalPence: bigint;
  payment?: { amountPence: bigint; method: string; reference: string; receivedAt: Date };
}> = [
  // --- PAID invoice ---
  {
    clientIdx: 0,
    title: "Emergency Leak Repair — 45 Oakwood Drive",
    description: "Emergency callout to repair burst pipe in loft space. Made safe and temporary repair pending full quotation.",
    status: "PAID" as const,
    invoiceNumber: "INV-00001-2026",
    issuedAt: daysAgo(45),
    dueAt: daysAgo(15),
    sentAt: daysAgo(44),
    paidAt: daysAgo(10),
    billToName: "John Smith",
    billToCompanyName: "Smith Property Management",
    billToAddressLine1: "45 Oakwood Drive",
    billToCity: "Leeds",
    billToPostcode: "LS6 2QR",
    billToEmail: "john@smithproperty.co.uk",
    items: [
      { description: "Emergency callout — weekend premium", quantity: 1, unit: "lot", unitCostPence: 180000n },
      { description: "Copper pipe & fittings", quantity: 1, unit: "lot", unitCostPence: 4500n },
      { description: "Temporary lagging & insulation", quantity: 1, unit: "lot", unitCostPence: 2800n },
    ],
    netSubtotalPence: 187300n,
    vatAmountPence: 37460n,
    grandTotalPence: 224760n,
    payment: { amountPence: 224760n, method: "BACS", reference: "INV-00001-2026", receivedAt: daysAgo(10) },
  },
  // --- SENT invoices ---
  {
    clientIdx: 1,
    title: "Architect Studio — Electrical Re-Wire",
    description: "Partial re-wire of office space including new consumer unit and LED lighting circuit.",
    status: "SENT" as const,
    invoiceNumber: "INV-00002-2026",
    issuedAt: daysAgo(20),
    dueAt: daysFromNow(10),
    sentAt: daysAgo(19),
    billToName: "Sarah Chen",
    billToCompanyName: "Chen & Partners Architects",
    billToAddressLine1: "12 Princess Street",
    billToCity: "Manchester",
    billToPostcode: "M1 4JB",
    billToEmail: "sarah@chenpartners.co.uk",
    items: [
      { description: "New consumer unit (12-way)", quantity: 1, unit: "ea", unitCostPence: 18500n },
      { description: "Ring main installation — 2 circuits", quantity: 2, unit: "cct", unitCostPence: 32000n },
      { description: "LED lighting circuit", quantity: 1, unit: "cct", unitCostPence: 28000n },
      { description: "Testing & certification (EICR)", quantity: 1, unit: "lot", unitCostPence: 15000n },
      { description: "Labour — 2 electricians, 3 days", quantity: 48, unit: "hrs", labourHours: 48, labourRatePencePerHour: 5500n },
    ],
    netSubtotalPence: 407500n,
    vatAmountPence: 81500n,
    grandTotalPence: 489000n,
  },
  {
    clientIdx: 4,
    title: "Q2 Fire Alarm Service — Commerce Park",
    description: "Scheduled quarterly fire alarm service and inspection. Includes panel test, call point test, and sounder check.",
    status: "SENT" as const,
    invoiceNumber: "INV-00003-2026",
    issuedAt: daysAgo(7),
    dueAt: daysFromNow(23),
    sentAt: daysAgo(6),
    billToName: "James O'Brien",
    billToCompanyName: "O'Brien Facilities Management",
    billToAddressLine1: "28 Commerce Park",
    billToCity: "Bristol",
    billToPostcode: "BS1 5UY",
    billToEmail: "james@obrienfm.co.uk",
    items: [
      { description: "Fire alarm service — panel test", quantity: 1, unit: "lot", unitCostPence: 25000n },
      { description: "Call point test (18 units)", quantity: 18, unit: "ea", unitCostPence: 350n },
      { description: "Sounder test (24 units)", quantity: 24, unit: "ea", unitCostPence: 250n },
      { description: "Emergency lighting annual discharge test", quantity: 1, unit: "lot", unitCostPence: 18000n },
      { description: "Engineer time — 1 day", quantity: 8, unit: "hrs", labourHours: 8, labourRatePencePerHour: 5500n },
    ],
    netSubtotalPence: 128600n,
    vatAmountPence: 25720n,
    grandTotalPence: 154320n,
  },
  // --- PARTIAL payment ---
  {
    clientIdx: 2,
    title: "Warehouse — Phase 1 Storm Damage Repair",
    description: "Completed storm damage repairs to warehouse roof. New panels, flashings and sealant.",
    status: "PARTIAL" as const,
    invoiceNumber: "INV-00004-2026",
    issuedAt: daysAgo(30),
    dueAt: daysAgo(0),
    sentAt: daysAgo(29),
    billToName: "David Williams",
    billToCompanyName: "Williams Construction Ltd",
    billToAddressLine1: "Unit 3, Riverside Industrial Estate",
    billToCity: "Birmingham",
    billToPostcode: "B1 2HT",
    billToEmail: "david@williamsconstruction.co.uk",
    items: [
      { description: "Steel roof panels — 40m²", quantity: 40, unit: "m²", unitCostPence: 3500n },
      { description: "Fixings, flashings & sealant", quantity: 1, unit: "lot", unitCostPence: 18500n },
      { description: "Cherry picker hire — 2 days", quantity: 2, unit: "days", unitCostPence: 35000n },
      { description: "Labour — roof team, 2 days", quantity: 32, unit: "hrs", labourHours: 32, labourRatePencePerHour: 5500n },
    ],
    netSubtotalPence: 391500n,
    vatAmountPence: 78300n,
    grandTotalPence: 469800n,
    payment: { amountPence: 250000n, method: "BACS", reference: "INV-00004 part", receivedAt: daysAgo(5) },
  },
  // --- OVERDUE invoice ---
  {
    clientIdx: 6,
    title: "Flat Roof Repair — 15 King Street",
    description: "Minor flat roof repair to leaking felt section. Patch repair with new GRP system.",
    status: "OVERDUE" as const,
    invoiceNumber: "INV-00005-2026",
    issuedAt: daysAgo(60),
    dueAt: daysAgo(30),
    sentAt: daysAgo(59),
    billToName: "Robert Taylor",
    billToCompanyName: "Taylor & Sons Roofing",
    billToAddressLine1: "15 King Street",
    billToCity: "Sheffield",
    billToPostcode: "S1 2GH",
    billToEmail: "robert@taylorandsons.co.uk",
    items: [
      { description: "GRP roofing system — 12m²", quantity: 12, unit: "m²", unitCostPence: 4200n },
      { description: "Resin & catalyst", quantity: 1, unit: "lot", unitCostPence: 5500n },
      { description: "Labour — roofer, 1 day", quantity: 8, unit: "hrs", labourHours: 8, labourRatePencePerHour: 5000n },
    ],
    netSubtotalPence: 95400n,
    vatAmountPence: 19080n,
    grandTotalPence: 114480n,
  },
  // --- DRAFT invoice ---
  {
    clientIdx: 5,
    title: "Plot 14-15 — Roof Trusses (Progress Claim)",
    description: "First progress claim for roof truss supply and installation on Plot 14 & 15.",
    status: "DRAFT" as const,
    invoiceNumber: "INV-00006-2026",
    issuedAt: null,
    dueAt: null,
    billToName: "Fatima Hassan",
    billToCompanyName: "Hassan Property Developments",
    billToAddressLine1: "90 Albion Road",
    billToCity: "Bradford",
    billToPostcode: "BD8 9SJ",
    billToEmail: "fatima@hassanproperties.co.uk",
    items: [
      { description: "Roof trusses — supply (24)", quantity: 24, unit: "ea", unitCostPence: 18500n },
      { description: "Truss installation — labour", quantity: 24, unit: "hrs", labourHours: 24, labourRatePencePerHour: 5000n },
      { description: "Crane hire for truss placement", quantity: 1, unit: "day", unitCostPence: 450000n },
    ],
    netSubtotalPence: 1032000n,
    vatAmountPence: 206400n,
    grandTotalPence: 1238400n,
  },
  // --- VOID invoice ---
  {
    clientIdx: 3,
    title: "Old Boiler Service — Cancelled",
    description: "Boiler service — invoice raised in error, client cancelled appointment.",
    status: "VOID" as const,
    invoiceNumber: "INV-00007-2026",
    issuedAt: daysAgo(40),
    voidedAt: daysAgo(38),
    voidReason: "Client cancelled — appointment not confirmed",
    billToName: "Emma Thompson",
    billToAddressLine1: "7 Rose Lane",
    billToCity: "Liverpool",
    billToPostcode: "L1 9JQ",
    billToEmail: "emma.thompson@email.co.uk",
    items: [
      { description: "Annual boiler service", quantity: 1, unit: "lot", unitCostPence: 8500n },
    ],
    netSubtotalPence: 8500n,
    vatAmountPence: 1700n,
    grandTotalPence: 10200n,
  },
  // --- More PAID invoices ---
  {
    clientIdx: 7,
    title: "Hotel Emergency — Burst Pipe (Christmas Day)",
    description: "Emergency callout on Christmas Day. Burst pipe in basement plant room causing flooding.",
    status: "PAID" as const,
    invoiceNumber: "INV-00008-2026",
    issuedAt: daysAgo(80),
    dueAt: daysAgo(50),
    sentAt: daysAgo(79),
    paidAt: daysAgo(40),
    billToName: "Priya Patel",
    billToCompanyName: "Patel Hotels Group",
    billToAddressLine1: "Hotel & Conference Centre, York Road",
    billToCity: "Leeds",
    billToPostcode: "LS9 0AA",
    billToEmail: "priya@patelhotels.co.uk",
    items: [
      { description: "Emergency callout — Christmas Day premium", quantity: 1, unit: "lot", unitCostPence: 48000n },
      { description: "Copper pipe repair & fittings", quantity: 1, unit: "lot", unitCostPence: 8500n },
      { description: "Water damage drying equipment", quantity: 2, unit: "days", unitCostPence: 7500n },
      { description: "Labour — 2 engineers, 6 hrs", quantity: 12, unit: "hrs", labourHours: 12, labourRatePencePerHour: 8000n },
    ],
    netSubtotalPence: 163800n,
    vatAmountPence: 32760n,
    grandTotalPence: 196560n,
    payment: { amountPence: 196560n, method: "Card", reference: "Christmas emergency", receivedAt: daysAgo(40) },
  },
  {
    clientIdx: 1,
    title: "Studio Deep Clean & Maintenance",
    description: "Annual deep clean plus minor maintenance tasks (door handles, light bulbs, etc.)",
    status: "PAID" as const,
    invoiceNumber: "INV-00009-2026",
    issuedAt: daysAgo(35),
    dueAt: daysAgo(5),
    sentAt: daysAgo(34),
    paidAt: daysAgo(3),
    billToName: "Sarah Chen",
    billToCompanyName: "Chen & Partners Architects",
    billToAddressLine1: "12 Princess Street",
    billToCity: "Manchester",
    billToPostcode: "M1 4JB",
    billToEmail: "sarah@chenpartners.co.uk",
    items: [
      { description: "Office deep clean — full day", quantity: 1, unit: "day", unitCostPence: 35000n },
      { description: "Window cleaning — external", quantity: 1, unit: "lot", unitCostPence: 12000n },
      { description: "Minor maintenance (door handles, light bulbs, etc.)", quantity: 1, unit: "lot", unitCostPence: 4500n },
      { description: "Labour — 2 operatives", quantity: 16, unit: "hrs", labourHours: 16, labourRatePencePerHour: 1800n },
    ],
    netSubtotalPence: 80300n,
    vatAmountPence: 16060n,
    grandTotalPence: 96360n,
    payment: { amountPence: 96360n, method: "BACS", reference: "INV-00009-2026", receivedAt: daysAgo(3) },
  },
];

const CALENDAR_EVENTS = [
  { title: "Site survey — 45 Oakwood Drive (flat roof)", date: daysFromNow(1), notes: "Check EPDM membrane availability with supplier" },
  { title: "Quote follow-up — Sarah Chen (office refurb)", date: daysFromNow(2), notes: "Client asked about lighting options — bring samples" },
  { title: "Fire alarm service — Commerce Park", date: daysFromNow(3), notes: "Quarterly service — bring test certificates" },
  { title: "Start on site — Plot 14/15 roofing", date: daysFromNow(5), notes: "Trusses being delivered at 7am" },
  { title: "Bathroom survey — 7 Rose Lane", date: daysFromNow(1), notes: "Measure up for tiles, discuss suite options" },
  { title: "Invoicing day", date: daysFromNow(7), notes: "Process all outstanding invoices" },
  { title: "Material order deadline — EPDM flat roof", date: daysFromNow(4), notes: "Order EPDM membrane and firring strips" },
  { title: "Hotel lobby survey — Patel Hotels", date: daysFromNow(10), notes: "Re-quote after rejection — discuss budget" },
  { title: "Scaffolding delivery — Plot 14/15", date: daysFromNow(4), notes: "Confirm scaffolding with hire company" },
  { title: "Plumbing emergency on-call", date: daysFromNow(6), notes: "Weekend on-call rota" },
];

// --- Main seed ---
async function main() {
  const user = await db.user.findUnique({
    where: { email: SEED_EMAIL },
    include: { businesses: true },
  });

  if (!user) {
    console.error(`User ${SEED_EMAIL} not found. Run 'npm run db:seed' first.`);
    process.exit(1);
  }

  const business = user.businesses[0];
  if (!business) {
    console.error("No business found for seed user.");
    process.exit(1);
  }

  const businessId = business.id;
  const userId = user.id;

  // Ensure an organization exists for this business (required by Client, Invoice, EmailRecord, etc.)
  let orgId = business.organizationId;
  if (!orgId) {
    const orgSlug = `${business.slug}-org`;
    const existingOrg = await db.organization.findUnique({ where: { slug: orgSlug } });
    const org = existingOrg ?? await db.organization.create({
      data: { id: `org-${business.slug}`, name: business.name, slug: orgSlug },
    });
    orgId = org.id;
    await db.business.update({ where: { id: businessId }, data: { organizationId: orgId } });
  }

  console.log(`\nPopulating mock data for: ${business.name} (${businessId})\n`);

  // --- Upsert Business Settings ---
  await db.businessSettings.upsert({
    where: { businessId },
    update: {
      currency: "GBP",
      isVatRegistered: true,
      vatRateBp: 2000,
      vatNumber: "GB 123 4567 89",
      invoiceNumberFormat: "INV-{SEQ:5}-{YYYY}",
      quoteNumberFormat: "QT-{SEQ:5}-{YYYY}",
      defaultInvoicePaymentTerms: "Payment due within 30 days of the invoice date.",
      defaultInvoicePaymentDays: 30,
      defaultLabourRatePence: 5000n,
      defaultLabourMarkupBp: 1500,
      defaultMaterialMarkupBp: 2500,
      paymentTerms: "Payment due within 14 days of the quotation issue date.",
      validityDays: 30,
      businessHours: "Mon–Fri 8am–5pm, Sat 9am–1pm",
      defaultTermsAndConditions: "1. These terms apply to all quotations issued by this business.\n2. All prices are quoted exclusive of VAT unless stated otherwise.\n3. Quotations are valid for 30 days from the date of issue.\n4. Payment terms: 30 days from invoice date.\n5. This business carries public liability insurance of £5,000,000.",
      bankAccountName: "Acme Roofing Ltd",
      bankSortCode: "12-34-56",
      bankAccountNumber: "12345678",
      bankName: "Barclays Business Banking",
    },
    create: {
      businessId,
      currency: "GBP",
      isVatRegistered: true,
      vatRateBp: 2000,
      vatNumber: "GB 123 4567 89",
      defaultLabourRatePence: 5000n,
      defaultLabourMarkupBp: 1500,
      defaultMaterialMarkupBp: 2500,
      paymentTerms: "Payment due within 14 days of the quotation issue date.",
      validityDays: 30,
      businessHours: "Mon–Fri 8am–5pm, Sat 9am–1pm",
      defaultTermsAndConditions: "1. These terms apply to all quotations issued by this business.\n2. All prices are quoted exclusive of VAT unless stated otherwise.\n3. Quotations are valid for 30 days from the date of issue.\n4. Payment terms: 30 days from invoice date.\n5. This business carries public liability insurance of £5,000,000.",
      bankAccountName: "Acme Roofing Ltd",
      bankSortCode: "12-34-56",
      bankAccountNumber: "12345678",
      bankName: "Barclays Business Banking",
    },
  });
  console.log("  ✓ Business settings");

  // --- Clients ---
  const clientRecords: { id: string }[] = [];
  for (const c of CLIENTS) {
    const existing = await db.client.findFirst({
      where: { businessId, email: c.email ?? undefined },
    });
    if (existing) {
      clientRecords.push(existing);
      continue;
    }
    const rec = await db.client.create({
      data: {
        businessId,
        organizationId: orgId,
        name: c.name,
        companyName: c.companyName,
        addressLine1: c.addressLine1,
        city: c.city,
        county: c.county,
        postcode: c.postcode,
        phone: c.phone,
        mobile: c.mobile,
        email: c.email,
        notes: c.notes,
      },
    });
    clientRecords.push(rec);
  }
  console.log(`  ✓ ${clientRecords.length} clients`);

  // --- Quotations ---
  const bizState = await db.business.findUniqueOrThrow({
    where: { id: businessId },
    select: { quoteSeq: true, invoiceSeq: true },
  });
  let quoteCounter = bizState.quoteSeq;

  const quoteRecords: { id: string; status: string }[] = [];
  for (const q of QUOTATIONS) {
    quoteCounter++;
    const clientId = clientRecords[q.clientIdx]?.id;
    const quoteNumber = `QT-${String(quoteCounter).padStart(5, "0")}-2026`;

    const existing = await db.quotation.findFirst({
      where: { businessId, quoteNumber },
    });
    if (existing) {
      quoteRecords.push({ id: existing.id, status: existing.status });
      continue;
    }

    const quote = await db.quotation.create({
      data: {
        businessId,
        clientId,
        quoteNumber,
        title: q.title,
        description: q.description,
        tradeType: q.tradeType,
        status: q.status,
        siteAddressLine1: q.siteAddressLine1,
        siteCity: q.siteCity,
        sitePostcode: q.sitePostcode,
        siteContact: q.siteContact,
        numWorkers: q.numWorkers,
        estimatedManHours: q.estimatedManHours,
        currency: "GBP",
        vatRateBp: 2000,
        labourMarkupBp: 0,
        materialMarkupBp: 0,
        issuedAt: q.issuedAt,
        sentAt: q.sentAt,
        acceptedAt: q.acceptedAt,
        rejectedAt: q.rejectedAt,
        expiredAt: q.expiredAt,
        validUntil: q.validUntil,
        retainedUntil: q.retainedUntil,
        isComputed: true,
        labourSubtotalPence: q.labourSubtotalPence,
        materialSubtotalPence: q.materialSubtotalPence,
        equipmentSubtotalPence: q.equipmentSubtotalPence,
        travelSubtotalPence: 0n,
        disposalSubtotalPence: q.disposalSubtotalPence,
        otherSubtotalPence: 0n,
        markupTotalPence: 0n,
        overheadPence: 0n,
        contingencyPence: 0n,
        discountPence: 0n,
        netSubtotalPence: q.netSubtotalPence,
        vatAmountPence: q.vatAmountPence,
        grandTotalPence: q.grandTotalPence,
        createdById: userId,
      },
    });

    // Line items
    for (let i = 0; i < q.items.length; i++) {
      const item = q.items[i];
      await db.quotationLineItem.create({
        data: {
          quotationId: quote.id,
          category: item.category,
          description: item.description,
          quantity: item.quantity,
          unit: item.unit,
          unitCostPence: item.unitCostPence ?? null,
          labourHours: "labourHours" in item ? item.labourHours ?? null : null,
          labourRatePencePerHour: "labourRatePencePerHour" in item ? item.labourRatePencePerHour ?? null : null,
          sortOrder: i,
          isConfirmed: true,
          subtotalPence: item.subtotalPence,
          totalPence: item.subtotalPence,
        },
      });
    }

    quoteRecords.push({ id: quote.id, status: q.status });
  }

  // Update quote sequence
  await db.business.update({
    where: { id: businessId },
    data: { quoteSeq: quoteCounter },
  });
  console.log(`  ✓ ${quoteRecords.length} quotations (seq: ${quoteCounter})`);

  // --- Invoices ---
  let invCounter = bizState.invoiceSeq;

  const invRecords: { id: string; status: string }[] = [];
  for (const inv of INVOICES) {
    invCounter++;
    const clientId = clientRecords[inv.clientIdx]?.id;
    const invoiceNumber = inv.invoiceNumber ?? `INV-${String(invCounter).padStart(5, "0")}-2026`;

    const existing = await db.invoice.findFirst({
      where: { businessId, invoiceNumber },
    });
    if (existing) {
      invRecords.push({ id: existing.id, status: existing.status });
      continue;
    }

    const invoice = await db.invoice.create({
      data: {
        businessId,
        organizationId: orgId,
        clientId,
        invoiceNumber,
        title: inv.title,
        description: inv.description,
        status: inv.status,
        currency: "GBP",
        vatRateBp: 2000,
        isVatRegistered: true,
        vatNumber: "GB 123 4567 89",
        billToName: inv.billToName,
        billToCompanyName: inv.billToCompanyName,
        billToAddressLine1: inv.billToAddressLine1,
        billToCity: inv.billToCity,
        billToPostcode: inv.billToPostcode,
        billToEmail: inv.billToEmail,
        issuedAt: inv.issuedAt,
        dueAt: inv.dueAt,
        sentAt: inv.sentAt,
        paidAt: inv.paidAt,
        voidedAt: inv.voidedAt,
        voidReason: inv.voidReason,
        isComputed: true,
        netSubtotalPence: inv.netSubtotalPence,
        vatAmountPence: inv.vatAmountPence,
        grandTotalPence: inv.grandTotalPence,
        createdById: userId,
      },
    });

    // Line items
    for (let i = 0; i < inv.items.length; i++) {
      const item = inv.items[i];
      await db.invoiceLineItem.create({
        data: {
          invoiceId: invoice.id,
          description: item.description,
          quantity: item.quantity,
          unit: item.unit,
          unitCostPence: item.unitCostPence ?? null,
          labourHours: "labourHours" in item ? item.labourHours ?? null : null,
          labourRatePencePerHour: "labourRatePencePerHour" in item ? item.labourRatePencePerHour ?? null : null,
          vatRateBp: 2000,
          sortOrder: i,
          isConfirmed: true,
          subtotalPence: (item as LineItem).subtotalPence ?? (item.unitCostPence ? BigInt(Math.round(Number(item.unitCostPence) * item.quantity)) : 0n),
          totalPence: (item as LineItem).subtotalPence ?? (item.unitCostPence ? BigInt(Math.round(Number(item.unitCostPence) * item.quantity)) : 0n),
        },
      });
    }

    // Payment
    if (inv.payment) {
      await db.invoicePayment.create({
        data: {
          invoiceId: invoice.id,
          businessId,
          amountPence: inv.payment.amountPence,
          method: inv.payment.method,
          reference: inv.payment.reference,
          receivedAt: inv.payment.receivedAt,
          recordedById: userId,
        },
      });
    }

    invRecords.push({ id: invoice.id, status: inv.status });
  }

  // Update invoice sequence
  await db.business.update({
    where: { id: businessId },
    data: { invoiceSeq: invCounter },
  });
  console.log(`  ✓ ${invRecords.length} invoices (seq: ${invCounter})`);

  // --- Calendar Events ---
  for (const evt of CALENDAR_EVENTS) {
    await db.calendarEvent.create({
      data: {
        businessId,
        title: evt.title,
        date: evt.date,
        notes: evt.notes,
      },
    });
  }
  console.log(`  ✓ ${CALENDAR_EVENTS.length} calendar events`);

  // --- Email Records ---
  const emailTargets = [
    { to: "john@smithproperty.co.uk", subject: "QT-00001-2026 — Flat Roof Replacement", status: "SENT" as const, quotationId: quoteRecords[0]?.id },
    { to: "david@williamsconstruction.co.uk", subject: "QT-00003-2026 — Warehouse Roof Repair", status: "SENT" as const, quotationId: quoteRecords[2]?.id },
    { to: "sarah@chenpartners.co.uk", subject: "INV-00002-2026 — Electrical Re-Wire", status: "SENT" as const, invoiceId: invRecords[1]?.id },
    { to: "james@obrienfm.co.uk", subject: "INV-00003-2026 — Q2 Fire Alarm Service", status: "SENT" as const, invoiceId: invRecords[2]?.id },
  ];

  for (const e of emailTargets) {
    await db.emailRecord.create({
      data: {
        businessId,
        organizationId: orgId,
        to: e.to,
        subject: e.subject,
        body: "",
        provider: "smtp",
        status: e.status,
        sentAt: daysAgo(5),
        quotationId: e.quotationId,
        invoiceId: e.invoiceId,
      },
    });
  }
  console.log(`  ✓ ${emailTargets.length} email records`);

  // --- Templates ---
  const templates = [
    {
      businessId,
      name: "Default Quote Email",
      kind: "EMAIL_SUBJECT" as const,
      content: "Your quotation {QUOTE_NUMBER}",
      isDefault: true,
    },
    {
      businessId,
      name: "Default Quote Body",
      kind: "EMAIL_BODY" as const,
      content: "Dear {CLIENT_NAME},\n\nPlease find attached our quotation {QUOTE_NUMBER} for your consideration.\n\nIf you have any questions, please do not hesitate to contact us.\n\nKind regards,\n{BUSINESS_NAME}",
      isDefault: true,
    },
    {
      businessId,
      name: "Default Invoice Email",
      kind: "EMAIL_SUBJECT" as const,
      content: "Invoice {INVOICE_NUMBER} — {BUSINESS_NAME}",
      isDefault: true,
    },
    {
      businessId,
      name: "Default Terms & Conditions",
      kind: "QUOTATION_T_AND_C" as const,
      content: "1. These terms apply to all quotations issued by this business.\n2. All prices are quoted exclusive of VAT unless stated otherwise.\n3. Quotations are valid for 30 days from the date of issue.\n4. Payment terms: 30 days from invoice date.\n5. This business carries public liability insurance of £5,000,000.\n6. All work is guaranteed for 12 months from completion unless otherwise stated.",
      isDefault: true,
    },
  ];

  for (const t of templates) {
    const existing = await db.template.findFirst({
      where: { businessId, kind: t.kind, name: t.name },
    });
    if (!existing) {
      await db.template.create({ data: t });
    }
  }
  console.log("  ✓ Templates");

  // =========================================================================
  // HMRC MTD Mock Data — Tax quarters, category mappings, linked invoices,
  // expenses and credit notes for end-to-end sandbox testing.
  // Tax year 2026: 6 Apr 2025 – 5 Apr 2026
  // =========================================================================

  // --- Helper: fixed dates within tax year quarters ---
  function qDate(quarter: number, monthOffset: number, day: number): Date {
    // Q1: Apr 2025, Q2: Jul 2025, Q3: Oct 2025, Q4: Jan 2026
    const baseMonth = [3, 6, 9, 0]; // JS months: Apr=3, Jul=6, Oct=9, Jan=0
    const baseYear = quarter <= 3 ? 2025 : 2026;
    return new Date(baseYear, baseMonth[quarter - 1] + monthOffset, day);
  }

  // --- Category Mappings (LABOUR → HMRC categories) ---
  const HMRC_CATEGORIES = await db.hmrcExpenseCategory.findMany();
  const catByCode = new Map(HMRC_CATEGORIES.map((c) => [c.code, c]));

  const CATEGORY_MAPPINGS: Array<{ lineItemCategoryId: string; hmrcCategoryCode: string }> = [
    { lineItemCategoryId: "LABOUR", hmrcCategoryCode: "staff" },
    { lineItemCategoryId: "MATERIAL", hmrcCategoryCode: "materials" },
    { lineItemCategoryId: "EQUIPMENT", hmrcCategoryCode: "other" },
    { lineItemCategoryId: "DISPOSAL", hmrcCategoryCode: "other" },
    { lineItemCategoryId: "SUBCONTRACTOR", hmrcCategoryCode: "legal" },
    { lineItemCategoryId: "TRAVEL", hmrcCategoryCode: "travel" },
    { lineItemCategoryId: "OTHER", hmrcCategoryCode: "other" },
    { lineItemCategoryId: "MILEAGE", hmrcCategoryCode: "mileage" },
    { lineItemCategoryId: "CAPITAL_ALLOWANCES", hmrcCategoryCode: "capitalallowances" },
  ];

  for (const m of CATEGORY_MAPPINGS) {
    const hmrcCat = catByCode.get(m.hmrcCategoryCode);
    if (!hmrcCat) continue;
    await db.lineItemCategoryMapping.upsert({
      where: { businessId_lineItemCategoryId: { businessId, lineItemCategoryId: m.lineItemCategoryId } },
      create: { businessId, organizationId: orgId, lineItemCategoryId: m.lineItemCategoryId, hmrcCategoryId: hmrcCat.id },
      update: { hmrcCategoryId: hmrcCat.id },
    });
  }
  console.log(`  ✓ ${CATEGORY_MAPPINGS.length} category mappings`);

  // --- Tax Quarters for tax year 2026 ---
  const TAX_YEAR = 2026;
  const quarters = quarterDefinitions(TAX_YEAR);
  const taxQuarterRecords: Array<{ id: string; quarter: number }> = [];

  for (const q of quarters) {
    const existing = await db.taxQuarter.findUnique({
      where: { businessId_taxYear_quarter: { businessId, taxYear: TAX_YEAR, quarter: q.quarter } },
    });
    if (existing) {
      taxQuarterRecords.push({ id: existing.id, quarter: q.quarter });
      continue;
    }
    // Set statuses: Q1/Q2 = CLOSED, Q3 = CURRENT, Q4 = OPEN
    const status = q.quarter <= 2 ? "CLOSED" : q.quarter === 3 ? "CURRENT" : "OPEN";
    const rec = await db.taxQuarter.create({
      data: {
        businessId,
        taxYear: TAX_YEAR,
        quarter: q.quarter,
        startDate: q.startDate,
        endDate: q.endDate,
        deadline: q.deadline,
        status,
      },
    });
    taxQuarterRecords.push({ id: rec.id, quarter: q.quarter });
  }
  console.log(`  ✓ ${taxQuarterRecords.length} tax quarters (TY ${TAX_YEAR})`);

  // --- HMRC Quotations (10) with categorized line items ---
  // Each quotation has line items with category + totalPence for income distribution.
  // Quotation totals are exact sums of line item subtotals.
  type HmrcLineItem = { category: string; description: string; quantity: number; unit: string; unitCostPence?: bigint; labourHours?: number; labourRatePencePerHour?: bigint; subtotalPence: bigint; totalPence: bigint };
  type HmrcQuote = { clientIdx: number; title: string; description: string; tradeType: string; issuedAt: Date; items: HmrcLineItem[] };

  const HMRC_QUOTATIONS: HmrcQuote[] = [
    // Q1 quotes (issued Apr-Jun 2025)
    {
      clientIdx: 0, title: "Flat Roof EPDM — 45 Oakwood Drive", description: "Full strip and re-cover of flat roof with EPDM membrane.", tradeType: "Roofing",
      issuedAt: qDate(1, 0, 15),
      items: [
        { category: "MATERIAL", description: "EPDM Rubber Membrane — 30m²", quantity: 30, unit: "m²", unitCostPence: 2800n, subtotalPence: 84000n, totalPence: 84000n },
        { category: "MATERIAL", description: "Timber firring strips", quantity: 20, unit: "m", unitCostPence: 350n, subtotalPence: 7000n, totalPence: 7000n },
        { category: "LABOUR", description: "Roof strip-out", quantity: 8, unit: "hrs", labourHours: 8, labourRatePencePerHour: 4500n, subtotalPence: 36000n, totalPence: 36000n },
        { category: "LABOUR", description: "EPDM installation", quantity: 10, unit: "hrs", labourHours: 10, labourRatePencePerHour: 5000n, subtotalPence: 50000n, totalPence: 50000n },
        { category: "DISPOSAL", description: "Skip hire", quantity: 1, unit: "lot", unitCostPence: 28000n, subtotalPence: 28000n, totalPence: 28000n },
      ],
    },
    {
      clientIdx: 2, title: "Warehouse Roof Panels — Phase 1", description: "Replace damaged roof panels on warehouse unit.", tradeType: "Roofing",
      issuedAt: qDate(1, 1, 10),
      items: [
        { category: "MATERIAL", description: "Profiled steel roof sheets — 40m²", quantity: 40, unit: "m²", unitCostPence: 3500n, subtotalPence: 140000n, totalPence: 140000n },
        { category: "MATERIAL", description: "Fixings, clips & flashings", quantity: 1, unit: "lot", unitCostPence: 15000n, subtotalPence: 15000n, totalPence: 15000n },
        { category: "LABOUR", description: "Panel removal & replacement", quantity: 12, unit: "hrs", labourHours: 12, labourRatePencePerHour: 5500n, subtotalPence: 66000n, totalPence: 66000n },
        { category: "EQUIPMENT", description: "Cherry picker hire — 2 days", quantity: 2, unit: "days", unitCostPence: 35000n, subtotalPence: 70000n, totalPence: 70000n },
      ],
    },
    {
      clientIdx: 4, title: "Fire Door Inspection & Remedials", description: "Quarterly fire safety inspection plus door remedials.", tradeType: "Fire Safety",
      issuedAt: qDate(1, 2, 5),
      items: [
        { category: "LABOUR", description: "Fire door inspection (12 doors)", quantity: 4, unit: "hrs", labourHours: 4, labourRatePencePerHour: 5000n, subtotalPence: 20000n, totalPence: 20000n },
        { category: "LABOUR", description: "Door closer adjustment", quantity: 3, unit: "hrs", labourHours: 3, labourRatePencePerHour: 5000n, subtotalPence: 15000n, totalPence: 15000n },
        { category: "MATERIAL", description: "Fire door seals (intumescent)", quantity: 12, unit: "ea", unitCostPence: 850n, subtotalPence: 10200n, totalPence: 10200n },
        { category: "MATERIAL", description: "Door closers (replacement)", quantity: 3, unit: "ea", unitCostPence: 6500n, subtotalPence: 19500n, totalPence: 19500n },
      ],
    },
    // Q2 quotes (issued Jul-Sep 2025)
    {
      clientIdx: 1, title: "Office Re-Wire — 12 Princess Street", description: "Partial re-wire of office space including new consumer unit.", tradeType: "Electrical",
      issuedAt: qDate(2, 0, 14),
      items: [
        { category: "MATERIAL", description: "New consumer unit (12-way)", quantity: 1, unit: "ea", unitCostPence: 18500n, subtotalPence: 18500n, totalPence: 18500n },
        { category: "LABOUR", description: "Ring main installation — 2 circuits", quantity: 16, unit: "hrs", labourHours: 16, labourRatePencePerHour: 5500n, subtotalPence: 88000n, totalPence: 88000n },
        { category: "LABOUR", description: "LED lighting circuit", quantity: 8, unit: "hrs", labourHours: 8, labourRatePencePerHour: 5000n, subtotalPence: 40000n, totalPence: 40000n },
        { category: "LABOUR", description: "Testing & certification (EICR)", quantity: 4, unit: "hrs", labourHours: 4, labourRatePencePerHour: 5500n, subtotalPence: 22000n, totalPence: 22000n },
      ],
    },
    {
      clientIdx: 5, title: "Plot 14-15 Roofing Package", description: "Roofing package for two 3-bed semi-detached houses.", tradeType: "Roofing",
      issuedAt: qDate(2, 1, 1),
      items: [
        { category: "MATERIAL", description: "Roof trusses (pre-fab)", quantity: 24, unit: "ea", unitCostPence: 18500n, subtotalPence: 444000n, totalPence: 444000n },
        { category: "MATERIAL", description: "Breathable membrane", quantity: 200, unit: "m²", unitCostPence: 350n, subtotalPence: 70000n, totalPence: 70000n },
        { category: "LABOUR", description: "Truss installation", quantity: 24, unit: "hrs", labourHours: 24, labourRatePencePerHour: 5000n, subtotalPence: 120000n, totalPence: 120000n },
        { category: "LABOUR", description: "Tile laying", quantity: 32, unit: "hrs", labourHours: 32, labourRatePencePerHour: 5000n, subtotalPence: 160000n, totalPence: 160000n },
        { category: "EQUIPMENT", description: "Scaffolding hire — 4 weeks", quantity: 4, unit: "wks", unitCostPence: 95000n, subtotalPence: 380000n, totalPence: 380000n },
      ],
    },
    {
      clientIdx: 3, title: "Bathroom Renovation — 7 Rose Lane", description: "Full bathroom rip-out and refit.", tradeType: "Plumbing",
      issuedAt: qDate(2, 2, 10),
      items: [
        { category: "MATERIAL", description: "Bathroom suite (bath, WC, basin)", quantity: 1, unit: "lot", unitCostPence: 280000n, subtotalPence: 280000n, totalPence: 280000n },
        { category: "MATERIAL", description: "Ceramic tiles — 15m²", quantity: 15, unit: "m²", unitCostPence: 4500n, subtotalPence: 67500n, totalPence: 67500n },
        { category: "LABOUR", description: "Rip-out & disposal", quantity: 6, unit: "hrs", labourHours: 6, labourRatePencePerHour: 4000n, subtotalPence: 24000n, totalPence: 24000n },
        { category: "LABOUR", description: "Tiling", quantity: 10, unit: "hrs", labourHours: 10, labourRatePencePerHour: 4500n, subtotalPence: 45000n, totalPence: 45000n },
        { category: "LABOUR", description: "Suite install & plumbing", quantity: 8, unit: "hrs", labourHours: 8, labourRatePencePerHour: 5500n, subtotalPence: 44000n, totalPence: 44000n },
        { category: "DISPOSAL", description: "Skip hire", quantity: 1, unit: "lot", unitCostPence: 25000n, subtotalPence: 25000n, totalPence: 25000n },
      ],
    },
    // Q3 quotes (issued Oct-Dec 2025)
    {
      clientIdx: 6, title: "Commercial Roof — 15 King Street", description: "Complete roof replacement on commercial unit.", tradeType: "Roofing",
      issuedAt: qDate(3, 0, 8),
      items: [
        { category: "MATERIAL", description: "Composite insulated panels — 500m²", quantity: 500, unit: "m²", unitCostPence: 12000n, subtotalPence: 6000000n, totalPence: 6000000n },
        { category: "MATERIAL", description: "Steel purlins & flashings", quantity: 1, unit: "lot", unitCostPence: 1800000n, subtotalPence: 1800000n, totalPence: 1800000n },
        { category: "LABOUR", description: "Old roof strip-out", quantity: 40, unit: "hrs", labourHours: 40, labourRatePencePerHour: 5500n, subtotalPence: 220000n, totalPence: 220000n },
        { category: "LABOUR", description: "Steel erection", quantity: 48, unit: "hrs", labourHours: 48, labourRatePencePerHour: 6000n, subtotalPence: 288000n, totalPence: 288000n },
        { category: "EQUIPMENT", description: "Mobile crane hire — 3 days", quantity: 3, unit: "days", unitCostPence: 450000n, subtotalPence: 1350000n, totalPence: 1350000n },
      ],
    },
    {
      clientIdx: 7, title: "Hotel Lobby Floor Tiling", description: "Replace carpet tiles in lobby with porcelain.", tradeType: "Flooring",
      issuedAt: qDate(3, 1, 12),
      items: [
        { category: "MATERIAL", description: "Porcelain floor tiles — 120m²", quantity: 120, unit: "m²", unitCostPence: 5500n, subtotalPence: 660000n, totalPence: 660000n },
        { category: "MATERIAL", description: "Self-levelling compound", quantity: 120, unit: "m²", unitCostPence: 650n, subtotalPence: 78000n, totalPence: 78000n },
        { category: "LABOUR", description: "Carpet removal & floor prep", quantity: 10, unit: "hrs", labourHours: 10, labourRatePencePerHour: 4000n, subtotalPence: 40000n, totalPence: 40000n },
        { category: "LABOUR", description: "Porcelain tile laying", quantity: 16, unit: "hrs", labourHours: 16, labourRatePencePerHour: 5500n, subtotalPence: 88000n, totalPence: 88000n },
        { category: "DISPOSAL", description: "Old carpet disposal", quantity: 1, unit: "lot", unitCostPence: 18000n, subtotalPence: 18000n, totalPence: 18000n },
      ],
    },
    {
      clientIdx: 0, title: "Guttering & Downpipe Replacement", description: "Replace cast iron gutters with UPVC.", tradeType: "Roofing",
      issuedAt: qDate(3, 2, 3),
      items: [
        { category: "MATERIAL", description: "UPVC guttering — 12m", quantity: 12, unit: "m", unitCostPence: 1200n, subtotalPence: 14400n, totalPence: 14400n },
        { category: "MATERIAL", description: "Downpipes — 2× 3m", quantity: 6, unit: "m", unitCostPence: 950n, subtotalPence: 5700n, totalPence: 5700n },
        { category: "LABOUR", description: "Strip old & fix new", quantity: 6, unit: "hrs", labourHours: 6, labourRatePencePerHour: 4500n, subtotalPence: 27000n, totalPence: 27000n },
      ],
    },
    // Q4 quote (issued Jan 2026)
    {
      clientIdx: 4, title: "Q4 Fire Alarm Service", description: "Scheduled quarterly fire alarm service.", tradeType: "Fire Safety",
      issuedAt: qDate(4, 0, 15),
      items: [
        { category: "LABOUR", description: "Fire alarm panel test", quantity: 2, unit: "hrs", labourHours: 2, labourRatePencePerHour: 5500n, subtotalPence: 11000n, totalPence: 11000n },
        { category: "LABOUR", description: "Call point test (18 units)", quantity: 2, unit: "hrs", labourHours: 2, labourRatePencePerHour: 5000n, subtotalPence: 10000n, totalPence: 10000n },
        { category: "MATERIAL", description: "Replacement batteries", quantity: 1, unit: "lot", unitCostPence: 3500n, subtotalPence: 3500n, totalPence: 3500n },
      ],
    },
    // Extra Q1 quote for volume
    {
      clientIdx: 3, title: "Kitchen Re-Plumb & Boiler Move", description: "Move boiler from kitchen to utility room.", tradeType: "Plumbing",
      issuedAt: qDate(1, 2, 20),
      items: [
        { category: "MATERIAL", description: "Copper pipe & fittings", quantity: 1, unit: "lot", unitCostPence: 8500n, subtotalPence: 8500n, totalPence: 8500n },
        { category: "LABOUR", description: "Gas pipework extension", quantity: 4, unit: "hrs", labourHours: 4, labourRatePencePerHour: 6000n, subtotalPence: 24000n, totalPence: 24000n },
        { category: "LABOUR", description: "Water & waste relocation", quantity: 4, unit: "hrs", labourHours: 4, labourRatePencePerHour: 5500n, subtotalPence: 22000n, totalPence: 22000n },
        { category: "SUBCONTRACTOR", description: "Gas safe engineer sign-off", quantity: 1, unit: "lot", unitCostPence: 12000n, subtotalPence: 12000n, totalPence: 12000n },
      ],
    },
  ];

  // Track created HMRC quotation IDs and their totals for invoice linking
  const hmrcQuoteRecords: Array<{ id: string; grandTotalPence: bigint; issuedAt: Date; clientIdx: number }> = [];

  for (const q of HMRC_QUOTATIONS) {
    quoteCounter++;
    const clientId = clientRecords[q.clientIdx]?.id;
    const quoteNumber = `QT-${String(quoteCounter).padStart(5, "0")}-2026`;

    const existing = await db.quotation.findFirst({
      where: { businessId, quoteNumber },
    });
    if (existing) {
      const total = existing.grandTotalPence ?? 0n;
      hmrcQuoteRecords.push({ id: existing.id, grandTotalPence: total, issuedAt: q.issuedAt, clientIdx: q.clientIdx });
      continue;
    }

    const grandTotal = q.items.reduce((s, i) => s + i.totalPence, 0n);
    const netTotal = grandTotal * 100n / 120n; // approximate net (20% VAT)
    const vatTotal = grandTotal - netTotal;

    const quote = await db.quotation.create({
      data: {
        businessId,
        clientId,
        quoteNumber,
        title: q.title,
        description: q.description,
        tradeType: q.tradeType,
        status: "ACCEPTED",
        issuedAt: q.issuedAt,
        validUntil: new Date(q.issuedAt.getTime() + 30 * 86400000),
        currency: "GBP",
        vatRateBp: 2000,
        labourMarkupBp: 0,
        materialMarkupBp: 0,
        isComputed: true,
        labourSubtotalPence: q.items.filter((i) => i.category === "LABOUR").reduce((s, i) => s + i.totalPence, 0n),
        materialSubtotalPence: q.items.filter((i) => i.category === "MATERIAL").reduce((s, i) => s + i.totalPence, 0n),
        equipmentSubtotalPence: q.items.filter((i) => i.category === "EQUIPMENT").reduce((s, i) => s + i.totalPence, 0n),
        disposalSubtotalPence: q.items.filter((i) => i.category === "DISPOSAL").reduce((s, i) => s + i.totalPence, 0n),
        travelSubtotalPence: 0n,
        otherSubtotalPence: 0n,
        markupTotalPence: 0n,
        overheadPence: 0n,
        contingencyPence: 0n,
        discountPence: 0n,
        netSubtotalPence: netTotal,
        vatAmountPence: vatTotal,
        grandTotalPence: grandTotal,
        createdById: userId,
      },
    });

    for (let i = 0; i < q.items.length; i++) {
      const item = q.items[i];
      await db.quotationLineItem.create({
        data: {
          quotationId: quote.id,
          category: item.category as never,
          description: item.description,
          quantity: item.quantity,
          unit: item.unit,
          unitCostPence: item.unitCostPence ?? null,
          labourHours: item.labourHours ?? null,
          labourRatePencePerHour: item.labourRatePencePerHour ?? null,
          sortOrder: i,
          isConfirmed: true,
          subtotalPence: item.subtotalPence,
          totalPence: item.totalPence,
        },
      });
    }

    hmrcQuoteRecords.push({ id: quote.id, grandTotalPence: grandTotal, issuedAt: q.issuedAt, clientIdx: q.clientIdx });
  }

  // Update quote sequence
  await db.business.update({
    where: { id: businessId },
    data: { quoteSeq: quoteCounter },
  });
  console.log(`  ✓ ${HMRC_QUOTATIONS.length} HMRC quotations (seq: ${quoteCounter})`);

  // --- HMRC Invoices (10) linked to quotations via sourceQuotationId ---
  // Cash/accruals mismatch: Q11 & Q12 issued Q1 paid Q2; Q14 issued Q2 paid Q3
  type HmrcInvoice = {
    quoteIdx: number; // index into hmrcQuoteRecords
    invoiceNumber: string;
    issuedAt: Date;
    paidAt: Date;
    status: string;
    title: string;
    description: string;
  };

  const HMRC_INVOICES: HmrcInvoice[] = [
    // Q1 invoices (3 paid in Q1, 2 paid in Q2 — accruals mismatch)
    { quoteIdx: 0, invoiceNumber: "INV-10001-2026", issuedAt: qDate(1, 0, 20), paidAt: qDate(1, 1, 10), status: "PAID", title: "Flat Roof EPDM — 45 Oakwood Drive", description: "Completed EPDM flat roof replacement." },
    { quoteIdx: 1, invoiceNumber: "INV-10002-2026", issuedAt: qDate(1, 1, 15), paidAt: qDate(1, 2, 5), status: "PAID", title: "Warehouse Roof Panels — Phase 1", description: "Completed warehouse roof panel replacement." },
    { quoteIdx: 2, invoiceNumber: "INV-10003-2026", issuedAt: qDate(1, 2, 10), paidAt: qDate(1, 2, 25), status: "PAID", title: "Fire Door Inspection & Remedials", description: "Q1 fire safety inspection completed." },
    // Issued Q1, paid Q2 (cash/accruals mismatch)
    { quoteIdx: 9, invoiceNumber: "INV-10004-2026", issuedAt: qDate(1, 2, 22), paidAt: qDate(2, 0, 15), status: "PAID", title: "Kitchen Re-Plumb & Boiler Move", description: "Boiler relocation completed." },
    { quoteIdx: 0, invoiceNumber: "INV-10005-2026", issuedAt: qDate(1, 0, 25), paidAt: qDate(2, 1, 5), status: "PAID", title: "Guttering & Downpipe — Phase 2", description: "Additional guttering work." },
    // Q2 invoices (3 in Q2, 1 paid in Q3)
    { quoteIdx: 3, invoiceNumber: "INV-10006-2026", issuedAt: qDate(2, 0, 20), paidAt: qDate(2, 1, 15), status: "PAID", title: "Office Re-Wire — 12 Princess Street", description: "Electrical re-wire completed." },
    { quoteIdx: 4, invoiceNumber: "INV-10007-2026", issuedAt: qDate(2, 1, 10), paidAt: qDate(2, 2, 5), status: "PAID", title: "Plot 14-15 Roofing Package", description: "Roofing package progress claim." },
    { quoteIdx: 5, invoiceNumber: "INV-10008-2026", issuedAt: qDate(2, 2, 15), paidAt: qDate(3, 0, 10), status: "PAID", title: "Bathroom Renovation — 7 Rose Lane", description: "Bathroom refit completed." },
    // Q3 invoices (2 in Q3)
    { quoteIdx: 6, invoiceNumber: "INV-10009-2026", issuedAt: qDate(3, 0, 20), paidAt: qDate(3, 1, 15), status: "PAID", title: "Commercial Roof — 15 King Street", description: "Commercial roof replacement completed." },
    { quoteIdx: 7, invoiceNumber: "INV-10010-2026", issuedAt: qDate(3, 1, 10), paidAt: qDate(3, 2, 5), status: "PAID", title: "Hotel Lobby Floor Tiling", description: "Lobby tiling completed." },
  ];

  const hmrcInvRecords: Array<{ id: string; grandTotalPence: bigint; paidAt: Date; issuedAt: Date }> = [];

  for (const inv of HMRC_INVOICES) {
    const existing = await db.invoice.findFirst({
      where: { businessId, invoiceNumber: inv.invoiceNumber },
    });
    if (existing) {
      hmrcInvRecords.push({ id: existing.id, grandTotalPence: existing.grandTotalPence ?? 0n, paidAt: existing.paidAt ?? inv.paidAt, issuedAt: existing.issuedAt ?? inv.issuedAt });
      continue;
    }

    const quote = hmrcQuoteRecords[inv.quoteIdx];
    if (!quote) continue;
    const clientId = clientRecords[quote.clientIdx]?.id;
    const grandTotal = quote.grandTotalPence;
    const netTotal = grandTotal * 100n / 120n;
    const vatTotal = grandTotal - netTotal;

    const invoice = await db.invoice.create({
      data: {
        businessId,
        organizationId: orgId,
        clientId,
        sourceQuotationId: quote.id,
        invoiceNumber: inv.invoiceNumber,
        type: "INVOICE",
        status: inv.status as never,
        title: inv.title,
        description: inv.description,
        currency: "GBP",
        isVatRegistered: true,
        vatNumber: "GB 123 4567 89",
        vatRateBp: 2000,
        issuedAt: inv.issuedAt,
        dueAt: new Date(inv.issuedAt.getTime() + 30 * 86400000),
        sentAt: new Date(inv.issuedAt.getTime() + 1 * 86400000),
        paidAt: inv.paidAt,
        isComputed: true,
        netSubtotalPence: netTotal,
        vatAmountPence: vatTotal,
        grandTotalPence: grandTotal,
        createdById: userId,
      },
    });

    // Create invoice line items mirroring the quotation line items
    const qItems = await db.quotationLineItem.findMany({
      where: { quotationId: quote.id },
      orderBy: { sortOrder: "asc" },
    });
    for (let i = 0; i < qItems.length; i++) {
      const li = qItems[i];
      await db.invoiceLineItem.create({
        data: {
          invoiceId: invoice.id,
          description: li.description,
          quantity: li.quantity,
          unit: li.unit,
          unitCostPence: li.unitCostPence,
          labourHours: li.labourHours,
          labourRatePencePerHour: li.labourRatePencePerHour,
          vatRateBp: 2000,
          sortOrder: i,
          isConfirmed: true,
          subtotalPence: li.subtotalPence,
          totalPence: li.totalPence,
        },
      });
    }

    // Record payment for PAID invoices
    if (inv.status === "PAID") {
      await db.invoicePayment.create({
        data: {
          invoiceId: invoice.id,
          businessId,
          amountPence: grandTotal,
          method: "BACS",
          reference: inv.invoiceNumber,
          receivedAt: inv.paidAt,
          recordedById: userId,
        },
      });
    }

    hmrcInvRecords.push({ id: invoice.id, grandTotalPence: grandTotal, paidAt: inv.paidAt, issuedAt: inv.issuedAt });
  }

  // Update invoice sequence
  await db.business.update({
    where: { id: businessId },
    data: { invoiceSeq: invCounter },
  });
  console.log(`  ✓ ${HMRC_INVOICES.length} HMRC invoices (seq: ${invCounter})`);

  // --- Credit Notes (2) ---
  const CREDIT_NOTES = [
    { invIdx: 0, creditNoteNumber: "CN-00001-2026", issuedAt: qDate(2, 0, 25), paidAt: qDate(2, 1, 5), amountPence: 25000n, reason: "Partial credit — material cost adjustment" },
    { invIdx: 6, creditNoteNumber: "CN-00002-2026", issuedAt: qDate(3, 0, 15), paidAt: qDate(3, 1, 10), amountPence: 15000n, reason: "Credit — reduced scope on tiling" },
  ];

  for (const cn of CREDIT_NOTES) {
    const existing = await db.invoice.findFirst({
      where: { businessId, invoiceNumber: cn.creditNoteNumber },
    });
    if (existing) continue;

    const originalInv = hmrcInvRecords[cn.invIdx];
    if (!originalInv) continue;

    await db.invoice.create({
      data: {
        businessId,
        organizationId: orgId,
        sourceQuotationId: hmrcQuoteRecords[HMRC_INVOICES[cn.invIdx].quoteIdx]?.id,
        creditNoteOfId: originalInv.id,
        invoiceNumber: cn.creditNoteNumber,
        type: "CREDIT_NOTE",
        status: "SENT",
        title: `Credit Note — ${cn.reason}`,
        description: cn.reason,
        currency: "GBP",
        isVatRegistered: true,
        vatNumber: "GB 123 4567 89",
        vatRateBp: 2000,
        issuedAt: cn.issuedAt,
        sentAt: new Date(cn.issuedAt.getTime() + 1 * 86400000),
        paidAt: cn.paidAt,
        isComputed: true,
        netSubtotalPence: cn.amountPence * 100n / 120n,
        vatAmountPence: cn.amountPence - cn.amountPence * 100n / 120n,
        grandTotalPence: cn.amountPence,
        creditNoteReason: cn.reason,
        createdById: userId,
      },
    });
  }
  console.log(`  ✓ ${CREDIT_NOTES.length} credit notes`);

  // --- Production Edge Cases ---
  // These exercise code paths that real businesses hit but happy-path tests miss.

  // 1. Invoice WITHOUT sourceQuotationId — falls to "uncategorised income"
  const edgeUnlinkedInv1Number = "INV-10011-2026";
  const edgeUnlinkedInv1Exists = await db.invoice.findFirst({ where: { businessId, invoiceNumber: edgeUnlinkedInv1Number } });
  if (!edgeUnlinkedInv1Exists) {
    const edgeClientId1 = clientRecords[1]?.id;
    const edgeInv1 = await db.invoice.create({
      data: {
        businessId,
        organizationId: orgId,
        clientId: edgeClientId1,
        // NO sourceQuotationId — uncategorised
        invoiceNumber: edgeUnlinkedInv1Number,
        type: "INVOICE",
        status: "PAID",
        title: "Additional wiring — unlinked",
        description: "Extra socket installation, not from original quote.",
        currency: "GBP",
        isVatRegistered: true,
        vatNumber: "GB 123 4567 89",
        vatRateBp: 2000,
        issuedAt: qDate(2, 0, 28),
        dueAt: new Date(qDate(2, 0, 28).getTime() + 30 * 86400000),
        sentAt: new Date(qDate(2, 0, 28).getTime() + 1 * 86400000),
        paidAt: qDate(2, 1, 20),
        isComputed: true,
        netSubtotalPence: 8333n,
        vatAmountPence: 1667n,
        grandTotalPence: 10000n,
        createdById: userId,
      },
    });
    await db.invoicePayment.create({
      data: { invoiceId: edgeInv1.id, businessId, amountPence: 10000n, method: "BACS", reference: edgeUnlinkedInv1Number, receivedAt: qDate(2, 1, 20), recordedById: userId },
    });
  }

  // 2. PARTIAL invoice — counts toward income (status not excluded)
  const edgePartialInvNumber = "INV-10012-2026";
  const edgePartialInvExists = await db.invoice.findFirst({ where: { businessId, invoiceNumber: edgePartialInvNumber } });
  if (!edgePartialInvExists) {
    const edgeQuote2 = hmrcQuoteRecords[7]; // Q3 quote (Hotel Lobby)
    const edgeClientId2 = clientRecords[7]?.id;
    const edgeInv2 = await db.invoice.create({
      data: {
        businessId,
        organizationId: orgId,
        clientId: edgeClientId2,
        sourceQuotationId: edgeQuote2?.id,
        invoiceNumber: edgePartialInvNumber,
        type: "INVOICE",
        status: "PARTIAL",
        title: "Hotel Lobby — partial payment",
        description: "Client paid 60% upfront, balance pending.",
        currency: "GBP",
        isVatRegistered: true,
        vatNumber: "GB 123 4567 89",
        vatRateBp: 2000,
        issuedAt: qDate(3, 0, 25),
        dueAt: new Date(qDate(3, 0, 25).getTime() + 30 * 86400000),
        sentAt: new Date(qDate(3, 0, 25).getTime() + 1 * 86400000),
        paidAt: qDate(3, 1, 15),
        isComputed: true,
        netSubtotalPence: 58333n,
        vatAmountPence: 11667n,
        grandTotalPence: 70000n,
        createdById: userId,
      },
    });
    // Partial payment — only 60%
    await db.invoicePayment.create({
      data: { invoiceId: edgeInv2.id, businessId, amountPence: 42000n, method: "BACS", reference: `${edgePartialInvNumber} part`, receivedAt: qDate(3, 1, 15), recordedById: userId },
    });
  }

  // 3. OVERDUE invoice — counts in accruals (issuedAt), NOT in cash (no paidAt)
  const edgeOverdueInvNumber = "INV-10013-2026";
  const edgeOverdueInvExists = await db.invoice.findFirst({ where: { businessId, invoiceNumber: edgeOverdueInvNumber } });
  if (!edgeOverdueInvExists) {
    const edgeQuote3 = hmrcQuoteRecords[8]; // Q3 quote (Guttering)
    const edgeClientId3 = clientRecords[0]?.id;
    await db.invoice.create({
      data: {
        businessId,
        organizationId: orgId,
        clientId: edgeClientId3,
        sourceQuotationId: edgeQuote3?.id,
        invoiceNumber: edgeOverdueInvNumber,
        type: "INVOICE",
        status: "OVERDUE",
        title: "Guttering — overdue",
        description: "Client has not paid. Invoice overdue.",
        currency: "GBP",
        isVatRegistered: true,
        vatNumber: "GB 123 4567 89",
        vatRateBp: 2000,
        issuedAt: qDate(3, 1, 5),
        dueAt: new Date(qDate(3, 1, 5).getTime() + 30 * 86400000),
        sentAt: new Date(qDate(3, 1, 5).getTime() + 1 * 86400000),
        // NO paidAt — unpaid
        isComputed: true,
        netSubtotalPence: 20833n,
        vatAmountPence: 4167n,
        grandTotalPence: 25000n,
        createdById: userId,
      },
    });
  }

  // 4. Credit note WITHOUT source quotation — still reduces income
  const edgeCnUnlinkedNumber = "CN-00003-2026";
  const edgeCnUnlinkedExists = await db.invoice.findFirst({ where: { businessId, invoiceNumber: edgeCnUnlinkedNumber } });
  if (!edgeCnUnlinkedExists) {
    await db.invoice.create({
      data: {
        businessId,
        organizationId: orgId,
        // NO sourceQuotationId
        invoiceNumber: edgeCnUnlinkedNumber,
        type: "CREDIT_NOTE",
        status: "SENT",
        title: "Credit note — unlinked",
        description: "Goodwill credit, no original quote.",
        currency: "GBP",
        isVatRegistered: true,
        vatNumber: "GB 123 4567 89",
        vatRateBp: 2000,
        issuedAt: qDate(2, 2, 10),
        sentAt: new Date(qDate(2, 2, 10).getTime() + 1 * 86400000),
        paidAt: qDate(2, 2, 15),
        isComputed: true,
        netSubtotalPence: 4167n,
        vatAmountPence: 833n,
        grandTotalPence: 5000n,
        creditNoteReason: "Goodwill gesture — no linked quotation",
        createdById: userId,
      },
    });
  }

  // 5. VOID credit note — should be EXCLUDED from totals
  const edgeCnVoidNumber = "CN-00004-2026";
  const edgeCnVoidExists = await db.invoice.findFirst({ where: { businessId, invoiceNumber: edgeCnVoidNumber } });
  if (!edgeCnVoidExists) {
    const originalInv = hmrcInvRecords[8]; // Q3 commercial roof invoice
    await db.invoice.create({
      data: {
        businessId,
        organizationId: orgId,
        sourceQuotationId: hmrcQuoteRecords[6]?.id,
        creditNoteOfId: originalInv?.id,
        invoiceNumber: edgeCnVoidNumber,
        type: "CREDIT_NOTE",
        status: "VOID",
        title: "Credit note — voided",
        description: "Raised in error, immediately voided.",
        currency: "GBP",
        isVatRegistered: true,
        vatNumber: "GB 123 4567 89",
        vatRateBp: 2000,
        issuedAt: qDate(3, 1, 20),
        sentAt: new Date(qDate(3, 1, 20).getTime() + 1 * 86400000),
        voidedAt: qDate(3, 1, 21),
        voidReason: "Raised in error",
        isComputed: true,
        netSubtotalPence: 8333n,
        vatAmountPence: 1667n,
        grandTotalPence: 10000n,
        creditNoteReason: "Raised in error, voided",
        createdById: userId,
      },
    });
  }

  console.log("  ✓ 5 production edge cases (unlinked inv, partial, overdue, unlinked CN, void CN)");

  // --- Business Expenses (12 across quarters) ---
  const catIdByName = new Map(HMRC_CATEGORIES.map((c) => [c.name, c.id]));

  type SeedExpense = { quarter: number; description: string; categoryName: string; amountPence: bigint; dateOffset: { month: number; day: number } };
  const SEED_EXPENSES: SeedExpense[] = [
    // Q1 (Apr-Jul 2025)
    { quarter: 1, description: "Office rent — April", categoryName: "Office costs", amountPence: 30000n, dateOffset: { month: 0, day: 1 } },
    { quarter: 1, description: "Office rent — May", categoryName: "Office costs", amountPence: 30000n, dateOffset: { month: 1, day: 1 } },
    { quarter: 1, description: "Office rent — June", categoryName: "Office costs", amountPence: 30000n, dateOffset: { month: 2, day: 1 } },
    { quarter: 1, description: "Diesel fuel — van", categoryName: "Travel costs", amountPence: 45000n, dateOffset: { month: 1, day: 15 } },
    { quarter: 1, description: "Safety boots (2 pairs)", categoryName: "Clothing and uniforms", amountPence: 17000n, dateOffset: { month: 0, day: 20 } },
    { quarter: 1, description: "Scaffold clips & fixings", categoryName: "Raw materials", amountPence: 12000n, dateOffset: { month: 2, day: 10 } },
    // Q2 (Jul-Oct 2025)
    { quarter: 2, description: "Scaffold hire — 4 weeks", categoryName: "Other business costs", amountPence: 35000n, dateOffset: { month: 0, day: 5 } },
    { quarter: 2, description: "Accountancy fees — Q2", categoryName: "Legal and professional fees", amountPence: 25000n, dateOffset: { month: 1, day: 1 } },
    { quarter: 2, description: "Power tool purchase", categoryName: "Other business costs", amountPence: 18000n, dateOffset: { month: 2, day: 10 } },
    // Q3 (Oct 2025-Jan 2026)
    { quarter: 3, description: "Mobile phone — Oct", categoryName: "Telephone, mobile and internet", amountPence: 6000n, dateOffset: { month: 0, day: 1 } },
    { quarter: 3, description: "Mobile phone — Nov", categoryName: "Telephone, mobile and internet", amountPence: 6000n, dateOffset: { month: 1, day: 1 } },
    { quarter: 3, description: "Mobile phone — Dec", categoryName: "Telephone, mobile and internet", amountPence: 6000n, dateOffset: { month: 2, day: 1 } },
    { quarter: 3, description: "Trade magazine subscription", categoryName: "Advertising, printing and stationery", amountPence: 2400n, dateOffset: { month: 0, day: 15 } },
    { quarter: 3, description: "Software licence — annual", categoryName: "Computer software", amountPence: 12000n, dateOffset: { month: 1, day: 1 } },
    { quarter: 3, description: "Van fuel — November", categoryName: "Travel costs", amountPence: 32000n, dateOffset: { month: 1, day: 20 } },
    // Q4 (Jan-Apr 2026)
    { quarter: 4, description: "PPE replenishment", categoryName: "Clothing and uniforms", amountPence: 9500n, dateOffset: { month: 0, day: 10 } },
  ];

  let expenseCount = 0;
  for (const exp of SEED_EXPENSES) {
    const tq = taxQuarterRecords.find((r) => r.quarter === exp.quarter);
    const hmrcCatId = catIdByName.get(exp.categoryName);
    if (!tq || !hmrcCatId) continue;

    const expenseDate = qDate(exp.quarter, exp.dateOffset.month, exp.dateOffset.day);

    // Skip if expense already exists (idempotent)
    const dup = await db.businessExpense.findFirst({
      where: { businessId, taxQuarterId: tq.id, description: exp.description },
    });
    if (dup) continue;

    await db.businessExpense.create({
      data: {
        businessId,
        taxQuarterId: tq.id,
        hmrcCategoryId: hmrcCatId,
        date: expenseDate,
        description: exp.description,
        amountPence: exp.amountPence,
      },
    });
    expenseCount++;
  }
  console.log(`  ✓ ${expenseCount} business expenses`);

  // =========================================================================
  // Self Assessment Mock Data — Tax adjustments, supplementary pages,
  // personal details for end-to-end CSV export and Tax Pack testing.
  // Tax year 2026: 6 Apr 2025 – 5 Apr 2026
  // =========================================================================

  const SA_TAX_YEAR = 2026;

  // --- Update BusinessSettings with tax identity fields ---
  await db.businessSettings.update({
    where: { businessId },
    data: {
      utrNumber: "1234567890",
      nin: "QQ123456C",
      dateOfBirth: new Date(1985, 5, 15),
      businessDescription: "Roofing contractor — flat roofs, pitched roofs, repairs and maintenance",
      accountingMethod: "cash",
    },
  });
  console.log("  ✓ Tax identity (UTR, NIN, DOB, description)");

  // --- Tax Adjustment ---
  await db.taxAdjustment.upsert({
    where: { businessId_taxYear: { businessId, taxYear: SA_TAX_YEAR } },
    update: {
      employmentIncomePence: 850000n,      // £8,500 part-time PAYE
      savingsIncomePence: 120000n,         // £1,200 bank interest
      dividendsIncomePence: 45000n,        // £450 dividends
      propertyIncomePence: 0n,
      pensionContributionsPence: 24000n,   // £240 gross pension
      marriageAllowancePence: 0n,
      studentLoanPence: 0n,
      giftAidPence: 20000n,               // £200 Gift Aid
      taxAlreadyPaidPence: 170000n,        // £1,700 PAYE tax deducted
    },
    create: {
      businessId,
      taxYear: SA_TAX_YEAR,
      employmentIncomePence: 850000n,
      savingsIncomePence: 120000n,
      dividendsIncomePence: 45000n,
      propertyIncomePence: 0n,
      pensionContributionsPence: 24000n,
      marriageAllowancePence: 0n,
      studentLoanPence: 0n,
      giftAidPence: 20000n,
      taxAlreadyPaidPence: 170000n,
    },
  });
  console.log("  ✓ Tax adjustment");

  // --- Employment Income (2 records) ---
  const EMPLOYMENTS = [
    {
      employerName: "Leeds City Council",
      payeReference: "123/AB12345",
      taxCode: "1257L",
      dateStarted: new Date(2020, 8, 1),
      grossPayPence: 600000n,       // £6,000 gross
      taxDeductedPence: 120000n,    // £1,200 tax
      nicDeductedPence: 48000n,     // £480 NIC
      benefitsInKindPence: 0n,
      expensesBenefitPence: 0n,
      statutoryPaymentsPence: 0n,
    },
    {
      employerName: "Weekend Builders Ltd",
      payeReference: "678/CD67890",
      taxCode: "BR",
      dateStarted: new Date(2023, 3, 1),
      grossPayPence: 250000n,       // £2,500 gross
      taxDeductedPence: 50000n,     // £500 tax
      nicDeductedPence: 20000n,     // £200 NIC
      benefitsInKindPence: 0n,
      expensesBenefitPence: 0n,
      statutoryPaymentsPence: 0n,
    },
  ];

  for (const emp of EMPLOYMENTS) {
    const existing = await db.employmentIncome.findFirst({
      where: { businessId, taxYear: SA_TAX_YEAR, employerName: emp.employerName },
    });
    if (existing) continue;
    await db.employmentIncome.create({
      data: { businessId, taxYear: SA_TAX_YEAR, ...emp },
    });
  }
  console.log(`  ✓ ${EMPLOYMENTS.length} employment income records`);

  // --- Savings Income (3 records) ---
  const SAVINGS = [
    { sourceName: "HSBC Easy Access ISA", accountType: "TAXED_UK" as const, grossAmountPence: 65000n, taxDeductedPence: 13000n },
    { sourceName: "Nationwide Bond", accountType: "UNTAXED_UK" as const, grossAmountPence: 40000n, taxDeductedPence: 0n },
    { sourceName: "Santander Euro Deposit", accountType: "UNTAXED_FOREIGN" as const, grossAmountPence: 15000n, taxDeductedPence: 0n },
  ];

  for (const sav of SAVINGS) {
    const existing = await db.savingsIncome.findFirst({
      where: { businessId, taxYear: SA_TAX_YEAR, sourceName: sav.sourceName },
    });
    if (existing) continue;
    await db.savingsIncome.create({
      data: { businessId, taxYear: SA_TAX_YEAR, ...sav },
    });
  }
  console.log(`  ✓ ${SAVINGS.length} savings income records`);

  // --- Dividend Income (2 records) ---
  const DIVIDENDS = [
    { companyName: "Smith & Co Investments Ltd", shareClass: "Ordinary", amountPence: 30000n, taxCreditPence: 0n, paymentDate: new Date(2025, 10, 15) },
    { companyName: "TechVest Holdings plc", shareClass: "Ordinary", amountPence: 15000n, taxCreditPence: 0n, paymentDate: new Date(2026, 1, 20) },
  ];

  for (const div of DIVIDENDS) {
    const existing = await db.dividendIncome.findFirst({
      where: { businessId, taxYear: SA_TAX_YEAR, companyName: div.companyName },
    });
    if (existing) continue;
    await db.dividendIncome.create({
      data: { businessId, taxYear: SA_TAX_YEAR, ...div },
    });
  }
  console.log(`  ✓ ${DIVIDENDS.length} dividend income records`);

  // --- Property Income (2 records) ---
  const PROPERTIES = [
    {
      propertyAddress: "12 Elm Crescent, Leeds, LS7 4PQ",
      propertyType: "FHL" as const,
      rentReceivedPence: 720000n,     // £7,200/year rent
      premiumPence: 0n,
      reversePremiumPence: 0n,
      repairsPence: 48000n,           // £480 repairs
      agentFeesPence: 72000n,         // £720 agent fees (10%)
      insurancePence: 18000n,         // £180 insurance
      legalFeesPence: 0n,
      groundRentPence: 12000n,        // £120 ground rent
      mortgageInterestPence: 180000n, // £1,800 interest
      otherExpensesPence: 6000n,      // £60 misc
      isJointlyLet: false,
      rentARoomRelief: false,
    },
    {
      propertyAddress: "Flat 3, 45 Victoria Road, Leeds, LS6 1PF",
      propertyType: "OTHER_UK" as const,
      rentReceivedPence: 540000n,     // £5,400/year
      premiumPence: 0n,
      reversePremiumPence: 0n,
      repairsPence: 24000n,
      agentFeesPence: 54000n,
      insurancePence: 12000n,
      legalFeesPence: 0n,
      groundRentPence: 0n,
      mortgageInterestPence: 0n,
      otherExpensesPence: 0n,
      isJointlyLet: true,
      rentARoomRelief: false,
    },
  ];

  for (const prop of PROPERTIES) {
    const existing = await db.propertyIncome.findFirst({
      where: { businessId, taxYear: SA_TAX_YEAR, propertyAddress: prop.propertyAddress },
    });
    if (existing) continue;
    await db.propertyIncome.create({
      data: { businessId, taxYear: SA_TAX_YEAR, ...prop },
    });
  }
  console.log(`  ✓ ${PROPERTIES.length} property income records`);

  // --- Pension Contributions (2 records) ---
  const PENSIONS = [
    { providerName: "Aviva Personal Pension", schemeType: "RELIEF_AT_SOURCE" as const, grossAmountPence: 14400n, isOneOff: false },
    { providerName: "Scottish Widows SIPP", schemeType: "NET_PAY" as const, grossAmountPence: 9600n, isOneOff: false },
  ];

  for (const pen of PENSIONS) {
    const existing = await db.pensionContribution.findFirst({
      where: { businessId, taxYear: SA_TAX_YEAR, providerName: pen.providerName },
    });
    if (existing) continue;
    await db.pensionContribution.create({
      data: { businessId, taxYear: SA_TAX_YEAR, ...pen },
    });
  }
  console.log(`  ✓ ${PENSIONS.length} pension contribution records`);

  // --- Gift Aid Donations (2 records) ---
  const GIFT_AID = [
    { charityName: "Cancer Research UK", amountPence: 12000n, donationDate: new Date(2025, 5, 10) },
    { charityName: "WaterAid", amountPence: 8000n, donationDate: new Date(2025, 10, 22) },
  ];

  for (const ga of GIFT_AID) {
    const existing = await db.giftAidDonation.findFirst({
      where: { businessId, taxYear: SA_TAX_YEAR, charityName: ga.charityName },
    });
    if (existing) continue;
    await db.giftAidDonation.create({
      data: { businessId, taxYear: SA_TAX_YEAR, ...ga },
    });
  }
  console.log(`  ✓ ${GIFT_AID.length} Gift Aid donation records`);

  // --- Capital Gains (2 records) ---
  const CAPITAL_GAINS = [
    {
      assetDescription: "Shares in Acme Technologies plc",
      category: "LISTED_SHARES" as const,
      acquisitionDate: new Date(2022, 3, 15),
      acquisitionCostPence: 250000n,
      disposalDate: new Date(2025, 8, 20),
      disposalProceedsPence: 420000n,
      allowableCostsPence: 1500n,  // broker fees
    },
    {
      assetDescription: "Bitcoin — partial disposal",
      category: "CRYPTO" as const,
      acquisitionDate: new Date(2021, 0, 5),
      acquisitionCostPence: 80000n,
      disposalDate: new Date(2025, 11, 10),
      disposalProceedsPence: 150000n,
      allowableCostsPence: 0n,
    },
  ];

  for (const cg of CAPITAL_GAINS) {
    const existing = await db.capitalGain.findFirst({
      where: { businessId, taxYear: SA_TAX_YEAR, assetDescription: cg.assetDescription },
    });
    if (existing) continue;
    await db.capitalGain.create({
      data: { businessId, taxYear: SA_TAX_YEAR, ...cg },
    });
  }
  console.log(`  ✓ ${CAPITAL_GAINS.length} capital gain records`);

  // --- Capital Allowance Claims (2 records) ---
  const CAPITAL_ALLOWANCES = [
    {
      assetName: "Transit Van (2023 Ford Transit Custom)",
      allowanceType: "ZERO_EMISSION_VEHICLE" as const,
      originalCostPence: 3200000n,
      poolValuePence: 2240000n,
      claimAmountPence: 960000n,
    },
    {
      assetName: "Power Tools & Equipment",
      allowanceType: "AIA" as const,
      originalCostPence: 450000n,
      poolValuePence: 0n,
      claimAmountPence: 450000n,
    },
  ];

  for (const ca of CAPITAL_ALLOWANCES) {
    const existing = await db.capitalAllowanceClaim.findFirst({
      where: { businessId, taxYear: SA_TAX_YEAR, assetName: ca.assetName },
    });
    if (existing) continue;
    await db.capitalAllowanceClaim.create({
      data: { businessId, taxYear: SA_TAX_YEAR, ...ca },
    });
  }
  console.log(`  ✓ ${CAPITAL_ALLOWANCES.length} capital allowance claim records`);

  // --- HMRC Summary ---
  const hmrcCounts = await Promise.all([
    db.lineItemCategoryMapping.count({ where: { businessId } }),
    db.taxQuarter.count({ where: { businessId, taxYear: TAX_YEAR } }),
    db.invoice.count({ where: { businessId, sourceQuotationId: { not: null } } }),
    db.invoice.count({ where: { businessId, type: "CREDIT_NOTE" } }),
    db.businessExpense.count({ where: { businessId } }),
  ]);

  console.log("\n=== HMRC mock data summary ===");
  console.log(`  Category mappings: ${hmrcCounts[0]}`);
  console.log(`  Tax quarters:      ${hmrcCounts[1]}`);
  console.log(`  Linked invoices:   ${hmrcCounts[2]}`);
  console.log(`  Credit notes:      ${hmrcCounts[3]}`);
  console.log(`  Business expenses: ${hmrcCounts[4]}`);

  // --- Self Assessment Summary ---
  const saCounts = await Promise.all([
    db.employmentIncome.count({ where: { businessId, taxYear: SA_TAX_YEAR } }),
    db.savingsIncome.count({ where: { businessId, taxYear: SA_TAX_YEAR } }),
    db.dividendIncome.count({ where: { businessId, taxYear: SA_TAX_YEAR } }),
    db.propertyIncome.count({ where: { businessId, taxYear: SA_TAX_YEAR } }),
    db.pensionContribution.count({ where: { businessId, taxYear: SA_TAX_YEAR } }),
    db.giftAidDonation.count({ where: { businessId, taxYear: SA_TAX_YEAR } }),
    db.capitalGain.count({ where: { businessId, taxYear: SA_TAX_YEAR } }),
    db.capitalAllowanceClaim.count({ where: { businessId, taxYear: SA_TAX_YEAR } }),
  ]);

  console.log("\n=== Self Assessment mock data summary ===");
  console.log(`  Tax adjustment:        1`);
  console.log(`  Employment income:     ${saCounts[0]}`);
  console.log(`  Savings income:        ${saCounts[1]}`);
  console.log(`  Dividend income:       ${saCounts[2]}`);
  console.log(`  Property income:       ${saCounts[3]}`);
  console.log(`  Pension contributions: ${saCounts[4]}`);
  console.log(`  Gift Aid donations:    ${saCounts[5]}`);
  console.log(`  Capital gains:         ${saCounts[6]}`);
  console.log(`  Capital allowances:    ${saCounts[7]}`);

  // --- Summary ---
  const counts = await Promise.all([
    db.client.count({ where: { businessId } }),
    db.quotation.count({ where: { businessId } }),
    db.invoice.count({ where: { businessId } }),
    db.calendarEvent.count({ where: { businessId } }),
    db.emailRecord.count({ where: { businessId } }),
  ]);

  console.log("\n=== Mock data summary ===");
  console.log(`  Clients:       ${counts[0]}`);
  console.log(`  Quotations:    ${counts[1]}`);
  console.log(`  Invoices:      ${counts[2]}`);
  console.log(`  Calendar:      ${counts[3]}`);
  console.log(`  Email records: ${counts[4]}`);
  console.log("\nDone! Start the dev server with: npm run dev\n");
}

main()
  .catch((e) => {
    console.error("Mock data seed failed:", e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
