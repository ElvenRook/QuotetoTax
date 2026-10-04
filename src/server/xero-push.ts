import "server-only";

import type { XeroSyncStatus } from "@prisma/client";
import { db } from "@/server/db";
import { getValidAccessToken } from "@/server/oauth";
import { ApiError } from "@/server/errors";
import { log } from "@/lib/log";
import { mulBp } from "@/lib/money";
import { lineSubtotalPence } from "@/lib/calc/invoice";

// ---------------------------------------------------------------------------
// Xero push sync — one-way QuotetoTax → Xero (Phase C.1)
//
// Locked decisions:
//   * Sync direction is one-way; Xero never writes back over local money fields.
//   * Sync failures NEVER block invoicing — they land in XeroSyncLink as ERROR
//     and surface as a badge + retry. Every push function returns its outcome
//     instead of throwing, except entity lookups (404, tenant isolation).
//   * Idempotency: XeroSyncLink is consulted before every create; a remoteId
//     means update (PUT), 409/duplicate responses adopt the existing remote row.
//   * Gated by BusinessSettings.xeroPushEnabled (default off) + an OAuth
//     connection — disabled = silent skip, no remote call, no row written.
//
// Money boundary: local values are integer pence (BigInt at the DB edge) and
// are serialised to exact 2dp decimal strings for Xero — never floats.
// ---------------------------------------------------------------------------

const XERO_API_BASE = "https://api.xero.com";
const REQUEST_TIMEOUT_MS = 20_000;
const MAX_ERROR_LENGTH = 1000;

export type XeroSyncEntity =
  | "invoice"
  | "client"
  | "payment"
  | "supplier"
  | "bill"
  | "bill_payment"
  | "expense"
  | "mileage";

/** NOT_CONFIGURED is derived (no XeroSyncLink row / push disabled) — never stored. */
export type XeroSyncLinkStatus = "NOT_CONFIGURED" | "PENDING" | "SYNCED" | "ERROR";

export interface XeroSyncState {
  status: XeroSyncLinkStatus;
  remoteId: string | null;
  lastError: string | null;
  lastPushedAt: string | null;
  updatedAt: string | null;
}

export interface XeroPushOutcome {
  /** false = skipped (push disabled or not connected) — never an error. */
  pushed: boolean;
  state: XeroSyncState;
}

export class XeroPushError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
    this.name = "XeroPushError";
  }
}

const NOT_CONFIGURED_STATE: XeroSyncState = {
  status: "NOT_CONFIGURED",
  remoteId: null,
  lastError: null,
  lastPushedAt: null,
  updatedAt: null,
};

function notConfigured(): XeroSyncState {
  return { ...NOT_CONFIGURED_STATE };
}

// ---------------------------------------------------------------------------
// Money & date boundary — integer pence → Xero decimal strings
// ---------------------------------------------------------------------------

/** Integer pence (BigInt or number) → exact Xero decimal string, e.g. 1234n → "12.34". */
export function xeroAmount(pence: bigint | number | null | undefined): string {
  const value = typeof pence === "bigint" ? pence : BigInt(Math.trunc(pence ?? 0));
  const negative = value < 0n;
  const abs = negative ? -value : value;
  const whole = abs / 100n;
  const cents = (abs % 100n).toString().padStart(2, "0");
  return `${negative ? "-" : ""}${whole}.${cents}`;
}

/** Local date semantics — YYYY-MM-DD in server-local time (matches invoice T00:00:00 stamps). */
export function xeroDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

// Xero UK default report tax types (system-defined in every GB org). The old
// OUTPUT0/OUTPUT5 codes do not exist on the UK side — 5% income uses RROUTPUT
// and 0% income uses ZERORATEDOUTPUT; purchases mirror with INPUT*/RRINPUT/
// ZERORATEDINPUT. Anything outside these fails the push loudly (ERROR badge)
// rather than silently sending tax Xero will recalculate differently.
const TAX_TYPE_SALES_BY_BP: Record<number, string> = {
  0: "ZERORATEDOUTPUT",
  500: "RROUTPUT",
  2000: "OUTPUT2",
};

const TAX_TYPE_PURCHASE_BY_BP: Record<number, string> = {
  0: "ZERORATEDINPUT",
  500: "RRINPUT",
  2000: "INPUT2",
};

/** No-VAT tax type (system-defined "No VAT") for records without a rate. */
export const XERO_TAX_TYPE_NONE = "NONE";

/**
 * Xero tax code for a basis-point rate on the sales (output) or purchase
 * (input) side. Only standard UK rates are supported; anything else throws
 * XeroPushError so the record lands in ERROR instead of a wrong-tax push.
 */
export function xeroTaxTypeFor(vatRateBp: number, side: "sales" | "purchase" = "sales"): string {
  const table = side === "purchase" ? TAX_TYPE_PURCHASE_BY_BP : TAX_TYPE_SALES_BY_BP;
  const taxType = table[vatRateBp];
  if (!taxType) {
    throw new XeroPushError(
      `Unsupported VAT rate ${vatRateBp}bp for Xero push (supported: 0, 500, 2000)`,
    );
  }
  return taxType;
}

// ---------------------------------------------------------------------------
// DTO builders — pure functions, unit-tested without DB or network
// ---------------------------------------------------------------------------

export interface XeroContactInput {
  name: string;
  companyName?: string | null;
  email?: string | null;
  phone?: string | null;
  mobile?: string | null;
  website?: string | null;
  vatNumber?: string | null;
  addressLine1?: string | null;
  addressLine2?: string | null;
  city?: string | null;
  county?: string | null;
  postcode?: string | null;
}

export interface XeroContactPayload {
  Name: string;
  EmailAddress?: string;
  Website?: string;
  TaxNumber?: string;
  Phones?: Array<{ PhoneType: string; PhoneNumber: string }>;
  Addresses?: Array<{
    AddressType: string;
    AddressLine1?: string;
    AddressLine2?: string;
    City?: string;
    Region?: string;
    PostalCode?: string;
  }>;
}

export function buildXeroContactPayload(client: XeroContactInput): XeroContactPayload {
  const phones: NonNullable<XeroContactPayload["Phones"]> = [];
  if (client.mobile?.trim()) phones.push({ PhoneType: "MOBILE", PhoneNumber: client.mobile.trim() });
  if (client.phone?.trim()) phones.push({ PhoneType: "DEFAULT", PhoneNumber: client.phone.trim() });

  const payload: XeroContactPayload = {
    Name: client.name.trim() || "Unnamed contact",
  };
  if (client.email?.trim()) payload.EmailAddress = client.email.trim();
  if (client.website?.trim()) payload.Website = client.website.trim();
  if (client.vatNumber?.trim()) payload.TaxNumber = client.vatNumber.trim();
  if (phones.length > 0) payload.Phones = phones;

  if (client.addressLine1?.trim() || client.city?.trim() || client.postcode?.trim()) {
    payload.Addresses = [
      {
        AddressType: "STREET",
        ...(client.addressLine1?.trim() ? { AddressLine1: client.addressLine1.trim() } : {}),
        ...(client.addressLine2?.trim() ? { AddressLine2: client.addressLine2.trim() } : {}),
        ...(client.city?.trim() ? { City: client.city.trim() } : {}),
        ...(client.county?.trim() ? { Region: client.county.trim() } : {}),
        ...(client.postcode?.trim() ? { PostalCode: client.postcode.trim() } : {}),
      },
    ];
  }
  return payload;
}

export interface XeroInvoiceInput {
  invoiceNumber: string;
  type: "INVOICE" | "CREDIT_NOTE";
  status: string;
  currency: string;
  issuedAt: Date | null;
  dueAt: Date | null;
  createdAt: Date;
  isCisReverseCharge: boolean;
}

export interface XeroInvoiceLineInput {
  description: string;
  quantity: number;
  unitCostPence: number | null;
  labourHours: number | null;
  labourRatePencePerHour: number | null;
  vatRateBp: number;
  isConfirmed: boolean;
}

export type XeroInvoiceContact = { ContactID: string } | { Name: string };

export interface XeroInvoicePayload {
  Type: "ACCREC" | "ACCRECCREDIT";
  Contact: XeroInvoiceContact;
  InvoiceNumber: string;
  Date: string;
  DueDate?: string;
  Status: "DRAFT" | "AUTHORISED" | "VOIDED";
  CurrencyCode: string;
  LineItems: Array<{
    Description: string;
    Quantity: number;
    UnitAmount: string;
    LineAmount: string;
    TaxAmount: string;
    TaxType: string;
    /** Required by Xero for UK orgs — from the account mapping. */
    AccountCode?: string;
  }>;
}

function xeroInvoiceStatus(qmStatus: string): "DRAFT" | "AUTHORISED" | "VOIDED" {
  if (qmStatus === "DRAFT") return "DRAFT";
  if (qmStatus === "VOID") return "VOIDED";
  return "AUTHORISED";
}

export interface XeroInvoiceOptions {
  /** Account code every invoice line posts to (Xero requires one for UK orgs). */
  salesAccountCode?: string;
}

function buildInvoiceLine(
  li: XeroInvoiceLineInput,
  isCisReverseCharge: boolean,
  options?: XeroInvoiceOptions,
) {
  const net = lineSubtotalPence(li);
  // CIS reverse charge zeroes output VAT on the invoice, so push 0bp
  // (ZERORATEDOUTPUT) per line — total then matches grandTotalPence exactly.
  const effectiveBp = isCisReverseCharge ? 0 : li.vatRateBp;
  const tax = mulBp(net, effectiveBp);

  let quantity: number;
  let unitAmount: string;
  if (li.labourHours !== null && li.labourHours > 0 && li.labourRatePencePerHour !== null) {
    quantity = li.labourHours;
    unitAmount = xeroAmount(li.labourRatePencePerHour);
  } else if (li.quantity > 0 && li.unitCostPence !== null) {
    quantity = li.quantity;
    unitAmount = xeroAmount(li.unitCostPence);
  } else {
    quantity = 1;
    unitAmount = xeroAmount(net);
  }

  return {
    Description: li.description.trim() || "Line item",
    Quantity: quantity,
    UnitAmount: unitAmount,
    LineAmount: xeroAmount(net),
    TaxAmount: xeroAmount(tax),
    TaxType: xeroTaxTypeFor(effectiveBp),
    ...(options?.salesAccountCode ? { AccountCode: options.salesAccountCode } : {}),
  };
}

export function buildXeroInvoicePayload(
  invoice: XeroInvoiceInput,
  lineItems: XeroInvoiceLineInput[],
  contact: XeroInvoiceContact,
  options?: XeroInvoiceOptions,
): XeroInvoicePayload {
  const lines = lineItems
    .filter((li) => li.isConfirmed)
    .map((li) => buildInvoiceLine(li, invoice.isCisReverseCharge, options));
  if (lines.length === 0) {
    throw new XeroPushError(`Invoice ${invoice.invoiceNumber} has no confirmed line items to push`);
  }

  const payload: XeroInvoicePayload = {
    Type: invoice.type === "CREDIT_NOTE" ? "ACCRECCREDIT" : "ACCREC",
    Contact: contact,
    InvoiceNumber: invoice.invoiceNumber,
    Date: xeroDate(invoice.issuedAt ?? invoice.createdAt),
    Status: xeroInvoiceStatus(invoice.status),
    CurrencyCode: invoice.currency,
    LineItems: lines,
  };
  if (invoice.dueAt) payload.DueDate = xeroDate(invoice.dueAt);
  return payload;
}

export interface XeroPaymentInput {
  amountPence: number | bigint;
  receivedAt: Date;
  reference: string | null;
}

export interface XeroPaymentPayload {
  Invoice: { InvoiceID: string };
  Date: string;
  Amount: string;
  Reference?: string;
}

export function buildXeroPaymentPayload(
  payment: XeroPaymentInput,
  invoiceRemoteId: string,
): XeroPaymentPayload {
  const amount = typeof payment.amountPence === "bigint" ? payment.amountPence : BigInt(payment.amountPence);
  if (amount <= 0n) {
    throw new XeroPushError("Payment amount must be positive to push to Xero");
  }
  const payload: XeroPaymentPayload = {
    Invoice: { InvoiceID: invoiceRemoteId },
    Date: xeroDate(payment.receivedAt),
    Amount: xeroAmount(payment.amountPence),
  };
  const reference = (payment.reference ?? "").trim();
  if (reference) payload.Reference = reference.slice(0, 255);
  return payload;
}

// ---------------------------------------------------------------------------
// Account mapping — which Xero chart codes the batch push posts to.
// Stored as JSON in BusinessSettings.xeroAccountMappingJson; missing fields
// fall back to DEFAULT_XERO_ACCOUNT_MAPPING (Xero UK standard chart).
// ---------------------------------------------------------------------------

export interface XeroAccountMapping {
  salesAccountCode: string;
  defaultPurchasesAccountCode: string;
  defaultBankAccountCode: string;
  mileageAccountCode: string;
  /** HMRC category code → expense account override (expenses post here). */
  hmrcCategoryOverrides: Record<string, string>;
}

/**
 * Defaults follow Xero's standard UK chart (200 Sales, 429 General Expenses,
 * 449 Motor Vehicle Expenses, 090 Business Bank Account). Orgs with a
 * customised chart must edit them in Settings → Integrations.
 */
export const DEFAULT_XERO_ACCOUNT_MAPPING: XeroAccountMapping = {
  salesAccountCode: "200",
  defaultPurchasesAccountCode: "429",
  defaultBankAccountCode: "090",
  mileageAccountCode: "449",
  hmrcCategoryOverrides: {},
};

export function parseXeroAccountMapping(raw: string | null | undefined): XeroAccountMapping {
  if (!raw) return { ...DEFAULT_XERO_ACCOUNT_MAPPING, hmrcCategoryOverrides: {} };
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) {
      return { ...DEFAULT_XERO_ACCOUNT_MAPPING, hmrcCategoryOverrides: {} };
    }
    const obj = parsed as Record<string, unknown>;
    const str = (key: Exclude<keyof XeroAccountMapping, "hmrcCategoryOverrides">): string => {
      const value = obj[key];
      return typeof value === "string" && value.trim() ? value.trim() : DEFAULT_XERO_ACCOUNT_MAPPING[key];
    };
    const overrides: Record<string, string> = {};
    const rawOverrides = obj.hmrcCategoryOverrides;
    if (typeof rawOverrides === "object" && rawOverrides !== null) {
      for (const [rawCode, value] of Object.entries(rawOverrides as Record<string, unknown>)) {
        const code = rawCode.trim();
        if (code && typeof value === "string" && value.trim()) overrides[code] = value.trim();
      }
    }
    return {
      salesAccountCode: str("salesAccountCode"),
      defaultPurchasesAccountCode: str("defaultPurchasesAccountCode"),
      defaultBankAccountCode: str("defaultBankAccountCode"),
      mileageAccountCode: str("mileageAccountCode"),
      hmrcCategoryOverrides: overrides,
    };
  } catch {
    return { ...DEFAULT_XERO_ACCOUNT_MAPPING, hmrcCategoryOverrides: {} };
  }
}

/** Settings-row mapping for a business (defaults when unset/unparseable). */
export async function getXeroAccountMapping(businessId: string): Promise<XeroAccountMapping> {
  const settings = await db.businessSettings.findUnique({
    where: { businessId },
    select: { xeroAccountMappingJson: true },
  });
  return parseXeroAccountMapping(settings?.xeroAccountMappingJson);
}

/** Account code an expense posts to: HMRC-category override, else the default. */
export function expenseAccountCode(mapping: XeroAccountMapping, hmrcCategoryCode: string): string {
  return mapping.hmrcCategoryOverrides[hmrcCategoryCode] ?? mapping.defaultPurchasesAccountCode;
}

/** Local pre-flight: which required codes are still blank/invalid. */
export function missingAccountCodes(mapping: XeroAccountMapping): string[] {
  const required: Array<[string, string]> = [
    ["sales account code", mapping.salesAccountCode],
    ["purchases account code", mapping.defaultPurchasesAccountCode],
    ["bank account code", mapping.defaultBankAccountCode],
    ["mileage account code", mapping.mileageAccountCode],
  ];
  return required.filter(([, value]) => !value.trim()).map(([label]) => label);
}

// ---------------------------------------------------------------------------
// Expenditure payload builders — supplier bills, spend-money, mileage
// ---------------------------------------------------------------------------

export interface XeroBillLineInput {
  description: string;
  quantity: number;
  unitCostPence: bigint | number;
  totalPence: bigint | number; // net of VAT
  vatRateBp: number;
}

export interface XeroBillInput {
  billNumber: string;
  dateIssued: Date;
  notes: string | null;
}

export interface XeroBillPayload {
  Type: "ACCPAY";
  Contact: XeroInvoiceContact;
  InvoiceNumber: string;
  Date: string;
  Status: "AUTHORISED";
  Reference?: string;
  LineItems: Array<{
    Description: string;
    Quantity: number;
    UnitAmount: string;
    LineAmount: string;
    TaxAmount: string;
    TaxType: string;
    AccountCode: string;
  }>;
}

export function buildXeroBillPayload(
  bill: XeroBillInput,
  lineItems: XeroBillLineInput[],
  contact: XeroInvoiceContact,
  purchasesAccountCode: string,
): XeroBillPayload {
  if (lineItems.length === 0) {
    throw new XeroPushError(`Supplier bill ${bill.billNumber} has no line items to push`);
  }
  const lines = lineItems.map((li) => {
    const net = typeof li.totalPence === "bigint" ? Number(li.totalPence) : li.totalPence;
    const tax = mulBp(net, li.vatRateBp);
    return {
      Description: li.description.trim() || "Line item",
      Quantity: li.quantity > 0 ? li.quantity : 1,
      UnitAmount: xeroAmount(li.unitCostPence),
      LineAmount: xeroAmount(net),
      TaxAmount: xeroAmount(tax),
      TaxType: xeroTaxTypeFor(li.vatRateBp, "purchase"),
      AccountCode: purchasesAccountCode,
    };
  });

  const payload: XeroBillPayload = {
    Type: "ACCPAY",
    Contact: contact,
    InvoiceNumber: bill.billNumber,
    Date: xeroDate(bill.dateIssued),
    Status: "AUTHORISED",
    LineItems: lines,
  };
  const reference = (bill.notes ?? "").trim();
  if (reference) payload.Reference = reference.slice(0, 255);
  return payload;
}

export interface XeroBankTxnLineInput {
  description: string;
  amountPence: bigint | number; // gross (inclusive of any VAT)
  vatRateBp: number | null;
}

export interface XeroBankTxnInput {
  date: Date;
  contactName: string;
  reference: string | null;
}

export interface XeroSpendTxnPayload {
  Type: "SPEND";
  Contact: { Name: string };
  Date: string;
  Status: "AUTHORISED";
  Reference?: string;
  LineAmountTypes: "Inclusive";
  FromAccountCode: string;
  LineItems: Array<{
    Description: string;
    Quantity: 1;
    UnitAmount: string;
    LineAmount: string;
    TaxType: string;
    AccountCode: string;
  }>;
}

/**
 * Spend-money bank transaction (Xero computes the tax split from TaxType —
 * we only guarantee the gross amount, which is what QTT stores).
 */
export function buildXeroSpendTxnPayload(
  txn: XeroBankTxnInput,
  line: XeroBankTxnLineInput,
  accountCode: string,
  bankAccountCode: string,
): XeroSpendTxnPayload {
  const gross = typeof line.amountPence === "bigint" ? line.amountPence : BigInt(line.amountPence);
  if (gross <= 0n) {
    throw new XeroPushError("Amount must be positive to push a spend transaction to Xero");
  }
  const payload: XeroSpendTxnPayload = {
    Type: "SPEND",
    Contact: { Name: txn.contactName },
    Date: xeroDate(txn.date),
    Status: "AUTHORISED",
    LineAmountTypes: "Inclusive",
    FromAccountCode: bankAccountCode,
    LineItems: [
      {
        Description: line.description.trim() || "Expense",
        Quantity: 1,
        UnitAmount: xeroAmount(gross),
        LineAmount: xeroAmount(gross),
        TaxType: line.vatRateBp === null ? XERO_TAX_TYPE_NONE : xeroTaxTypeFor(line.vatRateBp, "purchase"),
        AccountCode: accountCode,
      },
    ],
  };
  const reference = (txn.reference ?? "").trim();
  if (reference) payload.Reference = reference.slice(0, 255);
  return payload;
}

export interface XeroBillPaymentInput {
  amountPence: bigint | number;
  paidAt: Date;
}

export interface XeroBillPaymentPayload {
  Invoice: { InvoiceID: string };
  Account: { Code: string };
  Date: string;
  Amount: string;
}

export function buildXeroBillPaymentPayload(
  payment: XeroBillPaymentInput,
  billRemoteId: string,
  bankAccountCode: string,
): XeroBillPaymentPayload {
  const amount = typeof payment.amountPence === "bigint" ? payment.amountPence : BigInt(payment.amountPence);
  if (amount <= 0n) {
    throw new XeroPushError("Bill payment amount must be positive to push to Xero");
  }
  return {
    Invoice: { InvoiceID: billRemoteId },
    Account: { Code: bankAccountCode },
    Date: xeroDate(payment.paidAt),
    Amount: xeroAmount(payment.amountPence),
  };
}

// ---------------------------------------------------------------------------
// Push context & sync-link DAO (tenant-scoped: businessId on every query)
// ---------------------------------------------------------------------------

interface XeroPushContext {
  tenantId: string;
}

async function getPushContext(businessId: string): Promise<XeroPushContext | null> {
  const [settings, connection] = await Promise.all([
    db.businessSettings.findUnique({
      where: { businessId },
      select: { xeroPushEnabled: true },
    }),
    db.oAuthConnection.findUnique({
      where: { businessId_provider: { businessId, provider: "xero" } },
      select: { providerUserId: true },
    }),
  ]);
  if (!settings?.xeroPushEnabled) return null;
  if (!connection?.providerUserId) return null;
  return { tenantId: connection.providerUserId };
}

/** Feature flag check: push enabled AND a usable Xero connection exists. */
export async function isXeroPushEnabled(businessId: string): Promise<boolean> {
  return (await getPushContext(businessId)) !== null;
}

type SyncLinkRow = {
  status: XeroSyncStatus;
  remoteId: string | null;
  lastError: string | null;
  lastPushedAt: Date | null;
  updatedAt: Date;
};

function stateFromLink(link: SyncLinkRow): XeroSyncState {
  return {
    status: link.status,
    remoteId: link.remoteId,
    lastError: link.lastError,
    lastPushedAt: link.lastPushedAt?.toISOString() ?? null,
    updatedAt: link.updatedAt.toISOString(),
  };
}

async function findLink(businessId: string, entity: XeroSyncEntity, localId: string) {
  return db.xeroSyncLink.findFirst({ where: { businessId, entity, localId } });
}

interface LinkWrite {
  status: XeroSyncStatus;
  remoteId?: string | null;
  lastError?: string | null;
  lastPushedAt?: Date | null;
}

async function upsertLink(businessId: string, entity: XeroSyncEntity, localId: string, data: LinkWrite) {
  return db.xeroSyncLink.upsert({
    where: { businessId_entity_localId: { businessId, entity, localId } },
    create: {
      businessId,
      entity,
      localId,
      status: data.status,
      remoteId: data.remoteId ?? null,
      lastError: data.lastError ?? null,
      lastPushedAt: data.lastPushedAt ?? null,
    },
    update: {
      status: data.status,
      ...(data.remoteId !== undefined ? { remoteId: data.remoteId } : {}),
      ...(data.lastError !== undefined ? { lastError: data.lastError } : {}),
      ...(data.lastPushedAt !== undefined ? { lastPushedAt: data.lastPushedAt } : {}),
    },
  });
}

/**
 * Current sync state for one record. NOT_CONFIGURED when push is disabled /
 * disconnected or the record has never been pushed.
 */
export async function getXeroSyncState(
  businessId: string,
  entity: XeroSyncEntity,
  localId: string,
): Promise<XeroSyncState> {
  const ctx = await getPushContext(businessId);
  if (!ctx) return notConfigured();
  const link = await findLink(businessId, entity, localId);
  return link ? stateFromLink(link) : notConfigured();
}

export interface XeroPushHealth {
  /** BusinessSettings.xeroPushEnabled — the Phase C.1 feature flag. */
  enabled: boolean;
  /** An OAuth connection with a Xero tenant exists. */
  connected: boolean;
  /** enabled && connected — what the push pipeline checks before every call. */
  pushReady: boolean;
  /** False when the stored grant predates the write scopes — reconnect needed. */
  hasWriteScopes: boolean;
  providerUserId: string;
  expiresAt: string | null;
  connectedAt: string | null;
}

/** Connection health for the settings UI — safe to call with push disabled. */
export async function getXeroPushHealth(businessId: string): Promise<XeroPushHealth> {
  const [settings, connection] = await Promise.all([
    db.businessSettings.findUnique({ where: { businessId }, select: { xeroPushEnabled: true } }),
    db.oAuthConnection.findUnique({
      where: { businessId_provider: { businessId, provider: "xero" } },
      select: { providerUserId: true, expiresAt: true, createdAt: true, scope: true },
    }),
  ]);
  const enabled = Boolean(settings?.xeroPushEnabled);
  const connected = Boolean(connection?.providerUserId);
  const scope = connection?.scope ?? "";
  return {
    enabled,
    connected,
    pushReady: enabled && connected,
    hasWriteScopes:
      scope.includes("accounting.contacts.write") &&
      scope.includes("accounting.transactions.write"),
    providerUserId: connection?.providerUserId ?? "",
    expiresAt: connection?.expiresAt.toISOString() ?? null,
    connectedAt: connection?.createdAt.toISOString() ?? null,
  };
}

// ---------------------------------------------------------------------------
// HTTP client — bearer token (shared refresh path), tenant header, 429 retry
// ---------------------------------------------------------------------------

interface XeroHttpResult {
  status: number;
  ok: boolean;
  body: string;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, Math.max(ms, 0)));
}

class XeroPushClient {
  private rateLimitRemaining = 60;
  private rateLimitReset = 0;

  constructor(
    private readonly businessId: string,
    private readonly tenantId: string,
  ) {}

  async request(
    method: "GET" | "POST" | "PUT",
    path: string,
    options: { body?: unknown; params?: Record<string, string>; allowRetry?: boolean } = {},
  ): Promise<XeroHttpResult> {
    const token = await getValidAccessToken(this.businessId, "xero");

    if (this.rateLimitRemaining <= 1 && Date.now() < this.rateLimitReset) {
      await sleep(this.rateLimitReset - Date.now());
    }

    const url = new URL(`${XERO_API_BASE}${path}`);
    for (const [key, value] of Object.entries(options.params ?? {})) {
      url.searchParams.set(key, value);
    }

    const response = await fetch(url.toString(), {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
        "Content-Type": "application/json",
        "xero-tenant-id": this.tenantId,
      },
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    const remaining = response.headers.get("x-rate-limit-remaining");
    const reset = response.headers.get("x-rate-limit-reset");
    if (remaining) this.rateLimitRemaining = parseInt(remaining, 10);
    if (reset) this.rateLimitReset = parseInt(reset, 10) * 1000;

    if (response.status === 429 && options.allowRetry !== false) {
      const retryAfter = parseInt(response.headers.get("Retry-After") ?? "60", 10);
      await sleep(retryAfter * 1000);
      return this.request(method, path, { ...options, allowRetry: false });
    }

    const body = await response.text();
    return { status: response.status, ok: response.ok, body };
  }
}

// ---------------------------------------------------------------------------
// Response helpers
// ---------------------------------------------------------------------------

function parseJson(body: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(body);
    return typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

const REMOTE_ID_FIELD = {
  Contacts: "ContactID",
  Invoices: "InvoiceID",
  Payments: "PaymentID",
  BankTransactions: "BankTransactionID",
} as const;
type XeroCollection = keyof typeof REMOTE_ID_FIELD;

function extractRemoteId(body: string, collection: XeroCollection): string | null {
  const json = parseJson(body);
  const items = json?.[collection];
  if (Array.isArray(items) && items.length > 0) {
    const first = items[0] as Record<string, unknown>;
    const id = first[REMOTE_ID_FIELD[collection]];
    if (typeof id === "string" && id) return id;
  }
  return null;
}

function isDuplicateResponse(res: XeroHttpResult): boolean {
  if (res.status === 409) return true;
  if (res.status !== 400) return false;
  return /duplicate|already exists|already been taken/i.test(res.body);
}

function pushError(res: XeroHttpResult): XeroPushError {
  const detail = res.body.slice(0, 500);
  const hint =
    res.status === 401 || res.status === 403
      ? " — reconnect Xero (Settings → Integrations) to refresh access and write scopes"
      : "";
  return new XeroPushError(`Xero API error ${res.status}: ${detail}${hint}`, res.status);
}

function truncateError(e: unknown): string {
  const message = e instanceof Error ? e.message : String(e);
  return message.length > MAX_ERROR_LENGTH ? `${message.slice(0, MAX_ERROR_LENGTH)}…` : message;
}

function escapeWhereValue(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

/** After a duplicate response, adopt the row Xero already holds. */
async function adoptInvoiceByNumber(client: XeroPushClient, invoiceNumber: string): Promise<string | null> {
  const res = await client.request("GET", "/api.xro/2.0/Invoices", {
    params: { where: `InvoiceNumber=="${escapeWhereValue(invoiceNumber)}"` },
  });
  if (!res.ok) return null;
  return extractRemoteId(res.body, "Invoices");
}

async function adoptContactByName(client: XeroPushClient, name: string): Promise<string | null> {
  const res = await client.request("GET", "/api.xro/2.0/Contacts", {
    params: { where: `Name=="${escapeWhereValue(name)}"` },
  });
  if (!res.ok) return null;
  return extractRemoteId(res.body, "Contacts");
}

/** After a duplicate response, adopt the bank transaction carrying our Reference. */
async function adoptBankTxnByReference(client: XeroPushClient, reference: string): Promise<string | null> {
  const res = await client.request("GET", "/api.xro/2.0/BankTransactions", {
    params: { where: `Reference=="${escapeWhereValue(reference)}"` },
  });
  if (!res.ok) return null;
  return extractRemoteId(res.body, "BankTransactions");
}

// ---------------------------------------------------------------------------
// Push runner — PENDING before the call, SYNCED/ERROR after, never throws
// ---------------------------------------------------------------------------

async function runPush(
  ctx: XeroPushContext,
  businessId: string,
  entity: XeroSyncEntity,
  localId: string,
  exec: (remoteId: string | null, client: XeroPushClient) => Promise<string>,
): Promise<XeroPushOutcome> {
  const existing = await findLink(businessId, entity, localId);
  await upsertLink(businessId, entity, localId, {
    status: "PENDING",
    remoteId: existing?.remoteId ?? null,
  });

  const client = new XeroPushClient(businessId, ctx.tenantId);
  try {
    const remoteId = await exec(existing?.remoteId ?? null, client);
    const link = await upsertLink(businessId, entity, localId, {
      status: "SYNCED",
      remoteId,
      lastError: null,
      lastPushedAt: new Date(),
    });
    return { pushed: true, state: stateFromLink(link) };
  } catch (e) {
    const message = truncateError(e);
    const link = await upsertLink(businessId, entity, localId, { status: "ERROR", lastError: message });
    log("warn", "xero.push_failed", {
      businessId,
      entity,
      localId,
      httpStatus: e instanceof XeroPushError ? (e.status ?? null) : null,
      error: message,
    });
    return { pushed: true, state: stateFromLink(link) };
  }
}

// ---------------------------------------------------------------------------
// pushClient
// ---------------------------------------------------------------------------

export async function pushClient(businessId: string, clientId: string): Promise<XeroPushOutcome> {
  const ctx = await getPushContext(businessId);
  if (!ctx) return { pushed: false, state: notConfigured() };

  const client = await db.client.findFirst({ where: { id: clientId, businessId, deletedAt: null } });
  if (!client) throw new ApiError("Client not found", 404);

  const payload = buildXeroContactPayload(client);

  return runPush(ctx, businessId, "client", clientId, async (remoteId, api) => {
    if (remoteId) {
      const put = await api.request("PUT", `/api.xro/2.0/Contacts/${remoteId}`, { body: payload });
      if (put.ok) return extractRemoteId(put.body, "Contacts") ?? remoteId;
      if (put.status !== 404) {
        if (isDuplicateResponse(put)) {
          const adopted = await adoptContactByName(api, payload.Name);
          if (adopted) return adopted;
        }
        throw pushError(put);
      }
      // 404 — deleted in Xero since the last push; recreate below.
    }

    const post = await api.request("POST", "/api.xro/2.0/Contacts", { body: payload });
    if (post.ok) {
      const id = extractRemoteId(post.body, "Contacts");
      if (id) return id;
      throw new XeroPushError("Xero accepted the contact but returned no ContactID", post.status);
    }
    if (isDuplicateResponse(post)) {
      const adopted = await adoptContactByName(api, payload.Name);
      if (adopted) return adopted;
    }
    throw pushError(post);
  });
}

// ---------------------------------------------------------------------------
// pushInvoice
// ---------------------------------------------------------------------------

interface InvoiceRow {
  id: string;
  clientId: string | null;
  invoiceNumber: string;
  type: "INVOICE" | "CREDIT_NOTE";
  status: string;
  currency: string;
  issuedAt: Date | null;
  dueAt: Date | null;
  createdAt: Date;
  isCisReverseCharge: boolean;
  billToName: string | null;
  billToCompanyName: string | null;
}

async function resolveInvoiceContact(
  businessId: string,
  invoice: InvoiceRow,
): Promise<XeroInvoiceContact> {
  if (invoice.clientId) {
    const existingLink = await findLink(businessId, "client", invoice.clientId);
    if (existingLink?.status === "SYNCED" && existingLink.remoteId) {
      return { ContactID: existingLink.remoteId };
    }
    try {
      const outcome = await pushClient(businessId, invoice.clientId);
      if (outcome.state.status === "SYNCED" && outcome.state.remoteId) {
        return { ContactID: outcome.state.remoteId };
      }
      if (outcome.state.status === "NOT_CONFIGURED") {
        // Push toggled off mid-flight — fall through to the bill-to snapshot.
      } else {
        throw new XeroPushError(
          `Linked client could not be pushed to Xero: ${outcome.state.lastError ?? "unknown error"}`,
        );
      }
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 404)) throw e;
      // Client hard-deleted — fall through to the bill-to snapshot.
    }
  }

  const name = invoice.billToCompanyName?.trim() || invoice.billToName?.trim();
  if (!name) {
    throw new XeroPushError(
      "Invoice has no bill-to name and no linked client — cannot create the Xero contact",
    );
  }
  return { Name: name };
}

async function pushPaymentsForInvoice(businessId: string, invoiceId: string): Promise<void> {
  const payments = await db.invoicePayment.findMany({
    where: { businessId, invoiceId },
    select: { id: true },
  });
  for (const payment of payments) {
    try {
      await pushPayment(businessId, payment.id);
    } catch (e) {
      log("warn", "xero.payment_push_failed", {
        businessId,
        invoiceId,
        paymentId: payment.id,
        error: truncateError(e),
      });
    }
  }
}

export async function pushInvoice(businessId: string, invoiceId: string): Promise<XeroPushOutcome> {
  const ctx = await getPushContext(businessId);
  if (!ctx) return { pushed: false, state: notConfigured() };
  const mapping = await getXeroAccountMapping(businessId);

  const invoice = await db.invoice.findFirst({
    where: { id: invoiceId, businessId },
    include: { lineItems: { orderBy: { sortOrder: "asc" } } },
  });
  if (!invoice) throw new ApiError("Invoice not found", 404);

  const invoiceInput: XeroInvoiceInput = {
    invoiceNumber: invoice.invoiceNumber,
    type: invoice.type,
    status: invoice.status,
    currency: invoice.currency,
    issuedAt: invoice.issuedAt,
    dueAt: invoice.dueAt,
    createdAt: invoice.createdAt,
    isCisReverseCharge: invoice.isCisReverseCharge,
  };
  const lineItems: XeroInvoiceLineInput[] = invoice.lineItems.map((li) => ({
    description: li.description,
    quantity: li.quantity,
    unitCostPence: li.unitCostPence === null ? null : Number(li.unitCostPence),
    labourHours: li.labourHours,
    labourRatePencePerHour:
      li.labourRatePencePerHour === null ? null : Number(li.labourRatePencePerHour),
    vatRateBp: li.vatRateBp,
    isConfirmed: li.isConfirmed,
  }));

  const outcome = await runPush(
    ctx,
    businessId,
    "invoice",
    invoiceId,
    async (remoteId, api) => {
      const contact = await resolveInvoiceContact(businessId, {
        id: invoice.id,
        clientId: invoice.clientId,
        invoiceNumber: invoice.invoiceNumber,
        type: invoice.type,
        status: invoice.status,
        currency: invoice.currency,
        issuedAt: invoice.issuedAt,
        dueAt: invoice.dueAt,
        createdAt: invoice.createdAt,
        isCisReverseCharge: invoice.isCisReverseCharge,
        billToName: invoice.billToName,
        billToCompanyName: invoice.billToCompanyName,
      });
      const payload = buildXeroInvoicePayload(invoiceInput, lineItems, contact, {
        salesAccountCode: mapping.salesAccountCode,
      });

      if (remoteId) {
        const put = await api.request("PUT", `/api.xro/2.0/Invoices/${remoteId}`, { body: payload });
        if (put.ok) return extractRemoteId(put.body, "Invoices") ?? remoteId;
        if (put.status !== 404) {
          if (isDuplicateResponse(put)) {
            const adopted = await adoptInvoiceByNumber(api, payload.InvoiceNumber);
            if (adopted) return adopted;
          }
          throw pushError(put);
        }
        // 404 — deleted in Xero since the last push; recreate below.
      }

      const post = await api.request("POST", "/api.xro/2.0/Invoices", { body: payload });
      if (post.ok) {
        const id = extractRemoteId(post.body, "Invoices");
        if (id) return id;
        throw new XeroPushError("Xero accepted the invoice but returned no InvoiceID", post.status);
      }
      if (isDuplicateResponse(post)) {
        const adopted = await adoptInvoiceByNumber(api, payload.InvoiceNumber);
        if (adopted) return adopted;
      }
      throw pushError(post);
    },
  );

  // Keep Xero's paid amount honest: push any payments recorded while offline.
  if (outcome.state.status === "SYNCED") {
    await pushPaymentsForInvoice(businessId, invoiceId);
  }

  return outcome;
}

// ---------------------------------------------------------------------------
// pushPayment
// ---------------------------------------------------------------------------

async function ensureInvoiceSynced(
  businessId: string,
  invoiceId: string,
): Promise<XeroSyncState> {
  const link = await findLink(businessId, "invoice", invoiceId);
  if (link?.status === "SYNCED" && link.remoteId) return stateFromLink(link);

  // pushInvoice cascades payments on success — the payment being pushed here
  // may sync inside that cascade, which is why callers re-check afterwards.
  const outcome = await pushInvoice(businessId, invoiceId);
  if (outcome.state.status !== "SYNCED" || !outcome.state.remoteId) {
    throw new XeroPushError(
      `Invoice could not be pushed to Xero first: ${outcome.state.lastError ?? "unknown error"}`,
    );
  }
  return outcome.state;
}

export async function pushPayment(businessId: string, paymentId: string): Promise<XeroPushOutcome> {
  const ctx = await getPushContext(businessId);
  if (!ctx) return { pushed: false, state: notConfigured() };

  const payment = await db.invoicePayment.findFirst({
    where: { id: paymentId, businessId },
    include: { invoice: { select: { id: true, type: true } } },
  });
  if (!payment) throw new ApiError("Payment not found", 404);

  if (payment.invoice.type === "CREDIT_NOTE") {
    // Credit-note movements are allocations, not payments — Xero handles them
    // on the credit note itself. Skip rather than send a payload Xero rejects.
    log("info", "xero.payment_push_skipped", { businessId, paymentId, reason: "credit_note" });
    const link = await findLink(businessId, "payment", paymentId);
    return { pushed: false, state: link ? stateFromLink(link) : notConfigured() };
  }

  const existing = await findLink(businessId, "payment", paymentId);
  if (existing?.status === "SYNCED" && existing.remoteId) {
    return { pushed: false, state: stateFromLink(existing) }; // idempotent no-op
  }

  const invoiceState = await ensureInvoiceSynced(businessId, payment.invoice.id);

  // The invoice cascade inside ensureInvoiceSynced may have pushed this very
  // payment — re-check before writing a second remote row.
  const afterEnsure = await findLink(businessId, "payment", paymentId);
  if (afterEnsure?.status === "SYNCED" && afterEnsure.remoteId) {
    return { pushed: false, state: stateFromLink(afterEnsure) };
  }

  const payload = buildXeroPaymentPayload(
    {
      amountPence: payment.amountPence,
      receivedAt: payment.receivedAt,
      reference: payment.paymentRef ?? payment.reference,
    },
    invoiceState.remoteId!,
  );

  return runPush(ctx, businessId, "payment", paymentId, async (remoteId, api) => {
    if (remoteId) {
      const put = await api.request("PUT", `/api.xro/2.0/Payments/${remoteId}`, { body: payload });
      if (put.ok) return extractRemoteId(put.body, "Payments") ?? remoteId;
      if (put.status !== 404) throw pushError(put);
      // 404 — deleted in Xero since the last push; recreate below.
    }

    const post = await api.request("POST", "/api.xro/2.0/Payments", { body: payload });
    if (post.ok) {
      const id = extractRemoteId(post.body, "Payments");
      if (id) return id;
      throw new XeroPushError("Xero accepted the payment but returned no PaymentID", post.status);
    }
    throw pushError(post);
  });
}

// ---------------------------------------------------------------------------
// pushSupplier — supplier contact (used by supplier bill pushes)
// ---------------------------------------------------------------------------

export async function pushSupplier(businessId: string, supplierId: string): Promise<XeroPushOutcome> {
  const ctx = await getPushContext(businessId);
  if (!ctx) return { pushed: false, state: notConfigured() };

  const supplier = await db.supplier.findFirst({ where: { id: supplierId, businessId } });
  if (!supplier) throw new ApiError("Supplier not found", 404);

  const payload = buildXeroContactPayload(supplier);

  return runPush(ctx, businessId, "supplier", supplierId, async (remoteId, api) => {
    if (remoteId) {
      const put = await api.request("PUT", `/api.xro/2.0/Contacts/${remoteId}`, { body: payload });
      if (put.ok) return extractRemoteId(put.body, "Contacts") ?? remoteId;
      if (put.status !== 404) {
        if (isDuplicateResponse(put)) {
          const adopted = await adoptContactByName(api, payload.Name);
          if (adopted) return adopted;
        }
        throw pushError(put);
      }
      // 404 — deleted in Xero since the last push; recreate below.
    }

    const post = await api.request("POST", "/api.xro/2.0/Contacts", { body: payload });
    if (post.ok) {
      const id = extractRemoteId(post.body, "Contacts");
      if (id) return id;
      throw new XeroPushError("Xero accepted the supplier but returned no ContactID", post.status);
    }
    if (isDuplicateResponse(post)) {
      const adopted = await adoptContactByName(api, payload.Name);
      if (adopted) return adopted;
    }
    throw pushError(post);
  });
}

// ---------------------------------------------------------------------------
// pushSupplierBill — ACCPAY bill + payment leg (when the bill is paid)
// ---------------------------------------------------------------------------

async function resolveSupplierContact(
  businessId: string,
  supplierId: string | null,
): Promise<XeroInvoiceContact> {
  if (supplierId) {
    const link = await findLink(businessId, "supplier", supplierId);
    if (link?.status === "SYNCED" && link.remoteId) return { ContactID: link.remoteId };
    const outcome = await pushSupplier(businessId, supplierId);
    if (outcome.state.status === "SYNCED" && outcome.state.remoteId) {
      return { ContactID: outcome.state.remoteId };
    }
    if (outcome.state.status !== "NOT_CONFIGURED") {
      throw new XeroPushError(
        `Linked supplier could not be pushed to Xero: ${outcome.state.lastError ?? "unknown error"}`,
      );
    }
  }
  throw new XeroPushError(
    "Supplier bill has no supplier — assign one to the bill before pushing to Xero",
  );
}

async function pushBillPaymentLeg(
  ctx: XeroPushContext,
  businessId: string,
  billId: string,
  billRemoteId: string,
  mapping: XeroAccountMapping,
): Promise<void> {
  const bill = await db.supplierBill.findFirst({
    where: { id: billId, businessId },
    select: { totalPence: true, datePaid: true },
  });
  if (!bill?.datePaid) return;

  const existing = await findLink(businessId, "bill_payment", billId);
  if (existing?.status === "SYNCED" && existing.remoteId) return; // idempotent

  const payload = buildXeroBillPaymentPayload(
    { amountPence: bill.totalPence, paidAt: bill.datePaid },
    billRemoteId,
    mapping.defaultBankAccountCode,
  );

  await runPush(ctx, businessId, "bill_payment", billId, async (remoteId, api) => {
    if (remoteId) {
      const put = await api.request("PUT", `/api.xro/2.0/Payments/${remoteId}`, { body: payload });
      if (put.ok) return extractRemoteId(put.body, "Payments") ?? remoteId;
      if (put.status !== 404) throw pushError(put);
    }
    const post = await api.request("POST", "/api.xro/2.0/Payments", { body: payload });
    if (post.ok) {
      const id = extractRemoteId(post.body, "Payments");
      if (id) return id;
      throw new XeroPushError("Xero accepted the bill payment but returned no PaymentID", post.status);
    }
    throw pushError(post);
  });
}

export async function pushSupplierBill(businessId: string, billId: string): Promise<XeroPushOutcome> {
  const ctx = await getPushContext(businessId);
  if (!ctx) return { pushed: false, state: notConfigured() };
  const mapping = await getXeroAccountMapping(businessId);

  const bill = await db.supplierBill.findFirst({
    where: { id: billId, businessId },
    include: {
      lineItems: { orderBy: { createdAt: "asc" } },
      supplier: { select: { id: true } },
    },
  });
  if (!bill) throw new ApiError("Supplier bill not found", 404);

  const billInput: XeroBillInput = {
    billNumber: bill.billNumber,
    dateIssued: bill.dateIssued,
    notes: bill.notes,
  };
  const lineItems: XeroBillLineInput[] = bill.lineItems.map((li) => ({
    description: li.description,
    quantity: li.quantity,
    unitCostPence: li.unitCostPence,
    totalPence: li.totalPence,
    vatRateBp: li.vatRateBp,
  }));

  const outcome = await runPush(ctx, businessId, "bill", billId, async (remoteId, api) => {
    const contact = await resolveSupplierContact(businessId, bill.supplierId);
    const payload = buildXeroBillPayload(billInput, lineItems, contact, mapping.defaultPurchasesAccountCode);

    if (remoteId) {
      const put = await api.request("PUT", `/api.xro/2.0/Invoices/${remoteId}`, { body: payload });
      if (put.ok) return extractRemoteId(put.body, "Invoices") ?? remoteId;
      if (put.status !== 404) {
        if (isDuplicateResponse(put)) {
          const adopted = await adoptInvoiceByNumber(api, payload.InvoiceNumber);
          if (adopted) return adopted;
        }
        throw pushError(put);
      }
      // 404 — deleted in Xero since the last push; recreate below.
    }

    const post = await api.request("POST", "/api.xro/2.0/Invoices", { body: payload });
    if (post.ok) {
      const id = extractRemoteId(post.body, "Invoices");
      if (id) return id;
      throw new XeroPushError("Xero accepted the bill but returned no InvoiceID", post.status);
    }
    if (isDuplicateResponse(post)) {
      const adopted = await adoptInvoiceByNumber(api, payload.InvoiceNumber);
      if (adopted) return adopted;
    }
    throw pushError(post);
  });

  // Keep Xero's paid state honest: push the payment once the bill is linked.
  if (outcome.state.status === "SYNCED" && outcome.state.remoteId) {
    try {
      await pushBillPaymentLeg(ctx, businessId, billId, outcome.state.remoteId, mapping);
    } catch (e) {
      log("warn", "xero.bill_payment_push_failed", {
        businessId,
        billId,
        error: truncateError(e),
      });
    }
  }

  return outcome;
}

// ---------------------------------------------------------------------------
// pushExpense — spend-money bank transaction (one line, gross amount)
// ---------------------------------------------------------------------------

export async function pushExpense(businessId: string, expenseId: string): Promise<XeroPushOutcome> {
  const ctx = await getPushContext(businessId);
  if (!ctx) return { pushed: false, state: notConfigured() };
  const mapping = await getXeroAccountMapping(businessId);

  const expense = await db.businessExpense.findFirst({
    where: { id: expenseId, businessId },
    include: { hmrcCategory: { select: { code: true } } },
  });
  if (!expense) throw new ApiError("Expense not found", 404);

  const contactName = expense.description.trim().slice(0, 100) || "Expense";
  const payload = buildXeroSpendTxnPayload(
    { date: expense.date, contactName, reference: expense.id },
    {
      description: expense.description,
      amountPence: expense.amountPence,
      vatRateBp: expense.vatRateBp,
    },
    expenseAccountCode(mapping, expense.hmrcCategory.code),
    mapping.defaultBankAccountCode,
  );

  return runPush(ctx, businessId, "expense", expenseId, async (remoteId, api) => {
    if (remoteId) {
      const put = await api.request("PUT", `/api.xro/2.0/BankTransactions/${remoteId}`, { body: payload });
      if (put.ok) return extractRemoteId(put.body, "BankTransactions") ?? remoteId;
      if (put.status !== 404) {
        if (isDuplicateResponse(put)) {
          const adopted = await adoptBankTxnByReference(api, payload.Reference!);
          if (adopted) return adopted;
        }
        throw pushError(put);
      }
      // 404 — deleted in Xero since the last push; recreate below.
    }

    const post = await api.request("POST", "/api.xro/2.0/BankTransactions", { body: payload });
    if (post.ok) {
      const id = extractRemoteId(post.body, "BankTransactions");
      if (id) return id;
      throw new XeroPushError("Xero accepted the expense but returned no BankTransactionID", post.status);
    }
    if (isDuplicateResponse(post)) {
      const adopted = await adoptBankTxnByReference(api, payload.Reference!);
      if (adopted) return adopted;
    }
    throw pushError(post);
  });
}

// ---------------------------------------------------------------------------
// pushMileage — spend-money bank transaction against the mileage account
// ---------------------------------------------------------------------------

export async function pushMileage(businessId: string, logId: string): Promise<XeroPushOutcome> {
  const ctx = await getPushContext(businessId);
  if (!ctx) return { pushed: false, state: notConfigured() };
  const mapping = await getXeroAccountMapping(businessId);

  const log = await db.mileageLog.findFirst({ where: { id: logId, businessId } });
  if (!log) throw new ApiError("Mileage log not found", 404);

  const purpose = log.purpose.trim() || "Business travel";
  const payload = buildXeroSpendTxnPayload(
    { date: log.date, contactName: "Mileage", reference: log.id },
    {
      description: `Mileage ${log.distanceMiles} mi @ ${log.ratePerMilePence}p — ${purpose}`.slice(0, 255),
      amountPence: log.amountPence,
      vatRateBp: null,
    },
    mapping.mileageAccountCode,
    mapping.defaultBankAccountCode,
  );

  return runPush(ctx, businessId, "mileage", logId, async (remoteId, api) => {
    if (remoteId) {
      const put = await api.request("PUT", `/api.xro/2.0/BankTransactions/${remoteId}`, { body: payload });
      if (put.ok) return extractRemoteId(put.body, "BankTransactions") ?? remoteId;
      if (put.status !== 404) {
        if (isDuplicateResponse(put)) {
          const adopted = await adoptBankTxnByReference(api, payload.Reference!);
          if (adopted) return adopted;
        }
        throw pushError(put);
      }
      // 404 — deleted in Xero since the last push; recreate below.
    }

    const post = await api.request("POST", "/api.xro/2.0/BankTransactions", { body: payload });
    if (post.ok) {
      const id = extractRemoteId(post.body, "BankTransactions");
      if (id) return id;
      throw new XeroPushError("Xero accepted the mileage claim but returned no BankTransactionID", post.status);
    }
    if (isDuplicateResponse(post)) {
      const adopted = await adoptBankTxnByReference(api, payload.Reference!);
      if (adopted) return adopted;
    }
    throw pushError(post);
  });
}
