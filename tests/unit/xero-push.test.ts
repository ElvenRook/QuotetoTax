/**
 * Phase C.1 — Xero push sync (src/server/xero-push.ts).
 *
 * Coverage (no real network, no real DB):
 *   1. Money/date boundary — integer pence (BigInt) → exact 2dp strings.
 *   2. Tax mapping — 0/500/2000bp, unsupported rates fail loudly.
 *   3. DTO builders — contact / invoice / payment payloads.
 *   4. Feature-flag gate — disabled or disconnected = no fetch, no row.
 *   5. Create-or-update idempotency — remoteId → PUT, 404 → recreate,
 *      duplicate → adopt existing remote row, SYNCED payment → no-op.
 *   6. Error states — HTTP failures land in an ERROR row, never throw.
 *   7. Tenant isolation — every DAO query is scoped by businessId.
 *   8. Cascades — invoice push pushes its client first and payments after;
 *      payment push pushes its invoice first (double-push guarded).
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
  settings: new Map<string, { xeroPushEnabled: boolean; xeroAccountMappingJson?: string | null }>(),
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

vi.mock("@/server/db", () => {
  const linkKey = (businessId: string, entity: string, localId: string) =>
    `${businessId}|${entity}|${localId}`;

  return {
    db: {
      businessSettings: {
        findUnique: async ({ where }: { where: { businessId: string } }) => {
          const s = store.settings.get(where.businessId);
          return s
            ? { xeroPushEnabled: s.xeroPushEnabled, xeroAccountMappingJson: s.xeroAccountMappingJson ?? null }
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
      xeroSyncLink: {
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
  xeroAmount,
  xeroDate,
  xeroTaxTypeFor,
  XERO_TAX_TYPE_NONE,
  XeroPushError,
  buildXeroContactPayload,
  buildXeroInvoicePayload,
  buildXeroPaymentPayload,
  buildXeroBillPayload,
  buildXeroSpendTxnPayload,
  buildXeroBillPaymentPayload,
  parseXeroAccountMapping,
  DEFAULT_XERO_ACCOUNT_MAPPING,
  getXeroAccountMapping,
  missingAccountCodes,
  expenseAccountCode,
  isXeroPushEnabled,
  getXeroSyncState,
  getXeroPushHealth,
  pushClient,
  pushInvoice,
  pushPayment,
  pushSupplier,
  pushSupplierBill,
  pushExpense,
  pushMileage,
} from "@/server/xero-push";

// ---------------------------------------------------------------------------
// Fixtures & helpers
// ---------------------------------------------------------------------------

const BIZ = "biz-1";
const OTHER_BIZ = "biz-2";
const TENANT = "tenant-abc";

let fetchMock: ReturnType<typeof vi.fn>;
const realFetch = globalThis.fetch;

function seedEnabled(businessId = BIZ, scope = "accounting.contacts.write accounting.transactions.write") {
  store.settings.set(businessId, { xeroPushEnabled: true });
  store.connections.set(`${businessId}|xero`, {
    providerUserId: TENANT,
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
  if (existing) existing.xeroAccountMappingJson = raw;
  else store.settings.set(BIZ, { xeroPushEnabled: false, xeroAccountMappingJson: raw });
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
  const [url, init] = fetchMock.mock.calls[i] as [string, { method: string; headers: Record<string, string>; body?: string }];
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

describe("money boundary (integer pence → exact decimal strings)", () => {
  it("formats common pence values without floats", () => {
    expect(xeroAmount(0n)).toBe("0.00");
    expect(xeroAmount(5n)).toBe("0.05");
    expect(xeroAmount(1234n)).toBe("12.34");
    expect(xeroAmount(100000n)).toBe("1000.00");
    expect(xeroAmount(1234)).toBe("12.34");
    expect(xeroAmount(null)).toBe("0.00");
    expect(xeroAmount(undefined)).toBe("0.00");
  });

  it("handles negatives and pence beyond Number.MAX_SAFE_INTEGER", () => {
    expect(xeroAmount(-250n)).toBe("-2.50");
    // 9007199254740993 is not representable as a float — BigInt path must be exact.
    expect(xeroAmount(9007199254740993n)).toBe("90071992547409.93");
  });

  it("serialises dates as YYYY-MM-DD in local time", () => {
    expect(xeroDate(new Date(2026, 9, 4))).toBe("2026-10-04");
    expect(xeroDate(new Date(2026, 0, 5))).toBe("2026-01-05");
  });
});

// ---------------------------------------------------------------------------
// 2. Tax mapping
// ---------------------------------------------------------------------------

describe("tax type mapping", () => {
  it("maps supported UK sales (output) rates", () => {
    expect(xeroTaxTypeFor(0)).toBe("ZERORATEDOUTPUT");
    expect(xeroTaxTypeFor(500)).toBe("RROUTPUT");
    expect(xeroTaxTypeFor(2000)).toBe("OUTPUT2");
  });

  it("mirrors the purchase (input) side", () => {
    expect(xeroTaxTypeFor(0, "purchase")).toBe("ZERORATEDINPUT");
    expect(xeroTaxTypeFor(500, "purchase")).toBe("RRINPUT");
    expect(xeroTaxTypeFor(2000, "purchase")).toBe("INPUT2");
  });

  it("throws loudly on unsupported rates instead of guessing", () => {
    expect(() => xeroTaxTypeFor(750)).toThrow(XeroPushError);
    expect(() => xeroTaxTypeFor(1950)).toThrow(/Unsupported VAT rate 1950bp/);
    expect(() => xeroTaxTypeFor(750, "purchase")).toThrow(XeroPushError);
  });
});

// ---------------------------------------------------------------------------
// 3. DTO builders
// ---------------------------------------------------------------------------

describe("buildXeroContactPayload", () => {
  it("trims fields, orders phones mobile-first and omits empty optionals", () => {
    const p = buildXeroContactPayload({
      name: "  Acme Ltd  ",
      email: " a@b.test ",
      mobile: " +447700900123 ",
      phone: " 0113 000 0000 ",
      website: null,
      vatNumber: " GB123 ",
      addressLine1: " 1 High St ",
      city: " Leeds ",
      postcode: " LS1 1AA ",
    });
    expect(p.Name).toBe("Acme Ltd");
    expect(p.EmailAddress).toBe("a@b.test");
    expect(p.TaxNumber).toBe("GB123");
    expect(p.Website).toBeUndefined();
    expect(p.Phones).toEqual([
      { PhoneType: "MOBILE", PhoneNumber: "+447700900123" },
      { PhoneType: "DEFAULT", PhoneNumber: "0113 000 0000" },
    ]);
    expect(p.Addresses).toEqual([
      { AddressType: "STREET", AddressLine1: "1 High St", City: "Leeds", PostalCode: "LS1 1AA" },
    ]);
  });

  it("never emits an empty Name", () => {
    expect(buildXeroContactPayload({ name: "   " }).Name).toBe("Unnamed contact");
    expect(buildXeroContactPayload({ name: "X" }).Addresses).toBeUndefined();
    expect(buildXeroContactPayload({ name: "X" }).Phones).toBeUndefined();
  });
});

describe("buildXeroInvoicePayload", () => {
  const base = {
    invoiceNumber: "INV-00001-2026",
    type: "INVOICE" as const,
    status: "SENT",
    currency: "GBP",
    issuedAt: new Date(2026, 9, 1),
    dueAt: new Date(2026, 9, 31),
    createdAt: new Date(2026, 8, 1),
    isCisReverseCharge: false,
  };

  it("maps net/tax pence to strings and picks qty × unit amount", () => {
    const p = buildXeroInvoicePayload(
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
      { Name: "Bob Builder" },
    );
    expect(p.Type).toBe("ACCREC");
    expect(p.Status).toBe("AUTHORISED");
    expect(p.Date).toBe("2026-10-01");
    expect(p.DueDate).toBe("2026-10-31");
    expect(p.LineItems).toEqual([
      {
        Description: "Widgets",
        Quantity: 2,
        UnitAmount: "50.00",
        LineAmount: "100.00",
        TaxAmount: "20.00",
        TaxType: "OUTPUT2",
      },
    ]);
  });

  it("pushes labour lines as hours × hourly rate and per-line VAT rates", () => {
    const p = buildXeroInvoicePayload(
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
      { Name: "Bob Builder" },
    );
    expect(p.LineItems[0]).toMatchObject({
      Quantity: 2.5,
      UnitAmount: "40.00",
      LineAmount: "100.00",
      TaxAmount: "5.00",
      TaxType: "RROUTPUT",
    });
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
    const p = buildXeroInvoicePayload(base, lines, { Name: "Bob Builder" });
    expect(p.LineItems).toHaveLength(1);
    expect(p.LineItems[0].Description).toBe("Real");
    expect(p.LineItems[0].TaxType).toBe("ZERORATEDOUTPUT");

    expect(() => buildXeroInvoicePayload(base, [lines[0]], { Name: "Bob Builder" })).toThrow(
      /no confirmed line items/,
    );
  });

  it("maps credit notes and VOID, and omits DueDate when absent", () => {
    const p = buildXeroInvoicePayload(
      { ...base, type: "CREDIT_NOTE", status: "VOID", dueAt: null },
      [
        {
          description: "Credit",
          quantity: 1,
          unitCostPence: 100,
          labourHours: null,
          labourRatePencePerHour: null,
          vatRateBp: 2000,
          isConfirmed: true,
        },
      ],
      { ContactID: "c-9" },
    );
    expect(p.Type).toBe("ACCRECCREDIT");
    expect(p.Status).toBe("VOIDED");
    expect(p.DueDate).toBeUndefined();
    expect(p.Contact).toEqual({ ContactID: "c-9" });
  });

  it("CIS reverse charge zeroes output VAT per line", () => {
    const p = buildXeroInvoicePayload(
      { ...base, isCisReverseCharge: true },
      [
        {
          description: "CIS labour",
          quantity: 1,
          unitCostPence: null,
          labourHours: 4,
          labourRatePencePerHour: 2500,
          vatRateBp: 2000,
          isConfirmed: true,
        },
      ],
      { Name: "Subbie" },
    );
    expect(p.LineItems[0]).toMatchObject({
      LineAmount: "100.00",
      TaxAmount: "0.00",
      TaxType: "ZERORATEDOUTPUT",
    });
  });

  it("fails loudly when a line carries an unsupported VAT rate", () => {
    expect(() =>
      buildXeroInvoicePayload(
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
        { Name: "Bob Builder" },
      ),
    ).toThrow(/Unsupported VAT rate 750bp/);
  });
});

describe("buildXeroPaymentPayload", () => {
  it("maps amount/date/reference", () => {
    const p = buildXeroPaymentPayload(
      { amountPence: 12000n, receivedAt: new Date(2026, 9, 5), reference: "  BACS  " },
      "inv-remote-1",
    );
    expect(p).toEqual({
      Invoice: { InvoiceID: "inv-remote-1" },
      Date: "2026-10-05",
      Amount: "120.00",
      Reference: "BACS",
    });
  });

  it("truncates long references and drops empty ones", () => {
    const long = "x".repeat(300);
    const p = buildXeroPaymentPayload(
      { amountPence: 100, receivedAt: new Date(2026, 9, 5), reference: long },
      "i",
    );
    expect(p.Reference).toHaveLength(255);
    const none = buildXeroPaymentPayload(
      { amountPence: 100, receivedAt: new Date(2026, 9, 5), reference: "   " },
      "i",
    );
    expect(none.Reference).toBeUndefined();
  });

  it("rejects non-positive amounts", () => {
    expect(() =>
      buildXeroPaymentPayload({ amountPence: 0n, receivedAt: new Date(), reference: null }, "i"),
    ).toThrow(XeroPushError);
    expect(() =>
      buildXeroPaymentPayload({ amountPence: -100n, receivedAt: new Date(), reference: null }, "i"),
    ).toThrow(/positive/);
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
    store.settings.set(BIZ, { xeroPushEnabled: true });
    seedClient();
    const outcome = await pushInvoice(BIZ, "inv-1");
    expect(outcome.pushed).toBe(false);
    expect(outcome.state.status).toBe("NOT_CONFIGURED");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(store.links.size).toBe(0);
  });

  it("isXeroPushEnabled requires BOTH flag and connection", async () => {
    expect(await isXeroPushEnabled(BIZ)).toBe(false);
    store.settings.set(BIZ, { xeroPushEnabled: true });
    expect(await isXeroPushEnabled(BIZ)).toBe(false);
    store.connections.set(`${BIZ}|xero`, {
      providerUserId: TENANT,
      expiresAt: new Date(),
      createdAt: new Date(),
      scope: null,
    });
    expect(await isXeroPushEnabled(BIZ)).toBe(true);
    store.settings.set(BIZ, { xeroPushEnabled: false });
    expect(await isXeroPushEnabled(BIZ)).toBe(false);
  });

  it("getXeroSyncState reports NOT_CONFIGURED while push is off (rows hidden)", async () => {
    seedLink(BIZ, "invoice", "inv-1");
    expect((await getXeroSyncState(BIZ, "invoice", "inv-1")).status).toBe("NOT_CONFIGURED");
    seedEnabled();
    expect((await getXeroSyncState(BIZ, "invoice", "inv-1")).status).toBe("SYNCED");
  });
});

// ---------------------------------------------------------------------------
// 5. pushClient — create, update, adopt, errors
// ---------------------------------------------------------------------------

describe("pushClient", () => {
  it("creates a contact, writes PENDING → SYNCED, sends tenant + bearer headers", async () => {
    seedEnabled();
    seedClient();
    queue({ status: 201, body: { Contacts: [{ ContactID: "c-new" }] } });

    const outcome = await pushClient(BIZ, "cli-1");
    expect(outcome.pushed).toBe(true);
    expect(outcome.state.status).toBe("SYNCED");
    expect(outcome.state.remoteId).toBe("c-new");
    expect(outcome.state.lastError).toBeNull();

    const req = call(0);
    expect(req.method).toBe("POST");
    expect(req.url).toBe("https://api.xero.com/api.xro/2.0/Contacts");
    expect(req.headers.Authorization).toBe("Bearer test-token");
    expect(req.headers["xero-tenant-id"]).toBe(TENANT);
    expect(req.body).toMatchObject({ Name: "Acme Ltd", EmailAddress: "ap@acme.test" });

    expect(linkStatuses("client", "cli-1")).toEqual(["PENDING", "SYNCED"]);
    const link = store.links.get(`${BIZ}|client|cli-1`)!;
    expect(link.remoteId).toBe("c-new");
    expect(link.lastPushedAt).toBeInstanceOf(Date);
  });

  it("updates (PUT) when a remoteId already exists — re-push is create-or-update", async () => {
    seedEnabled();
    seedClient();
    seedLink(BIZ, "client", "cli-1", { remoteId: "c-existing" });
    queue({ status: 200, body: { Contacts: [{ ContactID: "c-existing" }] } });

    const outcome = await pushClient(BIZ, "cli-1");
    expect(outcome.state.remoteId).toBe("c-existing");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(call(0).method).toBe("PUT");
    expect(call(0).url).toBe("https://api.xero.com/api.xro/2.0/Contacts/c-existing");
  });

  it("recreates (POST) when the remote row was deleted in Xero (PUT 404)", async () => {
    seedEnabled();
    seedClient();
    seedLink(BIZ, "client", "cli-1", { remoteId: "c-gone" });
    queue(
      { status: 404, body: { ElementNotFound: { Message: "not found" } } },
      { status: 201, body: { Contacts: [{ ContactID: "c-reborn" }] } },
    );

    const outcome = await pushClient(BIZ, "cli-1");
    expect(outcome.state.remoteId).toBe("c-reborn");
    expect(call(0).method).toBe("PUT");
    expect(call(1).method).toBe("POST");
  });

  it("adopts the existing remote contact on a duplicate response", async () => {
    seedEnabled();
    seedClient();
    queue(
      { status: 400, body: { validation: { Contacts: [{ Message: "The Contact name already exists" }] } } },
      { status: 200, body: { Contacts: [{ ContactID: "c-orig" }] } },
    );

    const outcome = await pushClient(BIZ, "cli-1");
    expect(outcome.state.status).toBe("SYNCED");
    expect(outcome.state.remoteId).toBe("c-orig");
    expect(call(1).url).toContain("where=Name");
    expect(call(1).url).toContain("Acme+Ltd"); // URLSearchParams encodes spaces as +
  });

  it("HTTP failure → ERROR row (outcome, never a throw)", async () => {
    seedEnabled();
    seedClient();
    queue({ status: 422, body: { ErrorNumber: 10, Message: "Validation failed" } });

    const outcome = await pushClient(BIZ, "cli-1");
    expect(outcome.pushed).toBe(true);
    expect(outcome.state.status).toBe("ERROR");
    expect(outcome.state.lastError).toContain("Xero API error 422");
    const link = store.links.get(`${BIZ}|client|cli-1`)!;
    expect(link.status).toBe("ERROR");
    expect(link.lastError).toContain("Validation failed");
  });

  it("401/403 errors tell the user to reconnect Xero", async () => {
    seedEnabled();
    seedClient();
    queue({ status: 401, body: { ErrorNumber: 16, Message: "Token revoked" } });

    const outcome = await pushClient(BIZ, "cli-1");
    expect(outcome.state.status).toBe("ERROR");
    expect(outcome.state.lastError).toContain("reconnect Xero");
  });

  it("429 rate limit retries once and succeeds", async () => {
    seedEnabled();
    seedClient();
    queue(
      { status: 429, body: "slow down", headers: { "retry-after": "0" } },
      { status: 201, body: { Contacts: [{ ContactID: "c-ok" }] } },
    );

    const outcome = await pushClient(BIZ, "cli-1");
    expect(outcome.state.status).toBe("SYNCED");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

// ---------------------------------------------------------------------------
// 6. pushInvoice — contacts, cascades, errors
// ---------------------------------------------------------------------------

describe("pushInvoice", () => {
  it("pushes with the bill-to snapshot contact when there is no linked client", async () => {
    seedEnabled();
    seedInvoice();
    queue({ status: 201, body: { Invoices: [{ InvoiceID: "i-1" }] } });

    const outcome = await pushInvoice(BIZ, "inv-1");
    expect(outcome.state.status).toBe("SYNCED");
    expect(outcome.state.remoteId).toBe("i-1");

    const req = call(0);
    expect(req.url).toBe("https://api.xero.com/api.xro/2.0/Invoices");
    expect(req.body).toMatchObject({
      InvoiceNumber: "INV-00001-2026",
      Contact: { Name: "Bob Builder" },
      CurrencyCode: "GBP",
    });
    expect((req.body!.LineItems as unknown[]).length).toBe(1);
    expect(linkStatuses("invoice", "inv-1")).toEqual(["PENDING", "SYNCED"]);
  });

  it("uses an already-synced client's ContactID without re-pushing the client", async () => {
    seedEnabled();
    seedInvoice("inv-1", BIZ, { clientId: "cli-1" });
    seedClient("cli-1");
    seedLink(BIZ, "client", "cli-1", { remoteId: "c-known" });
    queue({ status: 201, body: { Invoices: [{ InvoiceID: "i-2" }] } });

    const outcome = await pushInvoice(BIZ, "inv-1");
    expect(outcome.state.remoteId).toBe("i-2");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect((call(0).body as { Contact: unknown }).Contact).toEqual({ ContactID: "c-known" });
  });

  it("cascades: pushes the linked client first, then the invoice", async () => {
    seedEnabled();
    seedInvoice("inv-1", BIZ, { clientId: "cli-1" });
    seedClient("cli-1");
    queue(
      { status: 201, body: { Contacts: [{ ContactID: "c-1" }] } },
      { status: 201, body: { Invoices: [{ InvoiceID: "i-3" }] } },
    );

    const outcome = await pushInvoice(BIZ, "inv-1");
    expect(outcome.state.status).toBe("SYNCED");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(call(0).url).toContain("/Contacts");
    expect(call(1).url).toContain("/Invoices");
    expect((call(1).body as { Contact: unknown }).Contact).toEqual({ ContactID: "c-1" });
    expect(store.links.get(`${BIZ}|client|cli-1`)!.status).toBe("SYNCED");
  });

  it("cascades payments after a successful invoice push", async () => {
    seedEnabled();
    seedInvoice();
    seedPayment();
    queue(
      { status: 201, body: { Invoices: [{ InvoiceID: "i-4" }] } },
      { status: 201, body: { Payments: [{ PaymentID: "p-4" }] } },
    );

    const outcome = await pushInvoice(BIZ, "inv-1");
    expect(outcome.state.status).toBe("SYNCED");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(call(1).url).toBe("https://api.xero.com/api.xro/2.0/Payments");
    expect(call(1).body).toMatchObject({ Invoice: { InvoiceID: "i-4" }, Amount: "120.00" });
    expect(store.links.get(`${BIZ}|payment|pay-1`)!.status).toBe("SYNCED");
  });

  it("records ERROR (not a throw) when Xero rejects the invoice", async () => {
    seedEnabled();
    seedInvoice();
    queue({ status: 400, body: { Message: "bad payload" } });

    const outcome = await pushInvoice(BIZ, "inv-1");
    expect(outcome.state.status).toBe("ERROR");
    expect(outcome.state.lastError).toContain("Xero API error 400");
  });

  it("records ERROR when a line carries an unsupported VAT rate", async () => {
    seedEnabled();
    seedInvoice("inv-1", BIZ, {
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

    const outcome = await pushInvoice(BIZ, "inv-1");
    expect(outcome.state.status).toBe("ERROR");
    expect(outcome.state.lastError).toContain("Unsupported VAT rate 750bp");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("adopts an existing invoice on a duplicate response", async () => {
    seedEnabled();
    seedInvoice();
    queue(
      { status: 409, body: { status: 409, detail: "Duplicate" } },
      { status: 200, body: { Invoices: [{ InvoiceID: "i-orig" }] } },
    );

    const outcome = await pushInvoice(BIZ, "inv-1");
    expect(outcome.state.status).toBe("SYNCED");
    expect(outcome.state.remoteId).toBe("i-orig");
    expect(call(1).url).toContain("where=InvoiceNumber");
  });
});

// ---------------------------------------------------------------------------
// 7. pushPayment — idempotency & invoice-first ordering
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
    seedInvoice();
    seedPayment();
    queue(
      { status: 201, body: { Invoices: [{ InvoiceID: "i-first" }] } },
      { status: 201, body: { Payments: [{ PaymentID: "p-first" }] } },
    );

    const outcome = await pushPayment(BIZ, "pay-1");
    // The invoice cascade inside ensureInvoiceSynced pushed this payment; the
    // outer call must detect that and not POST it a second time.
    expect(outcome.pushed).toBe(false);
    expect(outcome.state.status).toBe("SYNCED");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(call(0).url).toContain("/Invoices");
    expect(call(1).url).toContain("/Payments");
    expect(linkStatuses("payment", "pay-1")).toEqual(["PENDING", "SYNCED"]);
    expect(store.links.get(`${BIZ}|payment|pay-1`)!.remoteId).toBe("p-first");
  });

  it("skips payments on credit notes (movements, not payments)", async () => {
    seedEnabled();
    seedPayment("pay-1", BIZ, { invoiceType: "CREDIT_NOTE" });

    const outcome = await pushPayment(BIZ, "pay-1");
    expect(outcome.pushed).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(store.links.size).toBe(0);
  });

  it("fails (XeroPushError) when the invoice behind the payment cannot sync", async () => {
    seedEnabled();
    seedInvoice();
    seedPayment();
    queue({ status: 500, body: { Message: "boom" } });

    await expect(pushPayment(BIZ, "pay-1")).rejects.toThrow(
      /Invoice could not be pushed to Xero/,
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
// 8. Tenant isolation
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

    expect((await getXeroSyncState(BIZ, "invoice", "inv-shared")).status).toBe("NOT_CONFIGURED");
    const otherState = await getXeroSyncState(OTHER_BIZ, "invoice", "inv-shared");
    expect(otherState.status).toBe("SYNCED");
    expect(otherState.remoteId).toBe("r-other");
  });

  it("pushInvoice sends the caller's tenant id, not another connection's", async () => {
    seedEnabled(BIZ, "contacts.write transactions.write");
    store.connections.set(`${BIZ}|xero`, {
      providerUserId: TENANT,
      expiresAt: new Date(),
      createdAt: new Date(),
      scope: null,
    });
    seedInvoice();
    queue({ status: 201, body: { Invoices: [{ InvoiceID: "i-t" }] } });

    await pushInvoice(BIZ, "inv-1");
    expect(call(0).headers["xero-tenant-id"]).toBe(TENANT);
  });
});

// ---------------------------------------------------------------------------
// 9. Push health (settings UI)
// ---------------------------------------------------------------------------

describe("getXeroPushHealth", () => {
  it("reports flag, connection and write-scope state", async () => {
    // Nothing configured.
    let health = await getXeroPushHealth(BIZ);
    expect(health).toMatchObject({ enabled: false, connected: false, pushReady: false });

    // Flag on, connected with write scopes.
    seedEnabled(BIZ);
    health = await getXeroPushHealth(BIZ);
    expect(health).toMatchObject({
      enabled: true,
      connected: true,
      pushReady: true,
      hasWriteScopes: true,
      providerUserId: TENANT,
    });

    // Legacy read-only grant → reconnect needed.
    store.connections.set(`${BIZ}|xero`, {
      providerUserId: TENANT,
      expiresAt: new Date("2026-11-01T00:00:00Z"),
      createdAt: new Date("2026-01-01T00:00:00Z"),
      scope: "accounting.read offline_access",
    });
    health = await getXeroPushHealth(BIZ);
    expect(health).toMatchObject({ connected: true, hasWriteScopes: false });
    expect(health.expiresAt).toBe(new Date("2026-11-01T00:00:00Z").toISOString());
    expect(health.connectedAt).toBe(new Date("2026-01-01T00:00:00Z").toISOString());
  });
});

// ---------------------------------------------------------------------------
// 10. Account mapping — parse, defaults, pre-flight, expense code selection
// ---------------------------------------------------------------------------

describe("account mapping", () => {
  it("falls back to the Xero UK standard chart when unset/unparseable", () => {
    for (const raw of [null, undefined, "", "not json", "null", '"str"', "{}"]) {
      expect(parseXeroAccountMapping(raw)).toEqual({
        salesAccountCode: "200",
        defaultPurchasesAccountCode: "429",
        defaultBankAccountCode: "090",
        mileageAccountCode: "449",
        hmrcCategoryOverrides: {},
      });
    }
  });

  it("keeps valid stored codes, trims them, and drops junk overrides", () => {
    const parsed = parseXeroAccountMapping(
      JSON.stringify({
        salesAccountCode: " 310 ",
        defaultPurchasesAccountCode: "",
        hmrcCategoryOverrides: { " 42 ": " 401 ", "43": "   ", "44": 123, "45": null },
      }),
    );
    expect(parsed.salesAccountCode).toBe("310");
    expect(parsed.defaultPurchasesAccountCode).toBe("429"); // blank → default
    // Keys and values are trimmed; blank / non-string override entries are dropped.
    expect(parsed.hmrcCategoryOverrides).toEqual({ "42": "401" });
    expect(parsed.mileageAccountCode).toBe("449");
  });

  it("ignores a non-object overrides payload", () => {
    const parsed = parseXeroAccountMapping(JSON.stringify({ hmrcCategoryOverrides: "nope" }));
    expect(parsed.hmrcCategoryOverrides).toEqual({});
    expect(parsed.salesAccountCode).toBe("200");
  });

  it("missingAccountCodes flags every blank required code, none when complete", () => {
    expect(missingAccountCodes(DEFAULT_XERO_ACCOUNT_MAPPING)).toEqual([]);
    expect(
      missingAccountCodes({
        ...DEFAULT_XERO_ACCOUNT_MAPPING,
        salesAccountCode: " ",
        mileageAccountCode: "",
      }),
    ).toEqual(["sales account code", "mileage account code"]);
  });

  it("expenseAccountCode prefers the HMRC-category override over the default", () => {
    const mapping = { ...DEFAULT_XERO_ACCOUNT_MAPPING, hmrcCategoryOverrides: { "42": "401" } };
    expect(expenseAccountCode(mapping, "42")).toBe("401");
    expect(expenseAccountCode(mapping, "99")).toBe("429");
  });

  it("getXeroAccountMapping reads the settings row (defaults when absent)", async () => {
    expect(await getXeroAccountMapping(BIZ)).toEqual({
      salesAccountCode: "200",
      defaultPurchasesAccountCode: "429",
      defaultBankAccountCode: "090",
      mileageAccountCode: "449",
      hmrcCategoryOverrides: {},
    });

    seedEnabled();
    seedMapping(JSON.stringify({ salesAccountCode: "310", hmrcCategoryOverrides: { "42": "401" } }));
    expect(await getXeroAccountMapping(BIZ)).toMatchObject({
      salesAccountCode: "310",
      defaultPurchasesAccountCode: "429",
      hmrcCategoryOverrides: { "42": "401" },
    });
  });
});

// ---------------------------------------------------------------------------
// 11. Expenditure builders — bills, spend-money, bill payments
// ---------------------------------------------------------------------------

describe("buildXeroBillPayload", () => {
  const base = {
    billNumber: "BILL-0001",
    dateIssued: new Date(2026, 9, 2),
    notes: null as string | null,
  };

  it("maps an ACCPAY bill with purchase tax types and the purchases account code", () => {
    const p = buildXeroBillPayload(
      { ...base, notes: "  Stationery  " },
      [
        { description: "Paper", quantity: 2, unitCostPence: 2000n, totalPence: 4000n, vatRateBp: 2000 },
        { description: "Ink", quantity: 1, unitCostPence: 1500n, totalPence: 1500n, vatRateBp: 500 },
        { description: "Books", quantity: 1, unitCostPence: 999n, totalPence: 999n, vatRateBp: 0 },
      ],
      { ContactID: "sup-c" },
      "429",
    );
    expect(p).toMatchObject({
      Type: "ACCPAY",
      Contact: { ContactID: "sup-c" },
      InvoiceNumber: "BILL-0001",
      Date: "2026-10-02",
      Status: "AUTHORISED",
      Reference: "Stationery",
    });
    expect(p.LineItems).toEqual([
      {
        Description: "Paper",
        Quantity: 2,
        UnitAmount: "20.00",
        LineAmount: "40.00",
        TaxAmount: "8.00",
        TaxType: "INPUT2",
        AccountCode: "429",
      },
      {
        Description: "Ink",
        Quantity: 1,
        UnitAmount: "15.00",
        LineAmount: "15.00",
        TaxAmount: "0.75",
        TaxType: "RRINPUT",
        AccountCode: "429",
      },
      {
        Description: "Books",
        Quantity: 1,
        UnitAmount: "9.99",
        LineAmount: "9.99",
        TaxAmount: "0.00",
        TaxType: "ZERORATEDINPUT",
        AccountCode: "429",
      },
    ]);
  });

  it("falls back to qty 1 / description placeholder and drops an empty Reference", () => {
    const p = buildXeroBillPayload(
      base,
      [{ description: "  ", quantity: 0, unitCostPence: 100, totalPence: 100, vatRateBp: 0 }],
      { Name: "Tools" },
      "429",
    );
    expect(p.LineItems[0]).toMatchObject({ Description: "Line item", Quantity: 1 });
    expect(p.Reference).toBeUndefined();

    const long = buildXeroBillPayload(
      { ...base, notes: "x".repeat(300) },
      [{ description: "a", quantity: 1, unitCostPence: 1, totalPence: 1, vatRateBp: 0 }],
      { Name: "Tools" },
      "429",
    );
    expect(long.Reference).toHaveLength(255);
  });

  it("refuses an empty bill and unsupported purchase VAT rates", () => {
    expect(() => buildXeroBillPayload(base, [], { Name: "Tools" }, "429")).toThrow(
      /no line items/,
    );
    expect(() =>
      buildXeroBillPayload(
        base,
        [{ description: "Odd", quantity: 1, unitCostPence: 1, totalPence: 1, vatRateBp: 750 }],
        { Name: "Tools" },
        "429",
      ),
    ).toThrow(/Unsupported VAT rate 750bp/);
  });
});

describe("buildXeroSpendTxnPayload", () => {
  const txn = { date: new Date(2026, 9, 3), contactName: "Site parking", reference: "exp-1" };

  it("builds an inclusive-amount SPEND txn from the bank account", () => {
    const p = buildXeroSpendTxnPayload(
      txn,
      { description: "  Parking  ", amountPence: 650n, vatRateBp: null },
      "429",
      "090",
    );
    expect(p).toMatchObject({
      Type: "SPEND",
      Contact: { Name: "Site parking" },
      Date: "2026-10-03",
      Status: "AUTHORISED",
      Reference: "exp-1",
      LineAmountTypes: "Inclusive",
      FromAccountCode: "090",
    });
    expect(p.LineItems).toEqual([
      {
        Description: "Parking",
        Quantity: 1,
        UnitAmount: "6.50",
        LineAmount: "6.50",
        TaxType: XERO_TAX_TYPE_NONE,
        AccountCode: "429",
      },
    ]);
  });

  it("maps a purchase VAT rate and omits an empty reference", () => {
    const p = buildXeroSpendTxnPayload(
      { ...txn, reference: "   " },
      { description: "Materials", amountPence: 10000, vatRateBp: 2000 },
      "430",
      "090",
    );
    expect(p.Reference).toBeUndefined();
    expect(p.LineItems[0]).toMatchObject({ TaxType: "INPUT2", UnitAmount: "100.00" });
  });

  it("rejects non-positive amounts", () => {
    expect(() =>
      buildXeroSpendTxnPayload(txn, { description: "x", amountPence: 0n, vatRateBp: null }, "429", "090"),
    ).toThrow(/positive/);
    expect(() =>
      buildXeroSpendTxnPayload(txn, { description: "x", amountPence: -1n, vatRateBp: null }, "429", "090"),
    ).toThrow(XeroPushError);
  });
});

describe("buildXeroBillPaymentPayload", () => {
  it("pays the bill from the mapped bank account", () => {
    const p = buildXeroBillPaymentPayload(
      { amountPence: 5000n, paidAt: new Date(2026, 9, 15) },
      "bill-remote",
      "090",
    );
    expect(p).toEqual({
      Invoice: { InvoiceID: "bill-remote" },
      Account: { Code: "090" },
      Date: "2026-10-15",
      Amount: "50.00",
    });
  });

  it("rejects non-positive amounts", () => {
    expect(() => buildXeroBillPaymentPayload({ amountPence: 0, paidAt: new Date() }, "i", "090")).toThrow(
      /positive/,
    );
  });
});

describe("invoice line account codes", () => {
  const base = {
    invoiceNumber: "INV-1",
    type: "INVOICE" as const,
    status: "SENT",
    currency: "GBP",
    issuedAt: new Date(2026, 9, 1),
    dueAt: null,
    createdAt: new Date(2026, 8, 1),
    isCisReverseCharge: false,
  };
  const line = {
    description: "Widgets",
    quantity: 1,
    unitCostPence: 100,
    labourHours: null,
    labourRatePencePerHour: null,
    vatRateBp: 2000,
    isConfirmed: true,
  };

  it("adds the mapped sales account code to every line when provided", () => {
    const withCode = buildXeroInvoicePayload(base, [line], { Name: "Bob" }, { salesAccountCode: "200" });
    expect(withCode.LineItems[0].AccountCode).toBe("200");

    const without = buildXeroInvoicePayload(base, [line], { Name: "Bob" });
    expect(without.LineItems[0].AccountCode).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// 12. Expenditure pushers — supplier, bill (+payment leg), expense, mileage
// ---------------------------------------------------------------------------

describe("pushSupplier", () => {
  it("creates the supplier contact and records a supplier sync link", async () => {
    seedEnabled();
    seedSupplier();
    queue({ status: 201, body: { Contacts: [{ ContactID: "sup-c" }] } });

    const outcome = await pushSupplier(BIZ, "sup-1");
    expect(outcome.state.status).toBe("SYNCED");
    expect(call(0).method).toBe("POST");
    expect(call(0).url).toContain("/Contacts");
    expect(call(0).body).toMatchObject({ Name: "Tools & Co" });
    expect(linkStatuses("supplier", "sup-1")).toEqual(["PENDING", "SYNCED"]);
  });

  it("404s for a supplier outside the tenant", async () => {
    seedEnabled();
    await expect(pushSupplier(BIZ, "sup-missing")).rejects.toThrow("Supplier not found");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("pushSupplierBill", () => {
  it("cascades supplier → ACCPAY bill → payment leg for a paid bill", async () => {
    seedEnabled();
    seedSupplier();
    seedBill("bill-1", BIZ, { datePaid: new Date(2026, 9, 15) });
    queue(
      { status: 201, body: { Contacts: [{ ContactID: "sup-c" }] } },
      { status: 201, body: { Invoices: [{ InvoiceID: "bill-remote" }] } },
      { status: 201, body: { Payments: [{ PaymentID: "bp-1" }] } },
    );

    const outcome = await pushSupplierBill(BIZ, "bill-1");
    expect(outcome.state.status).toBe("SYNCED");
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(call(0).url).toContain("/Contacts");
    expect(call(1).url).toContain("/Invoices");
    expect(call(1).body).toMatchObject({
      Type: "ACCPAY",
      InvoiceNumber: "BILL-0001",
      Contact: { ContactID: "sup-c" },
      Reference: "Stationery run",
    });
    expect((call(1).body as { LineItems: Array<Record<string, unknown>> }).LineItems[0]).toMatchObject({
      TaxType: "INPUT2",
      AccountCode: "429",
      LineAmount: "40.00",
      TaxAmount: "8.00",
    });
    expect(call(2).url).toContain("/Payments");
    expect(call(2).body).toEqual({
      Invoice: { InvoiceID: "bill-remote" },
      Account: { Code: "090" },
      Date: "2026-10-15",
      Amount: "50.00",
    });
    expect(store.links.get(`${BIZ}|supplier|sup-1`)!.status).toBe("SYNCED");
    expect(store.links.get(`${BIZ}|bill|bill-1`)!.status).toBe("SYNCED");
    expect(store.links.get(`${BIZ}|bill_payment|bill-1`)!.status).toBe("SYNCED");
  });

  it("omits the payment leg for an unpaid bill", async () => {
    seedEnabled();
    seedSupplier();
    seedBill();
    queue(
      { status: 201, body: { Contacts: [{ ContactID: "sup-c" }] } },
      { status: 201, body: { Invoices: [{ InvoiceID: "bill-remote" }] } },
    );

    const outcome = await pushSupplierBill(BIZ, "bill-1");
    expect(outcome.state.status).toBe("SYNCED");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(store.links.has(`${BIZ}|bill_payment|bill-1`)).toBe(false);
  });

  it("records ERROR (no API call) when the bill has no supplier assigned", async () => {
    seedEnabled();
    seedBill("bill-1", BIZ, { supplierId: null });

    const outcome = await pushSupplierBill(BIZ, "bill-1");
    expect(outcome.state.status).toBe("ERROR");
    expect(outcome.state.lastError).toContain("no supplier");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(linkStatuses("bill", "bill-1")).toEqual(["PENDING", "ERROR"]);
  });
});

describe("pushExpense", () => {
  it("creates a SPEND bank txn on the default purchases account (no VAT)", async () => {
    seedEnabled();
    seedExpense();
    queue({ status: 201, body: { BankTransactions: [{ BankTransactionID: "bt-1" }] } });

    const outcome = await pushExpense(BIZ, "exp-1");
    expect(outcome.state.status).toBe("SYNCED");
    const req = call(0);
    expect(req.method).toBe("POST");
    expect(req.url).toBe("https://api.xero.com/api.xro/2.0/BankTransactions");
    expect(req.body).toMatchObject({
      Type: "SPEND",
      Contact: { Name: "Site parking" },
      Date: "2026-10-03",
      Reference: "exp-1",
      LineAmountTypes: "Inclusive",
      FromAccountCode: "090",
    });
    expect((req.body as { LineItems: Array<Record<string, unknown>> }).LineItems[0]).toMatchObject({
      Description: "Site parking",
      UnitAmount: "6.50",
      TaxType: XERO_TAX_TYPE_NONE,
      AccountCode: "429",
    });
    expect(linkStatuses("expense", "exp-1")).toEqual(["PENDING", "SYNCED"]);
  });

  it("posts to the HMRC-category override account when one is configured", async () => {
    seedEnabled();
    seedMapping(JSON.stringify({ hmrcCategoryOverrides: { "42": "401" } }));
    seedExpense();
    queue({ status: 201, body: { BankTransactions: [{ BankTransactionID: "bt-2" }] } });

    await pushExpense(BIZ, "exp-1");
    const lines = (call(0).body as { LineItems: Array<Record<string, unknown>> }).LineItems;
    expect(lines[0].AccountCode).toBe("401");
  });

  it("maps a stored purchase VAT rate onto the line", async () => {
    seedEnabled();
    seedExpense("exp-1", BIZ, { vatRateBp: 2000, amountPence: 12000n });
    queue({ status: 201, body: { BankTransactions: [{ BankTransactionID: "bt-3" }] } });

    await pushExpense(BIZ, "exp-1");
    const lines = (call(0).body as { LineItems: Array<Record<string, unknown>> }).LineItems;
    expect(lines[0]).toMatchObject({ TaxType: "INPUT2", LineAmount: "120.00" });
  });

  it("404s for an expense outside the tenant", async () => {
    seedEnabled();
    await expect(pushExpense(BIZ, "exp-missing")).rejects.toThrow("Expense not found");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("pushMileage", () => {
  it("creates a no-VAT SPEND txn on the mileage account", async () => {
    seedEnabled();
    seedMileage();
    queue({ status: 201, body: { BankTransactions: [{ BankTransactionID: "bt-m" }] } });

    const outcome = await pushMileage(BIZ, "mlg-1");
    expect(outcome.state.status).toBe("SYNCED");
    const req = call(0);
    expect(req.url).toContain("/BankTransactions");
    expect(req.body).toMatchObject({
      Type: "SPEND",
      Contact: { Name: "Mileage" },
      Date: "2026-10-04",
      Reference: "mlg-1",
      FromAccountCode: "090",
    });
    expect((req.body as { LineItems: Array<Record<string, unknown>> }).LineItems[0]).toMatchObject({
      AccountCode: "449",
      TaxType: XERO_TAX_TYPE_NONE,
      LineAmount: "5.40",
      Quantity: 1,
    });
    expect((req.body as { LineItems: Array<{ Description: string }> }).LineItems[0].Description).toContain(
      "12 mi",
    );
    expect(linkStatuses("mileage", "mlg-1")).toEqual(["PENDING", "SYNCED"]);
  });

  it("404s for a mileage log outside the tenant", async () => {
    seedEnabled();
    await expect(pushMileage(BIZ, "mlg-missing")).rejects.toThrow("Mileage log not found");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
