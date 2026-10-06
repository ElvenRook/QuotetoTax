/**
 * CSV parser for UK bank statement imports.
 *
 * Handles common UK bank CSV formats (HSBC, Barclays, Lloyds, NatWest, Monzo,
 * Starling, Revolut, etc.) with flexible header detection.
 *
 * Supports:
 * - Single-amount column (positive/negative)
 * - Dual-column (Debit/Credit) format
 * - Date formats: DD/MM/YYYY, YYYY-MM-DD, DD Mon YYYY
 * - Amount formats: £1,250.50, (1,250.50) for negatives, -1250.50
 */
import Papa from "papaparse";

export const MAX_BANK_IMPORT_ROWS = 10_000;
export const MAX_BANK_CSV_CHARS = 2 * 1024 * 1024; // 2 MB

export interface BankCsvRow {
  date: string;
  description: string;
  amountPence: number; // positive = credit, negative = debit
  reference: string;
  balancePence: number | null; // running balance after the row, when the statement has one
  _rowIndex: number;
}

export interface BankParseError {
  row: number;
  column: string;
  message: string;
}

export interface BankCsvParseResult {
  headers: string[];
  rows: BankCsvRow[];
  errors: BankParseError[];
  hasDebitCreditColumns: boolean;
}

// ---------------------------------------------------------------------------
// Header detection — maps common UK bank column names to our fields
// ---------------------------------------------------------------------------

const DATE_SYNONYMS = new Set([
  "date", "dt", "when", "transactiondate", "transactiondate", "valuedate",
  "processingdate", "bookingdate", "statementdate", "transdate", "transdate",
  "dateposted", "dateentered", "dateeffectived", "effectivedate",
]);

const DESC_SYNONYMS = new Set([
  "description", "desc", "details", "narrative", "narrativetext",
  "transactiondescription", "type", "payee", "merchant", "name",
  "transactiontype", "categorydescription", "spendcategory",
  "counterpartname", "counterparty", "originatingdescription",
]);

const AMOUNT_SYNONYMS = new Set([
  "amount", "amt", "value", "total", "sum", "transactionamount",
  "netamount", "debitcreditamount",
]);

const DEBIT_SYNONYMS = new Set([
  "debit", "debits", "moneyout", "withdrawal", "withdrawals",
  "payment", "payments", "outgoing", "out",
]);

const CREDIT_SYNONYMS = new Set([
  "credit", "credits", "moneyin", "deposit", "deposits",
  "income", "incoming", "in",
]);

const REF_SYNONYMS = new Set([
  "reference", "ref", "ref1", "ref2", "transactionreference",
  "paymentreference", "chequenumber", "chequeno", "docno",
  "transactionid", "comment",
]);

const BALANCE_SYNONYMS = new Set([
  "balance", "runningbalance", "balanceafter", "closingbalance",
  "newbalance", "accountbalance", "balanceaftertransaction", "balanceaftervalue",
]);

function normaliseHeader(h: string): string {
  return h.toLowerCase().replace(/[^a-z]/g, "").trim();
}

type FieldType = "date" | "description" | "amount" | "debit" | "credit" | "reference" | "balance";

function classifyHeader(raw: string): FieldType | null {
  const norm = normaliseHeader(raw);
  if (!norm) return null;
  if (DATE_SYNONYMS.has(norm)) return "date";
  if (DESC_SYNONYMS.has(norm)) return "description";
  if (REF_SYNONYMS.has(norm)) return "reference";
  if (BALANCE_SYNONYMS.has(norm)) return "balance";
  if (DEBIT_SYNONYMS.has(norm)) return "debit";
  if (CREDIT_SYNONYMS.has(norm)) return "credit";
  if (AMOUNT_SYNONYMS.has(norm)) return "amount";
  return null;
}

// ---------------------------------------------------------------------------
// Amount parsing — handles £, commas, parentheses for negatives
// ---------------------------------------------------------------------------

/**
 * Parse a UK bank amount string into integer pence.
 * Handles: £1,250.50, (1,250.50) = negative, -1250.50, 1250.50, " " (empty = 0)
 */
export function parseBankAmount(raw: string): number | null {
  if (!raw) return 0;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === "-") return 0;

  // Detect parenthesized negatives: (1,250.50)
  const isNegative = trimmed.startsWith("(") && trimmed.endsWith(")");
  const cleaned = trimmed
    .replace(/[()]/g, "")
    .replace(/[£$€]/g, "")
    .replace(/,/g, "")
    .replace(/\s/g, "")
    .trim();

  if (!/^-?\d+(\.\d{1,2})?$/.test(cleaned)) return null;

  const [whole, frac] = cleaned.split(".");
  const w = whole === "" ? 0 : Math.abs(Number(whole));
  const f = frac ? Number(frac.padEnd(2, "0")) : 0;
  const pence = w * 100 + f;

  // Negative if: starts with -, OR was in parentheses, OR the original had a leading minus
  const neg = isNegative || cleaned.startsWith("-");
  return neg ? -pence : pence;
}

// ---------------------------------------------------------------------------
// Date parsing — DD/MM/YYYY, YYYY-MM-DD, DD Mon YYYY
// ---------------------------------------------------------------------------

const MONTH_MAP: Record<string, string> = {
  jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06",
  jul: "07", aug: "08", sep: "09", oct: "10", nov: "11", dec: "12",
};

function parseBankDate(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // DD/MM/YYYY or DD-MM-YYYY
  const dmy = trimmed.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmy) {
    const [, dd, mm, yyyy] = dmy;
    const month = Number(mm);
    const day = Number(dd);
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;
    return `${yyyy}-${mm.padStart(2, "0")}-${dd.padStart(2, "0")}`;
  }

  // YYYY-MM-DD
  const iso = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (iso) {
    const [, yyyy, mm, dd] = iso;
    const month = Number(mm);
    const day = Number(dd);
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;
    return `${yyyy}-${mm.padStart(2, "0")}-${dd.padStart(2, "0")}`;
  }

  // DD Mon YYYY (e.g. "15 Jan 2026")
  const dMonY = trimmed.match(/^(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4})$/);
  if (dMonY) {
    const [, dd, mon, yyyy] = dMonY;
    const mm = MONTH_MAP[mon.toLowerCase()];
    if (!mm) return null;
    const day = Number(dd);
    if (day < 1 || day > 31) return null;
    return `${yyyy}-${mm}-${dd.padStart(2, "0")}`;
  }

  return null;
}

// ---------------------------------------------------------------------------
// Main parser
// ---------------------------------------------------------------------------

/**
 * Parse a UK bank statement CSV text into normalised rows.
 *
 * Auto-detects:
 * - Single amount column (positive = credit, negative = debit)
 * - Dual debit/credit columns
 * - Flexible header mapping
 */
export function parseBankCsv(text: string): BankCsvParseResult {
  const trimmed = text.replace(/^\uFEFF/, ""); // strip BOM

  if (trimmed.length > MAX_BANK_CSV_CHARS) {
    return {
      headers: [],
      rows: [],
      errors: [{ row: 0, column: "_file", message: `File too large (max ${MAX_BANK_CSV_CHARS / 1024 / 1024} MB)` }],
      hasDebitCreditColumns: false,
    };
  }

  const result = Papa.parse(trimmed, { skipEmptyLines: "greedy" });
  const data = result.data as string[][];

  if (data.length < 2) {
    return {
      headers: [],
      rows: [],
      errors: [{ row: 0, column: "_file", message: "CSV must have a header row and at least one data row" }],
      hasDebitCreditColumns: false,
    };
  }

  const rawHeaders = data[0].map((h) => h.trim());

  // Classify columns
  const colMap: Record<FieldType, number[]> = {
    date: [], description: [], amount: [], debit: [], credit: [], reference: [], balance: [],
  };

  for (let i = 0; i < rawHeaders.length; i++) {
    const field = classifyHeader(rawHeaders[i]);
    if (field) colMap[field].push(i);
  }

  // Determine if we have debit/credit columns or a single amount column
  const hasDebitCredit = colMap.debit.length > 0 && colMap.credit.length > 0;
  const hasAmount = colMap.amount.length > 0;

  // Pick the first matching column for each field
  const dateCol = colMap.date[0] ?? null;
  const descCol = colMap.description[0] ?? null;
  const refCol = colMap.reference[0] ?? null;
  const balCol = colMap.balance[0] ?? null;
  const amtCol = hasAmount ? colMap.amount[0] : null;
  const debitCol = hasDebitCredit ? colMap.debit[0] : null;
  const creditCol = hasDebitCredit ? colMap.credit[0] : null;

  if (dateCol === null || descCol === null) {
    return {
      headers: rawHeaders,
      rows: [],
      errors: [{ row: 0, column: "_file", message: "Could not find required columns: Date and Description are needed" }],
      hasDebitCreditColumns: hasDebitCredit,
    };
  }

  const dataRows = data.slice(1, MAX_BANK_IMPORT_ROWS + 1);
  const errors: BankParseError[] = [];
  const rows: BankCsvRow[] = [];

  for (let i = 0; i < dataRows.length; i++) {
    const cols = dataRows[i];
    const rowIdx = i + 2; // 1-based, +1 for header

    // Parse date
    const dateRaw = cols[dateCol]?.trim() ?? "";
    const date = parseBankDate(dateRaw);
    if (!date) {
      errors.push({ row: rowIdx, column: "date", message: `Invalid date: "${dateRaw}"` });
    }

    // Description
    const description = (cols[descCol]?.trim() ?? "").substring(0, 500);

    // Reference
    const reference = refCol !== null ? (cols[refCol]?.trim() ?? "").substring(0, 200) : "";

    // Amount
    let amountPence: number;
    if (hasDebitCredit && debitCol !== null && creditCol !== null) {
      // Dual-column format: Debit column is money out (negative), Credit is money in (positive)
      const debitRaw = cols[debitCol]?.trim() ?? "";
      const creditRaw = cols[creditCol]?.trim() ?? "";
      const debitAmt = parseBankAmount(debitRaw);
      const creditAmt = parseBankAmount(creditRaw);

      if (debitAmt === null) {
        errors.push({ row: rowIdx, column: "debit", message: `Invalid debit amount: "${debitRaw}"` });
        amountPence = 0;
      } else if (creditAmt === null) {
        errors.push({ row: rowIdx, column: "credit", message: `Invalid credit amount: "${creditRaw}"` });
        amountPence = 0;
      } else {
        // Credits are positive, debits are negative
        amountPence = (creditAmt > 0 ? creditAmt : 0) - (debitAmt > 0 ? debitAmt : 0);
      }
    } else if (amtCol !== null) {
      // Single amount column: positive = credit, negative = debit
      const amtRaw = cols[amtCol]?.trim() ?? "";
      const parsed = parseBankAmount(amtRaw);
      if (parsed === null) {
        errors.push({ row: rowIdx, column: "amount", message: `Invalid amount: "${amtRaw}"` });
        amountPence = 0;
      } else {
        amountPence = parsed;
      }
    } else {
      errors.push({ row: rowIdx, column: "amount", message: "No amount column found" });
      amountPence = 0;
    }

    // Running balance (auxiliary: empty or invalid cells become null, never 0)
    let balancePence: number | null = null;
    if (balCol !== null) {
      const balRaw = cols[balCol]?.trim() ?? "";
      if (balRaw !== "") balancePence = parseBankAmount(balRaw);
    }

    // Skip completely empty rows
    if (!date && !description && amountPence === 0) continue;

    rows.push({
      date: date ?? "",
      description,
      amountPence,
      reference,
      balancePence,
      _rowIndex: rowIdx,
    });
  }

  return {
    headers: rawHeaders,
    rows,
    errors,
    hasDebitCreditColumns: hasDebitCredit,
  };
}
