/**
 * Phase C.2 — QuickBooks Online push sync (src/server/qbo-push.ts).
 *
 * Coverage (no real network, no real DB):
 *   1. Money/date boundary — integer pence (BigInt) → exact 2dp numbers.
 *   2. TaxCodeRef mapping — S-ZERO/S-RR/S-STD and the P-* purchase side,
 *      unsupported rates fail loudly.
 *   3. DTO builders — customer / invoice / payment / bill / purchase payloads.
 *   4. Feature-flag gate — disabled or disconnected = no fetch, no row.
 *   5. Create-or-update idempotency — remoteId → GET SyncToken + POST
 *      ?operation=update, 404 → recreate, Fault 6000 → adopt, SYNCED payment
 *      → no-op.
 *   6. Error states — HTTP failures land in an ERROR row, never throw.
 *   7. Tenant isolation — every DAO query is scoped by businessId; realm id
 *      rides in the URL path.
 *   8. Cascades — invoice push pushes its client first and payments after;
 *      payment push pushes its invoice first (double-push guarded); bills
 *      cascade vendor → Bill → BillPayment leg.
 *   9. Account mapping — no universal defaults; blanks surface as ERROR.
 */
import { describe, it, expect, beforeEach, afterAll, vi } from "vitest";

// ---------------------------------------------------------------------------
// In-memory store shared with the @/server/db mock (vi.hoisted: factories run
// before module imports). Deliberately plain functions — vitest's
// restoreMocks: true resets vi.fn() implementations between tests, so nothing
// stateful may live in a vi.fn here.
// ---------------------------------------------------------------------------

interface LinkRow {
  businessId: string;
  entity: string;
  localId: string;
  status: string;
  remoteId: string | null;
  lastError: string | null;
  lastPushedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const store = vi.hoisted(() => ({
  settings: new Map<string, { qboPushEnabled: boolean; qboAccountMappingJson?: string | null }>(),
  connections: new Map<
    string,
    { providerUserId: string; expiresAt: Date; createdAt: Date; scope: string | null }
  >(),
  links: new Map<string, LinkRow>(),
  clients: new Map<string, Record<string, unknown>>(),
  invoices: new Map<string, Record<string, unknown>>(),
  payments: new Map<string, Record<string, unknown>>(),
  suppliers: new Map<string, Record<string, unknown>>(),
  bills: new Map<string, Record<string, unknown>>(),
  expenses: new Map<string, Record<string, unknown>>(),
  mileage: new Map<string, Record<string, unknown>>(),
  upsertCalls: [] as Array<{ businessId: string; entity: string; localId: string; status: string }>,
}));

vi.mock("server-only", () => ({}));
vi.mock("@/server/errors", () => ({
  ApiError: class ApiError extends Error {
    status: number;
    constructor(message: string, status: number) {
      super(message);
      this.name = "ApiError";
      this.status = status;
    }
  },
}));
vi.mock("@/lib/log", () => ({ log: () => {} }));
vi.mock("@/server/oauth", () => ({ getValidAccessToken: async () => "test-token" }));
vi.mock("@/server/import/quickbooks", () => ({
  QB_MINOR_VERSION: "75",
  getQbApiBase: async () => "https://sandbox-quickbooks.api.intuit.com/v3/company",
}));

vi.mock("@/server/db", () => {
  const linkKey = (businessId: string, entity: string, localId: string) =>
    `${businessId}|${entity}|${localId}`;

  return {
    db: {
      businessSettings: {
        findUnique: async ({ where }: { where: { businessId: string } }) => {
          const s = store.settings.get(where.businessId);
          return s
            ? { qboPushEnabled: s.qboPushEnabled, qboAccountMappingJson: s.qboAccountMappingJson ?? null }
            : null;
        },
      },
      oAuthConnection: {
        findUnique: async ({
          where,
        }: {
          where: { businessId_provider: { businessId: string; provider: string } };
        }) => {
          const { businessId, provider } = where.businessId_provider;
          const c = store.connections.get(`${businessId}|${provider}`);
          return c ? { ...c } : null;
        },
      },
      qboSyncLink: {
        findFirst: async ({
          where,
        }: {
          where: { businessId: string; entity: string; localId: string };
        }) => {
          const row = store.links.get(linkKey(where.businessId, where.entity, where.localId));
          return row ? { ...row } : null;
        },
        upsert: async ({
          where,
          create,
          update,
        }: {
          where: { businessId_entity_localId: { businessId: string; entity: string; localId: string } };
          create: Partial<LinkRow>;
          update: Partial<LinkRow>;
        }) => {
          const w = where.businessId_entity_localId;
          const k = linkKey(w.businessId, w.entity, w.localId);
          const existing = store.links.get(k);
          const row: LinkRow = existing
            ? { ...existing, ...update, updatedAt: new Date() }
            : {
                businessId: w.businessId,
                entity: w.entity,
                localId: w.localId,
                status: "PENDING",
                remoteId: null,
                lastError: null,
                lastPushedAt: null,
                createdAt: new Date(),
                updatedAt: new Date(),
                ...create,
              };
          store.links.set(k, row);
          store.upsertCalls.push({
            businessId: w.businessId,
            entity: w.entity,
            localId: w.localId,
            status: row.status,
          });
          return { ...row };
        },
      },
      client: {
        findFirst: async ({ where }: { where: { id: string; businessId: string } }) => {
          const row = store.clients.get(`${where.businessId}|${where.id}`);
          return row ? { ...row } : null;
        },
      },
      invoice: {
        findFirst: async ({ where }: { where: { id: string; businessId: string } }) => {
          const row = store.invoices.get(`${where.businessId}|${where.id}`);
          if (!row) return null;
          return {
            ...row,
            lineItems: ((row.lineItems as Array<Record<string, unknown>>) ?? []).map((l) => ({
              ...l,
            })),
          };
        },
      },
      invoicePayment: {
        findMany: async ({ where }: { where: { businessId: string; invoiceId: string } }) => {
          const out: Array<{ id: string }> = [];
          for (const p of store.payments.values()) {
            if (p.businessId === where.businessId && p.invoiceId === where.invoiceId) {
              out.push({ id: p.id as string });
            }
          }
          return out;
        },
        findFirst: async ({ where }: { where: { id: string; businessId: string } }) => {
          const row = store.payments.get(`${where.businessId}|${where.id}`);
          return row ? { ...row, invoice: { id: row.invoiceId, type: row.invoiceType } } : null;
        },
      },
      supplier: {
        findFirst: async ({ where }: { where: { id: string; businessId: string } }) => {
          const row = store.suppliers.get(`${where.businessId}|${where.id}`);
          return row ? { ...row } : null;
        },
      },
      supplierBill: {
        findFirst: async ({ where }: { where: { id: string; businessId: string } }) => {
          const row = store.bills.get(`${where.businessId}|${where.id}`);
          if (!row) return null;
          return {
            ...row,
            lineItems: ((row.lineItems as Array<Record<string, unknown>>) ?? []).map((l) => ({
              ...l,
            })),
            supplier: row.supplierId ? { id: row.supplierId } : null,
          };
        },
      },
      businessExpense: {
        findFirst: async ({ where }: { where: { id: string; businessId: string } }) => {
          const row = store.expenses.get(`${where.businessId}|${where.id}`);
          return row ? { ...row } : null;
        },
      },
      mileageLog: {
        findFirst: async ({ where }: { where: { id: string; businessId: string } }) => {
          const row = store.mileage.get(`${where.businessId}|${where.id}`);
          return row ? { ...row } : null;
        },
      },
    },
  };
});

import {
  qboAmount,
  qboDate,
  qboTaxCodeFor,
  QboPushError,
  buildQboCustomerPayload,
  buildQboVendorPayload,
  buildQboInvoicePayload,
  buildQboPaymentPayload,
  buildQboBillPayload,
  buildQboBillPaymentPayload,
  buildQboPurchasePayload,
  parseQboAccountMapping,
  DEFAULT_QBO_ACCOUNT_MAPPING,
  getQboAccountMapping,
  missingAccountCodes,
  expenseAccountIdFor,
  isQboPushEnabled,
  getQboSyncState,
  getQboPushHealth,
  pushClient,
  pushInvoice,
  pushPayment,
  pushSupplier,
  pushSupplierBill,
  pushExpense,
  pushMileage,
} from "@/server/qbo-push";

// ---------------------------------------------------------------------------
// Fixtures & helpers
// ---------------------------------------------------------------------------

const BIZ = "biz-1";
const OTHER_BIZ = "biz-2";
const REALM = "realm-abc";
const API_BASE = "https://sandbox-quickbooks.api.intuit.com/v3/company";

/** Complete mapping — invoice pushes need items; purchases need accounts. */
const MAPPED = JSON.stringify({
  labourItemId: "item-lab",
  materialsItemId: "item-mat",
  sundryItemId: "",
  expenseAccountId: "7",
  bankAccountId: "830",
});

let fetchMock: ReturnType<typeof vi.fn>;
const realFetch = globalThis.fetch;

function seedEnabled(businessId = BIZ, scope = "com.intuit.quickbooks.accounting") {
  store.settings.set(businessId, { qboPushEnabled: true });
  store.connections.set(`${businessId}|quickbooks`, {
    providerUserId: REALM,
    expiresAt: new Date(Date.now() + 3_600_000),
    createdAt: new Date("2026-09-01T00:00:00Z"),
    scope,
  });
}

function seedClient(id = "cli-1", businessId = BIZ, overrides: Record<string, unknown> = {}) {
  const row = {
    id,
    businessId,
    name: "  Acme Ltd  ",
    companyName: "Acme Holdings",
    email: "ap@acme.test",
    phone: "0113 496 0000",
    mobile: "+447700900123",
    website: null,
    vatNumber: "GB123456789",
    addressLine1: "1 High St",
    addressLine2: null,
    city: "Leeds",
    county: "West Yorkshire",
    postcode: "LS1 1AA",
    deletedAt: null,
    ...overrides,
  };
  store.clients.set(`${businessId}|${id}`, row);
  return row;
}

function seedInvoice(id = "inv-1", businessId = BIZ, overrides: Record<string, unknown> = {}) {
  const row = {
    id,
    businessId,
    clientId: null,
    invoiceNumber: "INV-00001-2026",
    type: "INVOICE",
    status: "SENT",
    currency: "GBP",
    issuedAt: new Date(2026, 9, 1),
    dueAt: new Date(2026, 9, 31),
    createdAt: new Date(2026, 8, 1),
    isCisReverseCharge: false,
    billToName: "Bob Builder",
    billToCompanyName: null,
    lineItems: [
      {
        id: "li-1",
        description: "Widgets",
        quantity: 2,
        unitCostPence: 5000n,
        labourHours: null,
        labourRatePencePerHour: null,
        vatRateBp: 2000,
        isConfirmed: true,
      },
    ],
    ...overrides,
  };
  store.invoices.set(`${businessId}|${id}`, row);
  return row;
}

function seedPayment(id = "pay-1", businessId = BIZ, overrides: Record<string, unknown> = {}) {
  const row = {
    id,
    businessId,
    invoiceId: "inv-1",
    invoiceType: "INVOICE",
    amountPence: 12000n,
    paymentRef: "BACS-001",
    reference: "Bank transfer",
    receivedAt: new Date(2026, 9, 5),
    ...overrides,
  };
  store.payments.set(`${businessId}|${id}`, row);
  return row;
}

function seedLink(
  businessId: string,
  entity: string,
  localId: string,
  overrides: Partial<LinkRow> = {},
) {
  store.links.set(`${businessId}|${entity}|${localId}`, {
    businessId,
    entity,
    localId,
    status: "SYNCED",
    remoteId: "remote-1",
    lastError: null,
    lastPushedAt: new Date("2026-10-01T10:00:00Z"),
    createdAt: new Date("2026-10-01T10:00:00Z"),
    updatedAt: new Date("2026-10-01T10:00:00Z"),
    ...overrides,
  });
}

function seedMapping(raw: string | null) {
  const existing = store.settings.get(BIZ);
  if (existing) existing.qboAccountMappingJson = raw;
  else store.settings.set(BIZ, { qboPushEnabled: false, qboAccountMappingJson: raw });
}

function seedSupplier(id = "sup-1", businessId = BIZ, overrides: Record<string, unknown> = {}) {
  const row = {
    id,
    businessId,
    name: "  Tools & Co  ",
    companyName: "Tools & Co Ltd",
    email: "ap@tools.test",
    phone: null,
    mobile: null,
    website: null,
    vatNumber: "GB999",
    addressLine1: null,
    addressLine2: null,
    city: null,
    county: null,
    postcode: null,
    ...overrides,
  };
  store.suppliers.set(`${businessId}|${id}`, row);
  return row;
}

function seedBill(id = "bill-1", businessId = BIZ, overrides: Record<string, unknown> = {}) {
  const row = {
    id,
    businessId,
    billNumber: "BILL-0001",
    supplierId: "sup-1",
    status: "AUTHORISED",
    dateIssued: new Date(2026, 9, 2),
    datePaid: null as Date | null,
    notes: "  Stationery run  ",
    totalPence: 5000n,
    lineItems: [
      {
        id: "bli-1",
        description: "Paper",
        quantity: 2,
        unitCostPence: 2000n,
        totalPence: 4000n,
        vatRateBp: 2000,
      },
    ],
    ...overrides,
  };
  store.bills.set(`${businessId}|${id}`, row);
  return row;
}

function seedExpense(id = "exp-1", businessId = BIZ, overrides: Record<string, unknown> = {}) {
  const row = {
    id,
    businessId,
    description: "  Site parking  ",
    date: new Date(2026, 9, 3),
    amountPence: 650n,
    vatRateBp: null as number | null,
    hmrcCategory: { code: "42" },
    ...overrides,
  };
  store.expenses.set(`${businessId}|${id}`, row);
  return row;
}

function seedMileage(id = "mlg-1", businessId = BIZ, overrides: Record<string, unknown> = {}) {
  const row = {
    id,
    businessId,
    date: new Date(2026, 9, 4),
    distanceMiles: 12,
    ratePerMilePence: 45,
    amountPence: 540n,
    purpose: "  Supplier visit  ",
    ...overrides,
  };
  store.mileage.set(`${businessId}|${id}`, row);
  return row;
}

interface FetchRes {
  status: number;
  body: unknown;
  headers?: Record<string, string>;
}

function toResponse(r: FetchRes) {
  const text = typeof r.body === "string" ? r.body : JSON.stringify(r.body);
  return {
    ok: r.status >= 200 && r.status < 300,
    status: r.status,
    headers: { get: (k: string) => r.headers?.[k.toLowerCase()] ?? null },
    text: async () => text,
  };
}

/** Queue canned fetch responses, consumed in order (throws if exhausted). */
function queue(...responses: Array<FetchRes | Error>) {
  fetchMock.mockImplementation(async () => {
    const next = responses.shift();
    if (!next) throw new Error("fetch called more times than queued responses");
    if (next instanceof Error) throw next;
    return toResponse(next);
  });
}

function call(i: number) {
  const [url, init] = fetchMock.mock.calls[i] as [
    string,
    { method: string; headers: Record<string, string>; body?: string },
  ];
  return {
    url,
    method: init.method,
    headers: init.headers,
    body: init.body ? (JSON.parse(init.body) as Record<string, unknown>) : null,
  };
}

function linkStatuses(entity: string, localId: string, businessId = BIZ): string[] {
  return store.upsertCalls
    .filter((c) => c.businessId === businessId && c.entity === entity && c.localId === localId)
    .map((c) => c.status);
}

/** QBO customer lookup via the query endpoint (adopt / bill-to resolve). */
function queryFound(rows: Array<Record<string, unknown>>, wrapper = "Customer"): FetchRes {
  return { status: 200, body: { QueryResponse: { [wrapper]: rows } } };
}

function queryEmpty(): FetchRes {
  return { status: 200, body: { QueryResponse: {} } };
}

/** Linked client so resolveInvoiceCustomer never needs a fetch. */
function seedSyncedClientLink(clientId = "cli-1", remoteId = "c-synced") {
  seedClient(clientId);
  seedLink(BIZ, "client", clientId, { remoteId });
}

beforeEach(() => {
  store.settings.clear();
  store.connections.clear();
  store.links.clear();
  store.clients.clear();
  store.invoices.clear();
  store.payments.clear();
  store.suppliers.clear();
  store.bills.clear();
  store.expenses.clear();
  store.mileage.clear();
  store.upsertCalls.length = 0;
  fetchMock = vi.fn();
  globalThis.fetch = fetchMock as unknown as typeof fetch;
});

afterAll(() => {
  globalThis.fetch = realFetch;
});

// ---------------------------------------------------------------------------
// 1. Money & date boundary
// ---------------------------------------------------------------------------

describe("money boundary (integer pence → exact decimal numbers)", () => {
  it("formats common pence values without floats", () => {
    expect(qboAmount(0n)).toBe(0);
    expect(qboAmount(5n)).toBe(0.05);
    expect(qboAmount(1234n)).toBe(12.34);
    expect(qboAmount(100000n)).toBe(1000);
    expect(qboAmount(1234)).toBe(12.34);
    expect(qboAmount(null)).toBe(0);
    expect(qboAmount(undefined)).toBe(0);
  });

  it("handles negatives — QBO accepts credit amounts as negatives", () => {
    expect(qboAmount(-250n)).toBe(-2.5);
  });

  it("serialises dates as YYYY-MM-DD in local time", () => {
    expect(qboDate(new Date(2026, 9, 4))).toBe("2026-10-04");
    expect(qboDate(new Date(2026, 0, 5))).toBe("2026-01-05");
  });
});

// ---------------------------------------------------------------------------
// 2. TaxCodeRef mapping
// ---------------------------------------------------------------------------

describe("tax code mapping", () => {
  it("maps supported UK sales (output) rates", () => {
    expect(qboTaxCodeFor(0)).toBe("S-ZERO");
    expect(qboTaxCodeFor(500)).toBe("S-RR");
    expect(qboTaxCodeFor(2000)).toBe("S-STD");
  });

  it("mirrors the purchase (input) side", () => {
    expect(qboTaxCodeFor(0, "purchase")).toBe("P-ZERO");
    expect(qboTaxCodeFor(500, "purchase")).toBe("P-RR");
    expect(qboTaxCodeFor(2000, "purchase")).toBe("P-STD");
  });

  it("returns null for no-VAT lines (TaxCodeRef omitted on the wire)", () => {
    expect(qboTaxCodeFor(null)).toBeNull();
    expect(qboTaxCodeFor(null, "purchase")).toBeNull();
  });

  it("throws loudly on unsupported rates instead of guessing", () => {
    expect(() => qboTaxCodeFor(750)).toThrow(QboPushError);
    expect(() => qboTaxCodeFor(1950)).toThrow(/Unsupported VAT rate 1950bp/);
    expect(() => qboTaxCodeFor(750, "purchase")).toThrow(QboPushError);
  });
});

// ---------------------------------------------------------------------------
// 3. DTO builders
// ---------------------------------------------------------------------------

describe("buildQboCustomerPayload", () => {
  it("trims fields and omits empty optionals", () => {
    const p = buildQboCustomerPayload({
      name: "  Acme Ltd  ",
      companyName: " Acme Holdings ",
      email: " a@b.test ",
      mobile: " +447700900123 ",
      phone: " 0113 000 0000 ",
      website: null,
      vatNumber: " GB123 ",
      addressLine1: " 1 High St ",
      city: " Leeds ",
      postcode: " LS1 1AA ",
    });
    expect(p.DisplayName).toBe("Acme Ltd");
    expect(p.CompanyName).toBe("Acme Holdings");
    expect(p.PrimaryEmailAddr).toEqual({ Address: "a@b.test" });
    expect(p.PrimaryPhone).toEqual({ FreeFormNumber: "0113 000 0000" });
    expect(p.Mobile).toEqual({ FreeFormNumber: "+447700900123" });
    expect(p.WebAddr).toBeUndefined();
    expect(p.TaxIdentifier).toBe("GB123");
    expect(p.BillAddr).toEqual({ Line1: "1 High St", City: "Leeds", PostalCode: "LS1 1AA" });
  });

  it("never emits an empty DisplayName and drops empty address blocks", () => {
    expect(buildQboCustomerPayload({ name: "   " }).DisplayName).toBe("Unnamed contact");
    expect(buildQboCustomerPayload({ name: "X" }).BillAddr).toBeUndefined();
    expect(buildQboCustomerPayload({ name: "X" }).PrimaryEmailAddr).toBeUndefined();
  });

  it("buildQboVendorPayload shares the customer shape", () => {
    const p = buildQboVendorPayload({ name: " Tools & Co " });
    expect(p.DisplayName).toBe("Tools & Co");
  });
});

describe("buildQboInvoicePayload", () => {
  const base = {
    invoiceNumber: "INV-00001-2026",
    type: "INVOICE" as const,
    issuedAt: new Date(2026, 9, 1),
    dueAt: new Date(2026, 9, 31),
    createdAt: new Date(2026, 8, 1),
    isCisReverseCharge: false,
  };
  const items = { labourItem: { value: "item-lab" }, materialsItem: { value: "item-mat" } };

  it("maps net pence to numbers and picks the materials item for goods lines", () => {
    const p = buildQboInvoicePayload(
      base,
      [
        {
          description: "Widgets",
          quantity: 2,
          unitCostPence: 5000,
          labourHours: null,
          labourRatePencePerHour: null,
          vatRateBp: 2000,
          isConfirmed: true,
        },
      ],
      "c-1",
      items,
    );
    expect(p.DocNumber).toBe("INV-00001-2026");
    expect(p.TxnDate).toBe("2026-10-01");
    expect(p.DueDate).toBe("2026-10-31");
    expect(p.CustomerRef).toEqual({ value: "c-1" });
    expect(p.PrivateNote).toBe("Pushed from Quotation Master");
    expect(p.Line).toEqual([
      {
        DetailType: "SalesItemLineDetail",
        Amount: 100,
        Description: "Widgets",
        SalesItemLineDetail: {
          ItemRef: { value: "item-mat" },
          Qty: 2,
          UnitPrice: 50,
          TaxCodeRef: { value: "S-STD" },
        },
      },
    ]);
  });

  it("pushes labour lines as hours × hourly rate against the labour item", () => {
    const p = buildQboInvoicePayload(
      base,
      [
        {
          description: "Labour",
          quantity: 1,
          unitCostPence: null,
          labourHours: 2.5,
          labourRatePencePerHour: 4000,
          vatRateBp: 500,
          isConfirmed: true,
        },
      ],
      "c-1",
      items,
    );
    expect(p.Line[0].SalesItemLineDetail).toMatchObject({
      ItemRef: { value: "item-lab" },
      Qty: 2.5,
      UnitPrice: 40,
      TaxCodeRef: { value: "S-RR" },
    });
    expect(p.Line[0].Amount).toBe(100);
  });

  it("filters unconfirmed (AI-suggested) lines and refuses an empty invoice", () => {
    const lines = [
      {
        description: "Suggested",
        quantity: 1,
        unitCostPence: 999,
        labourHours: null,
        labourRatePencePerHour: null,
        vatRateBp: 2000,
        isConfirmed: false,
      },
      {
        description: "Real",
        quantity: 1,
        unitCostPence: 100,
        labourHours: null,
        labourRatePencePerHour: null,
        vatRateBp: 0,
        isConfirmed: true,
      },
    ];
    const p = buildQboInvoicePayload(base, lines, "c-1", items);
    expect(p.Line).toHaveLength(1);
    expect(p.Line[0].Description).toBe("Real");
    expect(p.Line[0].SalesItemLineDetail.TaxCodeRef).toEqual({ value: "S-ZERO" });

    expect(() => buildQboInvoicePayload(base, [lines[0]], "c-1", items)).toThrow(
      /no confirmed line items/,
    );
  });

  it("omits DueDate when absent and stamps CIS on PrivateNote", () => {
    const p = buildQboInvoicePayload({ ...base, dueAt: null }, [
      {
        description: "Credit",
        quantity: 1,
        unitCostPence: 100,
        labourHours: null,
        labourRatePencePerHour: null,
        vatRateBp: 2000,
        isConfirmed: true,
      },
    ], "c-9", items);
    expect(p.DueDate).toBeUndefined();

    const cis = buildQboInvoicePayload({ ...base, isCisReverseCharge: true }, [
      {
        description: "CIS labour",
        quantity: 1,
        unitCostPence: null,
        labourHours: 4,
        labourRatePencePerHour: 2500,
        vatRateBp: 2000,
        isConfirmed: true,
      },
    ], "c-9", items);
    expect(cis.PrivateNote).toBe("CIS reverse charge");
    expect(cis.Line[0].SalesItemLineDetail.TaxCodeRef).toEqual({ value: "S-ZERO" });
    expect(cis.Line[0].Amount).toBe(100);
  });

  it("fails loudly when a line carries an unsupported VAT rate", () => {
    expect(() =>
      buildQboInvoicePayload(
        base,
        [
          {
            description: "Odd rate",
            quantity: 1,
            unitCostPence: 100,
            labourHours: null,
            labourRatePencePerHour: null,
            vatRateBp: 750,
            isConfirmed: true,
          },
        ],
        "c-1",
        items,
      ),
    ).toThrow(/Unsupported VAT rate 750bp/);
  });
});

describe("buildQboPaymentPayload", () => {
  it("links the payment to the invoice and stamps the reference", () => {
    const p = buildQboPaymentPayload(
      { amountPence: 12000n, receivedAt: new Date(2026, 9, 5), reference: "Bank transfer", paymentRef: "  BACS  " },
      "inv-remote-1",
      "c-1",
    );
    expect(p).toEqual({
      TotalAmt: 120,
      CustomerRef: { value: "c-1" },
      TxnDate: "2026-10-05",
      Line: [
        {
          Amount: 120,
          LinkedTxn: [{ TxnId: "inv-remote-1", TxnType: "Invoice" }],
        },
      ],
      PrivateNote: "BACS",
    });
  });

  it("falls back to the note when paymentRef is blank and drops empty ones", () => {
    const fallback = buildQboPaymentPayload(
      { amountPence: 100, receivedAt: new Date(2026, 9, 5), reference: "  Transfer  ", paymentRef: null },
      "i",
      "c",
    );
    expect(fallback.PrivateNote).toBe("Transfer");

    const none = buildQboPaymentPayload(
      { amountPence: 100, receivedAt: new Date(2026, 9, 5), reference: "   ", paymentRef: null },
      "i",
      "c",
    );
    expect(none.PrivateNote).toBeUndefined();
  });

  it("rejects non-positive amounts", () => {
    expect(() =>
      buildQboPaymentPayload({ amountPence: 0n, receivedAt: new Date(), reference: null, paymentRef: null }, "i", "c"),
    ).toThrow(QboPushError);
    expect(() =>
      buildQboPaymentPayload({ amountPence: -100n, receivedAt: new Date(), reference: null, paymentRef: null }, "i", "c"),
    ).toThrow(/positive/);
  });
});

describe("buildQboBillPayload", () => {
  const base = {
    billNumber: "BILL-0001",
    dateIssued: new Date(2026, 9, 2),
    notes: null as string | null,
  };

  it("maps account-based expense lines with purchase TaxCodeRefs", () => {
    const p = buildQboBillPayload(
      { ...base, notes: "  Stationery  " },
      [
        { description: "Paper", quantity: 2, unitCostPence: 2000n, totalPence: 4000n, vatRateBp: 2000 },
        { description: "Ink", quantity: 1, unitCostPence: 1500n, totalPence: 1500n, vatRateBp: 500 },
        { description: "Books", quantity: 1, unitCostPence: 999n, totalPence: 999n, vatRateBp: 0 },
      ],
      "sup-c",
      "7",
    );
    expect(p).toMatchObject({
      VendorRef: { value: "sup-c" },
      DocNumber: "BILL-0001",
      TxnDate: "2026-10-02",
      PrivateNote: "Stationery",
    });
    expect(p.Line).toEqual([
      {
        DetailType: "AccountBasedExpenseLineDetail",
        Amount: 40,
        Description: "Paper",
        AccountBasedExpenseLineDetail: { AccountRef: { value: "7" }, TaxCodeRef: { value: "P-STD" } },
      },
      {
        DetailType: "AccountBasedExpenseLineDetail",
        Amount: 15,
        Description: "Ink",
        AccountBasedExpenseLineDetail: { AccountRef: { value: "7" }, TaxCodeRef: { value: "P-RR" } },
      },
      {
        DetailType: "AccountBasedExpenseLineDetail",
        Amount: 9.99,
        Description: "Books",
        AccountBasedExpenseLineDetail: { AccountRef: { value: "7" }, TaxCodeRef: { value: "P-ZERO" } },
      },
    ]);
  });

  it("refuses an empty bill, unmapped account, and unsupported VAT rates", () => {
    expect(() => buildQboBillPayload(base, [], "v", "7")).toThrow(/no line items/);
    expect(() =>
      buildQboBillPayload(base, [{ description: "a", quantity: 1, unitCostPence: 1, totalPence: 1, vatRateBp: 0 }], "v", "  "),
    ).toThrow(/expense account is not mapped/);
    expect(() =>
      buildQboBillPayload(
        base,
        [{ description: "Odd", quantity: 1, unitCostPence: 1, totalPence: 1, vatRateBp: 750 }],
        "v",
        "7",
      ),
    ).toThrow(/Unsupported VAT rate 750bp/);
  });
});

describe("buildQboBillPaymentPayload", () => {
  it("pays the bill and links it as a Bill txn", () => {
    const p = buildQboBillPaymentPayload(
      { amountPence: 5000n, paidAt: new Date(2026, 9, 15) },
      "bill-remote",
      "sup-c",
    );
    expect(p).toEqual({
      VendorRef: { value: "sup-c" },
      TotalAmt: 50,
      TxnDate: "2026-10-15",
      Line: [
        {
          Amount: 50,
          LinkedTxn: [{ TxnId: "bill-remote", TxnType: "Bill" }],
        },
      ],
    });
  });

  it("rejects non-positive amounts", () => {
    expect(() => buildQboBillPaymentPayload({ amountPence: 0, paidAt: new Date() }, "i", "v")).toThrow(
      /positive/,
    );
  });
});

describe("buildQboPurchasePayload", () => {
  const txn = { date: new Date(2026, 9, 3), reference: "exp-1" };

  it("builds a Check purchase from the bank account with adoption note", () => {
    const p = buildQboPurchasePayload(
      txn,
      { description: "  Parking  ", amountPence: 650n, vatRateBp: null },
      "7",
      "830",
    );
    expect(p).toMatchObject({
      PaymentType: "Check",
      AccountRef: { value: "830" },
      TxnDate: "2026-10-03",
      PrivateNote: "Quotation Master exp-1",
    });
    expect(p.Line).toEqual([
      {
        DetailType: "AccountBasedExpenseLineDetail",
        Amount: 6.5,
        Description: "Parking",
        AccountBasedExpenseLineDetail: { AccountRef: { value: "7" } },
      },
    ]);
    expect(p.Line[0].AccountBasedExpenseLineDetail.TaxCodeRef).toBeUndefined();
  });

  it("maps a purchase VAT rate and requires both accounts", () => {
    const withVat = buildQboPurchasePayload(
      txn,
      { description: "Materials", amountPence: 10000, vatRateBp: 2000 },
      "7",
      "830",
    );
    expect(withVat.Line[0].AccountBasedExpenseLineDetail.TaxCodeRef).toEqual({ value: "P-STD" });

    expect(() =>
      buildQboPurchasePayload(txn, { description: "x", amountPence: 100, vatRateBp: null }, "7", "  "),
    ).toThrow(/bank account is not mapped/);
    expect(() =>
      buildQboPurchasePayload(txn, { description: "x", amountPence: 100, vatRateBp: null }, "", "830"),
    ).toThrow(/expense account is not mapped/);
  });

  it("rejects non-positive amounts", () => {
    expect(() =>
      buildQboPurchasePayload(txn, { description: "x", amountPence: 0n, vatRateBp: null }, "7", "830"),
    ).toThrow(/positive/);
    expect(() =>
      buildQboPurchasePayload(txn, { description: "x", amountPence: -1n, vatRateBp: null }, "7", "830"),
    ).toThrow(QboPushError);
  });
});

// ---------------------------------------------------------------------------
// 4. Feature-flag gate
// ---------------------------------------------------------------------------

describe("feature flag gate", () => {
  it("disabled flag = skipped push, zero fetches, no sync-link row", async () => {
    seedClient();
    const outcome = await pushClient(BIZ, "cli-1");
    expect(outcome).toEqual({
      pushed: false,
      state: {
        status: "NOT_CONFIGURED",
        remoteId: null,
        lastError: null,
        lastPushedAt: null,
        updatedAt: null,
      },
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(store.links.size).toBe(0);
  });

  it("flag on but disconnected = same silent skip", async () => {
    store.settings.set(BIZ, { qboPushEnabled: true });
    seedInvoice();
    const outcome = await pushInvoice(BIZ, "inv-1");
    expect(outcome.pushed).toBe(false);
    expect(outcome.state.status).toBe("NOT_CONFIGURED");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(store.links.size).toBe(0);
  });

  it("isQboPushEnabled requires BOTH flag and connection", async () => {
    expect(await isQboPushEnabled(BIZ)).toBe(false);
    store.settings.set(BIZ, { qboPushEnabled: true });
    expect(await isQboPushEnabled(BIZ)).toBe(false);
    store.connections.set(`${BIZ}|quickbooks`, {
      providerUserId: REALM,
      expiresAt: new Date(),
      createdAt: new Date(),
      scope: null,
    });
    expect(await isQboPushEnabled(BIZ)).toBe(true);
    store.settings.set(BIZ, { qboPushEnabled: false });
    expect(await isQboPushEnabled(BIZ)).toBe(false);
  });

  it("getQboSyncState reports NOT_CONFIGURED while push is off (rows hidden)", async () => {
    seedLink(BIZ, "invoice", "inv-1");
    expect((await getQboSyncState(BIZ, "invoice", "inv-1")).status).toBe("NOT_CONFIGURED");
    seedEnabled();
    expect((await getQboSyncState(BIZ, "invoice", "inv-1")).status).toBe("SYNCED");
  });
});

// ---------------------------------------------------------------------------
// 5. Account mapping — no universal defaults (every QBO company differs)
// ---------------------------------------------------------------------------

describe("account mapping", () => {
  it("falls back to blank defaults when unset/unparseable", () => {
    for (const raw of [null, undefined, "", "not json", "null", '"str"', "{}"]) {
      expect(parseQboAccountMapping(raw)).toEqual({
        labourItemId: "",
        materialsItemId: "",
        sundryItemId: "",
        expenseAccountId: "",
        bankAccountId: "",
        hmrcCategoryOverrides: {},
      });
    }
  });

  it("keeps valid stored ids, trims them, and drops junk overrides", () => {
    const parsed = parseQboAccountMapping(
      JSON.stringify({
        labourItemId: " item-lab ",
        materialsItemId: "",
        expenseAccountId: "7",
        hmrcCategoryOverrides: { " 42 ": " 401 ", "43": "   ", "44": 123, "45": null },
      }),
    );
    expect(parsed.labourItemId).toBe("item-lab");
    expect(parsed.materialsItemId).toBe("");
    expect(parsed.expenseAccountId).toBe("7");
    expect(parsed.hmrcCategoryOverrides).toEqual({ "42": "401" });
    expect(parsed.bankAccountId).toBe("");
  });

  it("ignores a non-object overrides payload", () => {
    const parsed = parseQboAccountMapping(JSON.stringify({ hmrcCategoryOverrides: "nope" }));
    expect(parsed.hmrcCategoryOverrides).toEqual({});
    expect(parseQboAccountMapping(JSON.stringify({ labourItemId: "x" })).labourItemId).toBe("x");
  });

  it("missingAccountCodes flags every blank required id, none when complete", () => {
    expect(missingAccountCodes(DEFAULT_QBO_ACCOUNT_MAPPING)).toEqual([
      "labour item",
      "materials item",
      "expense account",
      "bank account",
    ]);
    expect(missingAccountCodes(parseQboAccountMapping(MAPPED))).toEqual([]);
    // sundry is optional — never flagged.
    expect(
      missingAccountCodes({
        ...DEFAULT_QBO_ACCOUNT_MAPPING,
        labourItemId: "a",
        materialsItemId: "b",
        expenseAccountId: "c",
        bankAccountId: "d",
      }),
    ).toEqual([]);
  });

  it("expenseAccountIdFor prefers the HMRC-category override over the default", () => {
    const mapping = parseQboAccountMapping(MAPPED);
    expect(expenseAccountIdFor(mapping, "42")).toBe("7");
    const withOverride = { ...mapping, hmrcCategoryOverrides: { "42": "401" } };
    expect(expenseAccountIdFor(withOverride, "42")).toBe("401");
    expect(expenseAccountIdFor(withOverride, "99")).toBe("7");
  });

  it("getQboAccountMapping reads the settings row (blank defaults when absent)", async () => {
    expect(await getQboAccountMapping(BIZ)).toEqual(DEFAULT_QBO_ACCOUNT_MAPPING);

    store.settings.set(BIZ, { qboPushEnabled: true, qboAccountMappingJson: MAPPED });
    expect(await getQboAccountMapping(BIZ)).toMatchObject({
      labourItemId: "item-lab",
      materialsItemId: "item-mat",
      expenseAccountId: "7",
      bankAccountId: "830",
    });
  });
});

// ---------------------------------------------------------------------------
// 6. pushClient — create, SyncToken update, adopt, errors
// ---------------------------------------------------------------------------

describe("pushClient", () => {
  it("creates a customer with the realm in the URL and minorversion pinned", async () => {
    seedEnabled();
    seedClient();
    queue({ status: 200, body: { Customer: { Id: "c-new" } } });

    const outcome = await pushClient(BIZ, "cli-1");
    expect(outcome.pushed).toBe(true);
    expect(outcome.state.status).toBe("SYNCED");
    expect(outcome.state.remoteId).toBe("c-new");
    expect(outcome.state.lastError).toBeNull();

    const req = call(0);
    expect(req.method).toBe("POST");
    expect(req.url).toBe(`${API_BASE}/${REALM}/customer?minorversion=75`);
    expect(req.headers.Authorization).toBe("Bearer test-token");
    expect(req.body).toMatchObject({
      DisplayName: "Acme Ltd",
      CompanyName: "Acme Holdings",
      PrimaryEmailAddr: { Address: "ap@acme.test" },
      TaxIdentifier: "GB123456789",
    });

    expect(linkStatuses("client", "cli-1")).toEqual(["PENDING", "SYNCED"]);
    const link = store.links.get(`${BIZ}|client|cli-1`)!;
    expect(link.remoteId).toBe("c-new");
    expect(link.lastPushedAt).toBeInstanceOf(Date);
  });

  it("updates via GET SyncToken + POST ?operation=update with the fresh token", async () => {
    seedEnabled();
    seedClient();
    seedLink(BIZ, "client", "cli-1", { remoteId: "c-existing" });
    queue(
      { status: 200, body: { Customer: { Id: "c-existing", SyncToken: "3" } } },
      { status: 200, body: { Customer: { Id: "c-existing" } } },
    );

    const outcome = await pushClient(BIZ, "cli-1");
    expect(outcome.state.remoteId).toBe("c-existing");
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const getToken = call(0);
    expect(getToken.method).toBe("GET");
    expect(getToken.url).toBe(`${API_BASE}/${REALM}/customer/c-existing?minorversion=75`);

    const update = call(1);
    expect(update.method).toBe("POST");
    expect(update.url).toContain("operation=update");
    expect(update.body).toMatchObject({ Id: "c-existing", SyncToken: "3", DisplayName: "Acme Ltd" });
  });

  it("recreates (POST) when the remote row was deleted in QBO (GET 404)", async () => {
    seedEnabled();
    seedClient();
    seedLink(BIZ, "client", "cli-1", { remoteId: "c-gone" });
    queue(
      { status: 404, body: { Fault: { Error: [{ code: 610, message: "NotFound" }] } } },
      { status: 200, body: { Customer: { Id: "c-reborn" } } },
    );

    const outcome = await pushClient(BIZ, "cli-1");
    expect(outcome.state.remoteId).toBe("c-reborn");
    expect(call(0).method).toBe("GET");
    expect(call(1).method).toBe("POST");
    expect(call(1).url).not.toContain("operation=update");
  });

  it("adopts the existing customer on a duplicate DisplayName fault (code 6000)", async () => {
    seedEnabled();
    seedClient();
    queue(
      {
        status: 400,
        body: { Fault: { Error: [{ code: 6000, message: "Duplicate DisplayName" }] } },
      },
      queryFound([{ Id: "c-orig" }]),
    );

    const outcome = await pushClient(BIZ, "cli-1");
    expect(outcome.state.status).toBe("SYNCED");
    expect(outcome.state.remoteId).toBe("c-orig");
    expect(call(1).method).toBe("GET");
    expect(call(1).url).toContain("query=");
    expect(call(1).url).toContain("Customer");
    expect(call(1).url).toContain("DisplayName");
  });

  it("HTTP failure → ERROR row (outcome, never a throw)", async () => {
    seedEnabled();
    seedClient();
    queue({ status: 400, body: { Fault: { Error: [{ code: 3100, message: "Validation failed" }] } } });

    const outcome = await pushClient(BIZ, "cli-1");
    expect(outcome.pushed).toBe(true);
    expect(outcome.state.status).toBe("ERROR");
    expect(outcome.state.lastError).toContain("QuickBooks API error 400");
    const link = store.links.get(`${BIZ}|client|cli-1`)!;
    expect(link.status).toBe("ERROR");
    expect(link.lastError).toContain("Validation failed");
  });

  it("401/403 errors tell the user to reconnect QuickBooks", async () => {
    seedEnabled();
    seedClient();
    queue({ status: 401, body: { Fault: { Error: [{ code: 3200, message: "Token revoked" }] } } });

    const outcome = await pushClient(BIZ, "cli-1");
    expect(outcome.state.status).toBe("ERROR");
    expect(outcome.state.lastError).toContain("reconnect QuickBooks");
  });

  it("429 rate limit retries once and succeeds", async () => {
    seedEnabled();
    seedClient();
    queue(
      { status: 429, body: "slow down", headers: { "retry-after": "0" } },
      { status: 200, body: { Customer: { Id: "c-ok" } } },
    );

    const outcome = await pushClient(BIZ, "cli-1");
    expect(outcome.state.status).toBe("SYNCED");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

// ---------------------------------------------------------------------------
// 7. pushInvoice — customers, cascades, CreditMemo, mapping, errors
// ---------------------------------------------------------------------------

describe("pushInvoice", () => {
  it("resolves the bill-to customer (query then create) and posts the Invoice", async () => {
    seedEnabled();
    seedMapping(MAPPED);
    seedInvoice();
    queue(
      queryEmpty(),
      { status: 200, body: { Customer: { Id: "c-bt" } } },
      { status: 200, body: { Invoice: { Id: "i-1" } } },
    );

    const outcome = await pushInvoice(BIZ, "inv-1");
    expect(outcome.state.status).toBe("SYNCED");
    expect(outcome.state.remoteId).toBe("i-1");

    expect(call(0).method).toBe("GET");
    expect(call(0).url).toContain("query=");
    expect(call(1).body).toMatchObject({ DisplayName: "Bob Builder" });

    const create = call(2);
    expect(create.method).toBe("POST");
    expect(create.url).toBe(`${API_BASE}/${REALM}/invoice?minorversion=75`);
    expect(create.body).toMatchObject({
      DocNumber: "INV-00001-2026",
      CustomerRef: { value: "c-bt" },
      TxnDate: "2026-10-01",
      DueDate: "2026-10-31",
    });
    expect((create.body!.Line as unknown[]).length).toBe(1);
    expect(linkStatuses("invoice", "inv-1")).toEqual(["PENDING", "SYNCED"]);
  });

  it("uses an already-synced client's remote id without re-pushing the client", async () => {
    seedEnabled();
    seedMapping(MAPPED);
    seedInvoice("inv-1", BIZ, { clientId: "cli-1" });
    seedSyncedClientLink();
    queue({ status: 200, body: { Invoice: { Id: "i-2" } } });

    const outcome = await pushInvoice(BIZ, "inv-1");
    expect(outcome.state.remoteId).toBe("i-2");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect((call(0).body as { CustomerRef: unknown }).CustomerRef).toEqual({ value: "c-synced" });
  });

  it("cascades: pushes the linked client first, then the invoice", async () => {
    seedEnabled();
    seedMapping(MAPPED);
    seedInvoice("inv-1", BIZ, { clientId: "cli-1" });
    seedClient("cli-1");
    queue(
      { status: 200, body: { Customer: { Id: "c-1" } } },
      { status: 200, body: { Invoice: { Id: "i-3" } } },
    );

    const outcome = await pushInvoice(BIZ, "inv-1");
    expect(outcome.state.status).toBe("SYNCED");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(call(0).url).toContain("/customer");
    expect(call(1).url).toContain("/invoice");
    expect((call(1).body as { CustomerRef: unknown }).CustomerRef).toEqual({ value: "c-1" });
    expect(store.links.get(`${BIZ}|client|cli-1`)!.status).toBe("SYNCED");
  });

  it("cascades payments after a successful invoice push", async () => {
    seedEnabled();
    seedMapping(MAPPED);
    seedInvoice("inv-1", BIZ, { clientId: "cli-1" });
    seedSyncedClientLink();
    seedPayment();
    queue(
      { status: 200, body: { Invoice: { Id: "i-4" } } },
      { status: 200, body: { Payment: { Id: "p-4" } } },
    );

    const outcome = await pushInvoice(BIZ, "inv-1");
    expect(outcome.state.status).toBe("SYNCED");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(call(1).url).toBe(`${API_BASE}/${REALM}/payment?minorversion=75`);
    expect(call(1).body).toMatchObject({
      TotalAmt: 120,
      CustomerRef: { value: "c-synced" },
      Line: [{ Amount: 120, LinkedTxn: [{ TxnId: "i-4", TxnType: "Invoice" }] }],
      PrivateNote: "BACS-001",
    });
    expect(store.links.get(`${BIZ}|payment|pay-1`)!.status).toBe("SYNCED");
  });

  it("posts credit notes to the CreditMemo entity and skips the payment cascade", async () => {
    seedEnabled();
    seedMapping(MAPPED);
    seedInvoice("inv-cn", BIZ, { type: "CREDIT_NOTE", clientId: "cli-1" });
    seedSyncedClientLink();
    seedPayment("pay-cn", BIZ, { invoiceId: "inv-cn", invoiceType: "CREDIT_NOTE" });
    queue({ status: 200, body: { CreditMemo: { Id: "cm-1" } } });

    const outcome = await pushInvoice(BIZ, "inv-cn");
    expect(outcome.state.status).toBe("SYNCED");
    expect(outcome.state.remoteId).toBe("cm-1");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(call(0).url).toContain("/creditmemo");
    // Credit-note payments are allocations — never pushed as Payment rows.
    expect(store.links.has(`${BIZ}|payment|pay-cn`)).toBe(false);
  });

  it("records ERROR (no fetch) when items are not mapped in Settings", async () => {
    seedEnabled();
    seedInvoice("inv-1", BIZ, { clientId: "cli-1" });
    seedSyncedClientLink();

    const outcome = await pushInvoice(BIZ, "inv-1");
    expect(outcome.state.status).toBe("ERROR");
    expect(outcome.state.lastError).toContain("QBO items are not mapped");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("records ERROR (no fetch) when a line carries an unsupported VAT rate", async () => {
    seedEnabled();
    seedMapping(MAPPED);
    seedInvoice("inv-1", BIZ, {
      clientId: "cli-1",
      lineItems: [
        {
          id: "li-1",
          description: "Odd",
          quantity: 1,
          unitCostPence: 100n,
          labourHours: null,
          labourRatePencePerHour: null,
          vatRateBp: 750,
          isConfirmed: true,
        },
      ],
    });
    seedSyncedClientLink();

    const outcome = await pushInvoice(BIZ, "inv-1");
    expect(outcome.state.status).toBe("ERROR");
    expect(outcome.state.lastError).toContain("Unsupported VAT rate 750bp");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("records ERROR (no fetch) when the invoice has no confirmed line items", async () => {
    seedEnabled();
    seedMapping(MAPPED);
    seedInvoice("inv-1", BIZ, {
      clientId: "cli-1",
      lineItems: [
        {
          id: "li-1",
          description: "Suggested",
          quantity: 1,
          unitCostPence: 100n,
          labourHours: null,
          labourRatePencePerHour: null,
          vatRateBp: 2000,
          isConfirmed: false,
        },
      ],
    });
    seedSyncedClientLink();

    const outcome = await pushInvoice(BIZ, "inv-1");
    expect(outcome.state.status).toBe("ERROR");
    expect(outcome.state.lastError).toContain("no confirmed line items");
  });

  it("adopts an existing invoice on a duplicate DocNumber fault", async () => {
    seedEnabled();
    seedMapping(MAPPED);
    seedInvoice("inv-1", BIZ, { clientId: "cli-1" });
    seedSyncedClientLink();
    queue(
      {
        status: 400,
        body: { Fault: { Error: [{ code: 6000, message: "Duplicate DocNumber" }] } },
      },
      queryFound([{ Id: "i-orig" }], "Invoice"),
    );

    const outcome = await pushInvoice(BIZ, "inv-1");
    expect(outcome.state.status).toBe("SYNCED");
    expect(outcome.state.remoteId).toBe("i-orig");
    expect(call(1).url).toContain("DocNumber");
  });

  it("records ERROR when QuickBooks rejects the invoice", async () => {
    seedEnabled();
    seedMapping(MAPPED);
    seedInvoice("inv-1", BIZ, { clientId: "cli-1" });
    seedSyncedClientLink();
    queue({ status: 400, body: { Fault: { Error: [{ code: 3200, message: "bad payload" }] } } });

    const outcome = await pushInvoice(BIZ, "inv-1");
    expect(outcome.state.status).toBe("ERROR");
    expect(outcome.state.lastError).toContain("QuickBooks API error 400");
  });
});

// ---------------------------------------------------------------------------
// 8. pushPayment — idempotency & invoice-first ordering
// ---------------------------------------------------------------------------

describe("pushPayment", () => {
  it("is a no-op when the payment is already SYNCED (no duplicate rows)", async () => {
    seedEnabled();
    seedPayment();
    seedLink(BIZ, "invoice", "inv-1", { remoteId: "i-s" });
    seedLink(BIZ, "payment", "pay-1", { remoteId: "p-s" });

    const outcome = await pushPayment(BIZ, "pay-1");
    expect(outcome.pushed).toBe(false);
    expect(outcome.state.status).toBe("SYNCED");
    expect(outcome.state.remoteId).toBe("p-s");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(linkStatuses("payment", "pay-1")).toEqual([]); // no PENDING rewrite
  });

  it("pushes the invoice first when it is not yet synced, exactly one payment row", async () => {
    seedEnabled();
    seedMapping(MAPPED);
    seedInvoice("inv-1", BIZ, { clientId: "cli-1" });
    seedClient("cli-1");
    seedPayment();
    queue(
      { status: 200, body: { Customer: { Id: "c-1" } } },
      { status: 200, body: { Invoice: { Id: "i-first" } } },
      { status: 200, body: { Payment: { Id: "p-first" } } },
    );

    const outcome = await pushPayment(BIZ, "pay-1");
    // The invoice cascade inside ensureInvoiceSynced pushed this payment; the
    // outer call must detect that and not POST it a second time.
    expect(outcome.pushed).toBe(false);
    expect(outcome.state.status).toBe("SYNCED");
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(call(0).url).toContain("/customer");
    expect(call(1).url).toContain("/invoice");
    expect(call(2).url).toContain("/payment");
    expect(linkStatuses("payment", "pay-1")).toEqual(["PENDING", "SYNCED"]);
    expect(store.links.get(`${BIZ}|payment|pay-1`)!.remoteId).toBe("p-first");
  });

  it("skips payments on credit notes (allocations, not payments)", async () => {
    seedEnabled();
    seedPayment("pay-1", BIZ, { invoiceType: "CREDIT_NOTE" });

    const outcome = await pushPayment(BIZ, "pay-1");
    expect(outcome.pushed).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(store.links.size).toBe(0);
  });

  it("fails (QboPushError) when the invoice behind the payment cannot sync", async () => {
    seedEnabled();
    seedMapping(MAPPED);
    seedInvoice("inv-1", BIZ, { clientId: "cli-1" });
    seedSyncedClientLink();
    seedPayment();
    queue({ status: 500, body: { Fault: { Error: [{ code: 10000, message: "boom" }] } } });

    await expect(pushPayment(BIZ, "pay-1")).rejects.toThrow(
      /Invoice could not be pushed to QuickBooks/,
    );
    // The invoice's own link still records the failure for its badge.
    expect(store.links.get(`${BIZ}|invoice|inv-1`)!.status).toBe("ERROR");
  });

  it("throws 404 for a payment outside the tenant", async () => {
    seedEnabled();
    await expect(pushPayment(BIZ, "pay-missing")).rejects.toThrow("Payment not found");
  });
});

// ---------------------------------------------------------------------------
// 9. Tenant isolation
// ---------------------------------------------------------------------------

describe("tenant isolation", () => {
  it("push for an unknown business is a silent NOT_CONFIGURED skip", async () => {
    const outcome = await pushInvoice("no-such-business", "inv-1");
    expect(outcome.pushed).toBe(false);
    expect(outcome.state.status).toBe("NOT_CONFIGURED");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("pushInvoice 404s when the invoice belongs to another business", async () => {
    seedEnabled(BIZ);
    seedInvoice("inv-1", OTHER_BIZ);
    await expect(pushInvoice(BIZ, "inv-1")).rejects.toThrow("Invoice not found");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("pushClient 404s when the client belongs to another business", async () => {
    seedEnabled(BIZ);
    seedClient("cli-1", OTHER_BIZ);
    await expect(pushClient(BIZ, "cli-1")).rejects.toThrow("Client not found");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sync links are scoped: another business's rows are never visible", async () => {
    seedEnabled(BIZ);
    seedEnabled(OTHER_BIZ);
    seedLink(OTHER_BIZ, "invoice", "inv-shared", { remoteId: "r-other" });

    expect((await getQboSyncState(BIZ, "invoice", "inv-shared")).status).toBe("NOT_CONFIGURED");
    const otherState = await getQboSyncState(OTHER_BIZ, "invoice", "inv-shared");
    expect(otherState.status).toBe("SYNCED");
    expect(otherState.remoteId).toBe("r-other");
  });

  it("push sends the caller's realm id in the URL path, not another connection's", async () => {
    seedEnabled(BIZ);
    seedMapping(MAPPED);
    seedInvoice("inv-1", BIZ, { clientId: "cli-1" });
    seedSyncedClientLink();
    queue({ status: 200, body: { Invoice: { Id: "i-t" } } });

    await pushInvoice(BIZ, "inv-1");
    expect(call(0).url).toContain(`/${REALM}/`);
    expect(call(0).url).toContain("minorversion=75");
  });
});

// ---------------------------------------------------------------------------
// 10. Push health (settings UI)
// ---------------------------------------------------------------------------

describe("getQboPushHealth", () => {
  it("reports flag, connection and accounting-scope state", async () => {
    // Nothing configured.
    let health = await getQboPushHealth(BIZ);
    expect(health).toMatchObject({ enabled: false, connected: false, pushReady: false });

    // Flag on, connected with the accounting scope.
    seedEnabled(BIZ);
    health = await getQboPushHealth(BIZ);
    expect(health).toMatchObject({
      enabled: true,
      connected: true,
      pushReady: true,
      hasWriteScopes: true,
      providerUserId: REALM,
    });
    expect(health.expiresAt).not.toBeNull();
    expect(health.connectedAt).toBe(new Date("2026-09-01T00:00:00Z").toISOString());

    // Legacy/insufficient scope → reconnect needed.
    store.connections.set(`${BIZ}|quickbooks`, {
      providerUserId: REALM,
      expiresAt: new Date("2026-11-01T00:00:00Z"),
      createdAt: new Date("2026-01-01T00:00:00Z"),
      scope: "openid profile",
    });
    health = await getQboPushHealth(BIZ);
    expect(health).toMatchObject({ connected: true, hasWriteScopes: false });
    expect(health.expiresAt).toBe(new Date("2026-11-01T00:00:00Z").toISOString());
  });
});

// ---------------------------------------------------------------------------
// 11. Expenditure pushers — supplier, bill (+payment leg), expense, mileage
// ---------------------------------------------------------------------------

describe("pushSupplier", () => {
  it("creates the vendor and records a supplier sync link", async () => {
    seedEnabled();
    seedSupplier();
    queue({ status: 200, body: { Vendor: { Id: "sup-v" } } });

    const outcome = await pushSupplier(BIZ, "sup-1");
    expect(outcome.state.status).toBe("SYNCED");
    expect(call(0).method).toBe("POST");
    expect(call(0).url).toBe(`${API_BASE}/${REALM}/vendor?minorversion=75`);
    expect(call(0).body).toMatchObject({ DisplayName: "Tools & Co" });
    expect(linkStatuses("supplier", "sup-1")).toEqual(["PENDING", "SYNCED"]);
  });

  it("404s for a supplier outside the tenant", async () => {
    seedEnabled();
    await expect(pushSupplier(BIZ, "sup-missing")).rejects.toThrow("Supplier not found");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("pushSupplierBill", () => {
  it("cascades vendor → Bill → BillPayment leg for a paid bill", async () => {
    seedEnabled();
    seedMapping(MAPPED);
    seedSupplier();
    seedBill("bill-1", BIZ, { datePaid: new Date(2026, 9, 15) });
    queue(
      { status: 200, body: { Vendor: { Id: "sup-v" } } },
      { status: 200, body: { Bill: { Id: "bill-remote" } } },
      { status: 200, body: { BillPayment: { Id: "bp-1" } } },
    );

    const outcome = await pushSupplierBill(BIZ, "bill-1");
    expect(outcome.state.status).toBe("SYNCED");
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(call(0).url).toContain("/vendor");
    expect(call(1).url).toContain("/bill");
    expect(call(1).body).toMatchObject({
      VendorRef: { value: "sup-v" },
      DocNumber: "BILL-0001",
      PrivateNote: "Stationery run",
    });
    expect((call(1).body as { Line: Array<Record<string, unknown>> }).Line[0]).toMatchObject({
      DetailType: "AccountBasedExpenseLineDetail",
      Amount: 40,
      AccountBasedExpenseLineDetail: { AccountRef: { value: "7" }, TaxCodeRef: { value: "P-STD" } },
    });
    expect(call(2).url).toContain("/billpayment");
    expect(call(2).body).toEqual({
      VendorRef: { value: "sup-v" },
      TotalAmt: 50,
      TxnDate: "2026-10-15",
      Line: [
        {
          Amount: 50,
          LinkedTxn: [{ TxnId: "bill-remote", TxnType: "Bill" }],
        },
      ],
    });
    expect(store.links.get(`${BIZ}|supplier|sup-1`)!.status).toBe("SYNCED");
    expect(store.links.get(`${BIZ}|bill|bill-1`)!.status).toBe("SYNCED");
    expect(store.links.get(`${BIZ}|bill_payment|bill-1`)!.status).toBe("SYNCED");
  });

  it("omits the payment leg for an unpaid bill", async () => {
    seedEnabled();
    seedMapping(MAPPED);
    seedSupplier();
    seedBill();
    queue(
      { status: 200, body: { Vendor: { Id: "sup-v" } } },
      { status: 200, body: { Bill: { Id: "bill-remote" } } },
    );

    const outcome = await pushSupplierBill(BIZ, "bill-1");
    expect(outcome.state.status).toBe("SYNCED");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(store.links.has(`${BIZ}|bill_payment|bill-1`)).toBe(false);
  });

  it("records ERROR (no API call) when the bill has no supplier assigned", async () => {
    seedEnabled();
    seedMapping(MAPPED);
    seedBill("bill-1", BIZ, { supplierId: null });

    const outcome = await pushSupplierBill(BIZ, "bill-1");
    expect(outcome.state.status).toBe("ERROR");
    expect(outcome.state.lastError).toContain("no supplier");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(linkStatuses("bill", "bill-1")).toEqual(["PENDING", "ERROR"]);
  });

  it("records ERROR when the expense account is not mapped", async () => {
    seedEnabled();
    seedSupplier();
    seedLink(BIZ, "supplier", "sup-1", { remoteId: "sup-v" });
    seedBill();

    const outcome = await pushSupplierBill(BIZ, "bill-1");
    expect(outcome.state.status).toBe("ERROR");
    expect(outcome.state.lastError).toContain("expense account is not mapped");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("pushExpense", () => {
  it("creates a Check purchase on the mapped bank + expense accounts (no VAT)", async () => {
    seedEnabled();
    seedMapping(MAPPED);
    seedExpense();
    queue({ status: 200, body: { Purchase: { Id: "pu-1" } } });

    const outcome = await pushExpense(BIZ, "exp-1");
    expect(outcome.state.status).toBe("SYNCED");
    const req = call(0);
    expect(req.method).toBe("POST");
    expect(req.url).toBe(`${API_BASE}/${REALM}/purchase?minorversion=75`);
    expect(req.body).toMatchObject({
      PaymentType: "Check",
      AccountRef: { value: "830" },
      TxnDate: "2026-10-03",
      PrivateNote: "Quotation Master exp-1",
    });
    expect((req.body as { Line: Array<Record<string, unknown>> }).Line[0]).toMatchObject({
      Description: "Site parking",
      Amount: 6.5,
      AccountBasedExpenseLineDetail: { AccountRef: { value: "7" } },
    });
    expect(linkStatuses("expense", "exp-1")).toEqual(["PENDING", "SYNCED"]);
  });

  it("posts to the HMRC-category override account when one is configured", async () => {
    seedEnabled();
    seedMapping(
      JSON.stringify({
        labourItemId: "item-lab",
        materialsItemId: "item-mat",
        expenseAccountId: "7",
        bankAccountId: "830",
        hmrcCategoryOverrides: { "42": "401" },
      }),
    );
    seedExpense();
    queue({ status: 200, body: { Purchase: { Id: "pu-2" } } });

    await pushExpense(BIZ, "exp-1");
    const lines = (call(0).body as { Line: Array<Record<string, unknown>> }).Line;
    expect(lines[0].AccountBasedExpenseLineDetail).toMatchObject({ AccountRef: { value: "401" } });
  });

  it("maps a stored purchase VAT rate onto the line", async () => {
    seedEnabled();
    seedMapping(MAPPED);
    seedExpense("exp-1", BIZ, { vatRateBp: 2000, amountPence: 12000n });
    queue({ status: 200, body: { Purchase: { Id: "pu-3" } } });

    await pushExpense(BIZ, "exp-1");
    const lines = (call(0).body as { Line: Array<Record<string, unknown>> }).Line;
    expect(lines[0]).toMatchObject({
      Amount: 120,
      AccountBasedExpenseLineDetail: { AccountRef: { value: "7" }, TaxCodeRef: { value: "P-STD" } },
    });
  });

  it("404s for an expense outside the tenant", async () => {
    seedEnabled();
    await expect(pushExpense(BIZ, "exp-missing")).rejects.toThrow("Expense not found");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("pushMileage", () => {
  it("creates a no-VAT Check purchase on the mapped accounts", async () => {
    seedEnabled();
    seedMapping(MAPPED);
    seedMileage();
    queue({ status: 200, body: { Purchase: { Id: "pu-m" } } });

    const outcome = await pushMileage(BIZ, "mlg-1");
    expect(outcome.state.status).toBe("SYNCED");
    const req = call(0);
    expect(req.url).toContain("/purchase");
    expect(req.body).toMatchObject({
      PaymentType: "Check",
      AccountRef: { value: "830" },
      TxnDate: "2026-10-04",
      PrivateNote: "Quotation Master mlg-1",
    });
    const line = (req.body as { Line: Array<Record<string, unknown>> }).Line[0];
    expect(line.Amount).toBe(5.4);
    expect(line.Description).toContain("12 mi");
    expect(line.AccountBasedExpenseLineDetail).toMatchObject({ AccountRef: { value: "7" } });
    expect(
      (line.AccountBasedExpenseLineDetail as { TaxCodeRef?: unknown }).TaxCodeRef,
    ).toBeUndefined();
    expect(linkStatuses("mileage", "mlg-1")).toEqual(["PENDING", "SYNCED"]);
  });

  it("404s for a mileage log outside the tenant", async () => {
    seedEnabled();
    await expect(pushMileage(BIZ, "mlg-missing")).rejects.toThrow("Mileage log not found");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
