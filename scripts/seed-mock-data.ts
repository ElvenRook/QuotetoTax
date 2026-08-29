import { PrismaClient } from "@prisma/client";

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

const db = new PrismaClient();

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
