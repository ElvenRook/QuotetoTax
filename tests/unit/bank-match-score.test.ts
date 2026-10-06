import { describe, expect, it } from "vitest";
import {
  MATCH_FLOOR_SCORE,
  WRITE_OFF_TOLERANCE_PENCE,
  isAutoMatchEligible,
  isGreen,
  normaliseForMatch,
  referenceMatchesInvoiceNumber,
  scoreTransaction,
  type ExpenseCandidate,
  type InvoiceCandidate,
  type TransactionSignal,
} from "@/lib/bank-match-score";

function invoice(over: Partial<InvoiceCandidate> = {}): InvoiceCandidate {
  return {
    id: "inv-1",
    invoiceNumber: "INV-00042",
    title: "Kitchen refit",
    grandTotalPence: 50_000,
    outstandingPence: 50_000,
    issuedAt: new Date("2026-01-01"),
    dueAt: new Date("2026-02-01"),
    clientName: null,
    ...over,
  };
}

function expense(over: Partial<ExpenseCandidate> = {}): ExpenseCandidate {
  return {
    id: "exp-1",
    description: "Card payment at B&Q",
    amountPence: 4_500,
    date: new Date("2026-01-15"),
    ...over,
  };
}

function credit(over: Partial<TransactionSignal> = {}): TransactionSignal {
  return {
    amountPence: 50_000,
    date: new Date("2026-01-20"),
    reference: null,
    description: "Payment from customer",
    ...over,
  };
}

function debit(over: Partial<TransactionSignal> = {}): TransactionSignal {
  return {
    amountPence: -4_500,
    date: new Date("2026-01-15"),
    reference: null,
    description: "B&Q CARD PAYMENT",
    ...over,
  };
}

describe("normaliseForMatch", () => {
  it("uppercases and strips non-alphanumerics", () => {
    expect(normaliseForMatch("ACME/INV-00042 ")).toBe("ACMEINV00042");
    expect(normaliseForMatch("  ref: a-b_c  ")).toBe("REFABC");
    expect(normaliseForMatch("")).toBe("");
  });
});

describe("referenceMatchesInvoiceNumber", () => {
  it("matches invoice numbers of ≥5 normalised chars as a substring", () => {
    expect(referenceMatchesInvoiceNumber("ACME INV-00042 payment", "INV-00042")).toBe(true);
    expect(referenceMatchesInvoiceNumber("INV00042", "INV-00042")).toBe(true);
    expect(referenceMatchesInvoiceNumber("INV-00099 payment", "INV-00042")).toBe(false);
  });

  it("requires exact equality for short invoice numbers", () => {
    expect(referenceMatchesInvoiceNumber("INV9", "INV9")).toBe(true);
    expect(referenceMatchesInvoiceNumber("payment INV9", "INV9")).toBe(false);
  });

  it("rejects an empty invoice number", () => {
    expect(referenceMatchesInvoiceNumber("INV-00042", "")).toBe(false);
  });
});

describe("scoreTransaction — invoice confidence", () => {
  it("GREEN when a unique reference match is not over the balance", () => {
    const result = scoreTransaction(credit({ reference: "INV-00042" }), [invoice()], []);

    expect(result.invoices).toHaveLength(1);
    const top = result.invoices[0];
    expect(top.confidence).toBe("GREEN");
    expect(isGreen(top)).toBe(true);
    expect(top.score).toBeGreaterThanOrEqual(90); // 60 ref + 30 amount + 8 date
    expect(top.reasons.map((r) => r.code)).toContain("REF_EXACT");
    expect(top.reasons.map((r) => r.code)).toContain("AMOUNT_EXACT");
  });

  it("GREEN when exactly one invoice has the exact amount inside the date window", () => {
    const result = scoreTransaction(credit(), [invoice()], []);

    expect(result.invoices[0].confidence).toBe("GREEN");
    expect(result.invoices[0].score).toBeGreaterThanOrEqual(38); // 30 amount + 8 date
  });

  it("BLUE when the payment date sits outside the issue→due window", () => {
    const result = scoreTransaction(
      credit({ date: new Date("2026-12-01") }), // way past due+120d
      [invoice()],
      [],
    );

    expect(result.invoices).toHaveLength(1);
    expect(result.invoices[0].confidence).toBe("BLUE");
    expect(result.invoices[0].reasons.map((r) => r.code)).not.toContain("DATE_WINDOW");
  });

  it("BLUE when two invoices share the exact outstanding amount", () => {
    const a = invoice({ id: "inv-a", invoiceNumber: "INV-00050", title: "A" });
    const b = invoice({ id: "inv-b", invoiceNumber: "INV-00051", title: "B" });

    const result = scoreTransaction(credit(), [a, b], []);

    expect(result.invoices).toHaveLength(2);
    expect(result.invoices.every((s) => s.confidence === "BLUE")).toBe(true);
  });

  it("BLUE when two invoices carry the reference match", () => {
    const a = invoice({ id: "inv-a" });
    const b = invoice({ id: "inv-b" });

    const result = scoreTransaction(credit({ reference: "INV-00042" }), [a, b], []);

    expect(result.invoices).toHaveLength(2);
    expect(result.invoices.every((s) => s.confidence === "BLUE")).toBe(true);
  });

  it("never GREEN when the amount exceeds the outstanding balance", () => {
    const inv = invoice({ outstandingPence: 10_000, grandTotalPence: 10_000 });

    const result = scoreTransaction(credit({ reference: "INV-00042", amountPence: 50_000 }), [inv], []);

    expect(result.invoices[0].confidence).toBe("BLUE");
    expect(result.invoices[0].reasons.map((r) => r.code)).toContain("EXCEEDS_BALANCE");
  });

  it("drops candidates below the visibility floor", () => {
    const result = scoreTransaction(
      credit({ amountPence: 30_000, date: new Date("2026-12-01") }), // off amount + out of window
      [invoice()],
      [],
    );

    expect(result.invoices).toHaveLength(0);
    expect(MATCH_FLOOR_SCORE).toBe(20);
  });

  it("adds the payer bonus when the client name appears in the transaction text", () => {
    const inv = invoice({ clientName: "Acme Ltd" });
    const withPayer = scoreTransaction(credit({ description: "ACME LTD payment" }), [inv], []);
    const withoutPayer = scoreTransaction(credit(), [inv], []);

    expect(withPayer.invoices[0].score - withoutPayer.invoices[0].score).toBe(12);
    expect(withPayer.invoices[0].reasons.map((r) => r.code)).toContain("PAYER");
  });

  it("ranks candidates by score descending", () => {
    const strong = invoice({ id: "strong", invoiceNumber: "INV-00042" });
    const weak = invoice({ id: "weak", invoiceNumber: "INV-00099" });

    const result = scoreTransaction(
      credit({ reference: "INV-00042" }),
      [weak, strong],
      [],
    );

    expect(result.invoices[0].candidate.id).toBe("strong");
  });

  it("scores credits against invoices only", () => {
    const result = scoreTransaction(credit(), [invoice()], [expense()]);

    expect(result.invoices.length).toBeGreaterThan(0);
    expect(result.expenses).toHaveLength(0);
  });
});

describe("scoreTransaction — expense confidence", () => {
  it("GREEN when unique exact amount + description overlap", () => {
    const result = scoreTransaction(debit(), [], [expense()]);

    expect(result.expenses).toHaveLength(1);
    const top = result.expenses[0];
    expect(top.confidence).toBe("GREEN");
    expect(top.score).toBeGreaterThanOrEqual(60); // 30 amount + 25 desc + 5 date
    expect(top.reasons.map((r) => r.code)).toContain("DESC_OVERLAP");
  });

  it("BLUE when the exact amount has no description overlap", () => {
    const result = scoreTransaction(debit({ description: "SOME MERCHANT LTD" }), [], [expense()]);

    expect(result.expenses).toHaveLength(1);
    expect(result.expenses[0].confidence).toBe("BLUE");
    expect(result.expenses[0].reasons.map((r) => r.code)).not.toContain("DESC_OVERLAP");
  });

  it("BLUE when two expenses share the exact amount", () => {
    const a = expense({ id: "exp-a" });
    const b = expense({ id: "exp-b" });

    const result = scoreTransaction(debit(), [], [a, b]);

    expect(result.expenses).toHaveLength(2);
    expect(result.expenses.every((s) => s.confidence === "BLUE")).toBe(true);
  });

  it("scores debits against expenses only", () => {
    const result = scoreTransaction(debit(), [invoice()], [expense()]);

    expect(result.expenses.length).toBeGreaterThan(0);
    expect(result.invoices).toHaveLength(0);
  });

  it("ignores expense date drift beyond ±60 days without dropping the row", () => {
    const result = scoreTransaction(
      debit({ date: new Date("2026-06-01") }),
      [],
      [expense()],
    );

    expect(result.expenses).toHaveLength(1); // exact 30 + desc 25 still ≥ floor
    expect(result.expenses[0].reasons.map((r) => r.code)).not.toContain("EXPENSE_DATE");
  });
});

describe("constants", () => {
  it("locks the write-off tolerance at £1", () => {
    expect(WRITE_OFF_TOLERANCE_PENCE).toBe(100);
  });

  it("isGreen only for GREEN", () => {
    expect(isGreen({ confidence: "GREEN" })).toBe(true);
    expect(isGreen({ confidence: "BLUE" })).toBe(false);
    expect(isGreen({ confidence: null })).toBe(false);
  });
});

describe("isAutoMatchEligible — Phase B background gate", () => {
  it("accepts a unique-reference match at the exact outstanding amount", () => {
    const result = scoreTransaction(credit({ reference: "INV-00042" }), [invoice()], []);
    const top = result.invoices[0];

    expect(isAutoMatchEligible(top, 50_000)).toBe(true);
  });

  it("rejects a reference-unique underpayment (partial stays manual)", () => {
    const result = scoreTransaction(
      credit({ reference: "INV-00042", amountPence: 49_500 }),
      [invoice()],
      []);
    const top = result.invoices[0];

    expect(top.confidence).toBe("GREEN"); // still batch-acceptable for a human…
    expect(isAutoMatchEligible(top, 49_500)).toBe(false); // …but never auto-posted
  });

  it("rejects amount-only GREEN (no reference evidence)", () => {
    const result = scoreTransaction(credit(), [invoice()], []);
    const top = result.invoices[0];

    expect(top.confidence).toBe("GREEN");
    expect(isAutoMatchEligible(top, 50_000)).toBe(false);
  });

  it("rejects an overpayment reference match", () => {
    const inv = invoice({ outstandingPence: 10_000, grandTotalPence: 10_000 });
    const result = scoreTransaction(
      credit({ reference: "INV-00042", amountPence: 50_000 }),
      [inv],
      []);
    const top = result.invoices[0];

    expect(isAutoMatchEligible(top, 50_000)).toBe(false);
  });

  it("rejects conflicting reference hits (both BLUE)", () => {
    const a = invoice({ id: "inv-a" });
    const b = invoice({ id: "inv-b" });
    const result = scoreTransaction(credit({ reference: "INV-00042" }), [a, b], []);

    for (const s of result.invoices) {
      expect(isAutoMatchEligible(s, 50_000)).toBe(false);
    }
  });

  it("rejects a settled invoice (zero outstanding)", () => {
    const result = scoreTransaction(
      credit({ reference: "INV-00042" }),
      [invoice({ outstandingPence: 0 })],
      []);
    // No AMOUNT_EXACT/amount evidence — confidence can't even reach GREEN ref path…
    const top = result.invoices[0];
    if (top) expect(isAutoMatchEligible(top, 50_000)).toBe(false);
  });
});
