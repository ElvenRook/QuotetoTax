/**
 * Pure bank-transaction matching engine.
 *
 * System proposes, person decides: this module only scores and ranks — it
 * never mutates anything. Callers (suggest API, bulk accept) decide what to
 * do with the result.
 *
 * Confidence tiers (QuickBooks-style, explainable):
 * - GREEN — strong evidence: safe to batch-accept with one click.
 *     • reference uniquely identifies one open invoice and the amount does
 *       not exceed its outstanding balance, OR
 *     • exactly one open invoice has the exact outstanding amount AND the
 *       payment date sits inside the issue→due window AND no other
 *       candidate carries an invoice-number reference match.
 *   (GREEN is a *batch-accept* tier only — human confirmation still happens.
 *    Background auto-posting (Phase B) is restricted to reference-unique.)
 * - BLUE  — something is ambiguous; needs a per-row decision.
 * - none  — below the visibility floor; not shown.
 *
 * All money in integer pence. No I/O, no Prisma, no Date.now() — testable
 * as a pure function.
 */

export type MatchConfidence = "GREEN" | "BLUE";

export const MATCH_FLOOR_SCORE = 20;
const DAY_MS = 24 * 60 * 60 * 1000;
const DATE_WINDOW_BEFORE_MS = 3 * DAY_MS; // payment may precede issue slightly (same-day jobs)
const DATE_WINDOW_AFTER_MS = 120 * DAY_MS; // chase windows run past due date
const EXPENSE_DATE_WINDOW_MS = 60 * DAY_MS;
export const WRITE_OFF_TOLERANCE_PENCE = 100; // £1 residual may be written off at match time

export interface MatchReason {
  code:
    | "REF_EXACT"
    | "AMOUNT_EXACT"
    | "AMOUNT_CLOSE"
    | "DATE_WINDOW"
    | "PAYER"
    | "DESC_OVERLAP"
    | "EXPENSE_DATE"
    | "EXCEEDS_BALANCE";
  label: string;
}

export interface ScoredCandidate<T> {
  candidate: T;
  score: number;
  confidence: MatchConfidence | null;
  reasons: MatchReason[];
}

export interface InvoiceCandidate {
  id: string;
  invoiceNumber: string;
  title: string;
  grandTotalPence: number;
  outstandingPence: number;
  issuedAt: Date | null;
  dueAt: Date | null;
  clientName: string | null;
}

export interface ExpenseCandidate {
  id: string;
  description: string;
  amountPence: number;
  date: Date;
}

export interface TransactionSignal {
  amountPence: number; // + credit (money in), - debit (money out)
  date: Date;
  reference: string | null;
  description: string;
  clientName?: string | null; // optional: not known at suggest time for imports
}

export interface ScoredTransaction {
  invoices: ScoredCandidate<InvoiceCandidate>[];
  expenses: ScoredCandidate<ExpenseCandidate>[];
}

// ---------------------------------------------------------------------------
// Normalisation
// ---------------------------------------------------------------------------

/**
 * Normalise text for reference comparison: uppercase, strip everything that
 * isn't alphanumeric. "ACME/INV-00042 " → "ACMEINV00042".
 */
export function normaliseForMatch(text: string): string {
  return text.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/**
 * Does the transaction text carry this invoice number?
 *
 * Matches on the normalised substring with a length floor (≥5 chars) so
 * short/generic formats can't collide with random digits; for very short
 * numbers, require the whole reference to equal the invoice number.
 */
export function referenceMatchesInvoiceNumber(
  txText: string,
  invoiceNumber: string,
): boolean {
  const normTx = normaliseForMatch(txText);
  const normInv = normaliseForMatch(invoiceNumber);
  if (!normInv) return false;
  if (normInv.length >= 5) return normTx.includes(normInv);
  return normTx === normInv;
}

function txText(tx: TransactionSignal): string {
  return `${tx.reference ?? ""} ${tx.description}`;
}

/** Any client-name token (≥4 chars, words only) appearing in the tx text? */
function payerMatches(tx: TransactionSignal, clientName: string | null): boolean {
  if (!clientName) return false;
  const text = normaliseForMatch(txText(tx));
  if (!text) return false;
  const tokens = clientName
    .split(/[\s,.&]+/)
    .map((t) => normaliseForMatch(t))
    .filter((t) => t.length >= 4);
  return tokens.some((t) => text.includes(t));
}

/** Token overlap between two free-text strings (tokens ≥4 chars). */
function descriptionOverlap(a: string, b: string): boolean {
  const tokensA = a
    .toUpperCase()
    .split(/[^A-Z0-9]+/)
    .filter((t) => t.length >= 4);
  const normB = normaliseForMatch(b);
  if (!tokensA.length || !normB) return false;
  return tokensA.some((t) => normaliseForMatch(t) && normB.includes(normaliseForMatch(t)));
}

type DateSignal = "in" | "out" | "unknown";

function invoiceDateSignal(tx: TransactionSignal, inv: InvoiceCandidate): DateSignal {
  if (!inv.issuedAt && !inv.dueAt) return "unknown";
  const txMs = tx.date.getTime();
  const start = inv.issuedAt ? inv.issuedAt.getTime() - DATE_WINDOW_BEFORE_MS : null;
  const end = (inv.dueAt ?? inv.issuedAt)!.getTime() + DATE_WINDOW_AFTER_MS;
  if (start !== null && txMs < start) return "out";
  if (txMs > end) return "out";
  return "in";
}

function expenseDateSignal(tx: TransactionSignal, exp: ExpenseCandidate): DateSignal {
  const diff = Math.abs(tx.date.getTime() - exp.date.getTime());
  if (diff <= EXPENSE_DATE_WINDOW_MS) return "in";
  return "out";
}

// ---------------------------------------------------------------------------
// Scoring
// ---------------------------------------------------------------------------

function scoreInvoice(tx: TransactionSignal, inv: InvoiceCandidate): ScoredCandidate<InvoiceCandidate> {
  const reasons: MatchReason[] = [];
  let score = 0;

  const refExact = referenceMatchesInvoiceNumber(txText(tx), inv.invoiceNumber);
  if (refExact) {
    score += 60;
    reasons.push({ code: "REF_EXACT", label: `Reference matches ${inv.invoiceNumber}` });
  }

  const amount = tx.amountPence;
  const outstanding = inv.outstandingPence;
  const exceeds = outstanding > 0 && amount > outstanding;
  const tolerance = Math.max(Math.round(outstanding * 0.05), 100);

  if (outstanding > 0 && amount === outstanding) {
    score += 30;
    reasons.push({ code: "AMOUNT_EXACT", label: "Exact outstanding amount" });
  } else if (outstanding > 0 && Math.abs(amount - outstanding) <= tolerance) {
    score += 15;
    reasons.push({
      code: "AMOUNT_CLOSE",
      label: `Amount within tolerance (£${(Math.abs(amount - outstanding) / 100).toFixed(2)} ${amount > outstanding ? "over" : "short"})`,
    });
  }

  if (exceeds) {
    score -= 20;
    reasons.push({ code: "EXCEEDS_BALANCE", label: "⚠ Amount exceeds balance" });
  }

  const dateSignal = invoiceDateSignal(tx, inv);
  if (dateSignal === "in") {
    score += 8;
    reasons.push({ code: "DATE_WINDOW", label: "Date within issue→due window" });
  }

  if (payerMatches(tx, inv.clientName)) {
    score += 12;
    reasons.push({ code: "PAYER", label: `Payer matches ${inv.clientName}` });
  }

  return { candidate: inv, score, confidence: null, reasons };
}

function scoreExpense(tx: TransactionSignal, exp: ExpenseCandidate): ScoredCandidate<ExpenseCandidate> {
  const reasons: MatchReason[] = [];
  let score = 0;

  const amount = Math.abs(tx.amountPence);
  const tolerance = Math.max(Math.round(exp.amountPence * 0.05), 100);

  if (amount === exp.amountPence) {
    score += 30;
    reasons.push({ code: "AMOUNT_EXACT", label: "Exact amount" });
  } else if (Math.abs(amount - exp.amountPence) <= tolerance) {
    score += 15;
    reasons.push({ code: "AMOUNT_CLOSE", label: "Amount within tolerance" });
  }

  if (descriptionOverlap(tx.description, exp.description)) {
    score += 25;
    reasons.push({ code: "DESC_OVERLAP", label: `Description matches “${exp.description}”` });
  }

  const dateSignal = expenseDateSignal(tx, exp);
  if (dateSignal === "in") {
    score += 5;
    reasons.push({ code: "EXPENSE_DATE", label: "Date nearby" });
  }

  return { candidate: exp, score, confidence: null, reasons };
}

function applyInvoiceConfidence(scored: ScoredCandidate<InvoiceCandidate>[]): void {
  const visible = scored.filter((s) => s.score >= MATCH_FLOOR_SCORE);

  const refMatches = visible.filter((s) => s.reasons.some((r) => r.code === "REF_EXACT"));
  const exceedsOnRef =
    refMatches.length === 1 && refMatches[0].reasons.some((r) => r.code === "EXCEEDS_BALANCE");

  if (refMatches.length === 1 && !exceedsOnRef) {
    // Reference uniquely identifies one candidate — top tier.
    const winner = refMatches[0];
    winner.confidence = "GREEN";
    for (const s of visible) {
      if (s !== winner) s.confidence = s.confidence ?? "BLUE";
    }
  } else {
    if (refMatches.length > 1) {
      // Conflicting reference hits — never green, keep them reviewable.
      for (const s of refMatches) s.confidence = "BLUE";
    }
    // Amount path: exactly one exact-amount candidate, inside the date window,
    // and no reference evidence anywhere (ref evidence handled above).
    const exact = visible.filter((s) => s.reasons.some((r) => r.code === "AMOUNT_EXACT"));
    const hasRefEvidence = visible.some((s) => s.reasons.some((r) => r.code === "REF_EXACT"));
    const dated = exact.filter((s) => s.reasons.some((r) => r.code === "DATE_WINDOW"));
    if (!hasRefEvidence && exact.length === 1 && dated.length === 1) {
      dated[0].confidence = "GREEN";
    }
  }

  for (const s of visible) {
    if (!s.confidence) s.confidence = "BLUE";
  }
}

function applyExpenseConfidence(scored: ScoredCandidate<ExpenseCandidate>[]): void {
  const visible = scored.filter((s) => s.score >= MATCH_FLOOR_SCORE);
  const exact = visible.filter((s) => s.reasons.some((r) => r.code === "AMOUNT_EXACT"));
  const exactAndDescribed = exact.filter((s) =>
    s.reasons.some((r) => r.code === "DESC_OVERLAP"),
  );

  if (exactAndDescribed.length === 1 && exact.length === 1) {
    exactAndDescribed[0].confidence = "GREEN";
  }

  for (const s of visible) {
    if (!s.confidence) s.confidence = "BLUE";
  }
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

/**
 * Score one bank transaction against candidate invoices (credits) and
 * expenses (debits). Returns visible candidates only, ranked by score.
 */
export function scoreTransaction(
  tx: TransactionSignal,
  invoices: InvoiceCandidate[],
  expenses: ExpenseCandidate[],
): ScoredTransaction {
  const isCredit = tx.amountPence > 0;

  const scoredInvoices = isCredit
    ? invoices.map((inv) => scoreInvoice(tx, inv))
    : [];
  const scoredExpenses = !isCredit
    ? expenses.map((exp) => scoreExpense(tx, exp))
    : [];

  if (isCredit) applyInvoiceConfidence(scoredInvoices);
  else applyExpenseConfidence(scoredExpenses);

  return {
    invoices: scoredInvoices
      .filter((s) => s.score >= MATCH_FLOOR_SCORE)
      .sort((a, b) => b.score - a.score),
    expenses: scoredExpenses
      .filter((s) => s.score >= MATCH_FLOOR_SCORE)
      .sort((a, b) => b.score - a.score),
  };
}

/** Convenience: is this candidate safe to batch-accept? */
export function isGreen(s: { confidence: MatchConfidence | null }): boolean {
  return s.confidence === "GREEN";
}

/**
 * Phase B background auto-match gate — stricter than GREEN batch-accept.
 *
 * Auto-posting (no human in the loop) requires ALL of:
 * - GREEN confidence from the reference-unique path (REF_EXACT present —
 *   amount-only GREEN never qualifies, and the confidence pass already
 *   demotes multi-reference conflicts to BLUE),
 * - no EXCEEDS_BALANCE reason (overpayment guard, belt-and-braces),
 * - amount exactly equal to the outstanding balance (no partial settlements
 *   and no write-offs happen in the background — residuals stay manual).
 *
 * Credits only: callers never pass expense candidates (no reference evidence).
 */
export function isAutoMatchEligible(
  s: ScoredCandidate<InvoiceCandidate>,
  amountPence: number,
): boolean {
  if (s.confidence !== "GREEN") return false;
  if (!s.reasons.some((r) => r.code === "REF_EXACT")) return false;
  if (s.reasons.some((r) => r.code === "EXCEEDS_BALANCE")) return false;
  return s.candidate.outstandingPence > 0 && amountPence === s.candidate.outstandingPence;
}
