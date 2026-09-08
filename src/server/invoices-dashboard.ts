import "server-only";

export interface PaymentsDashboardDto {
  quarterly: Array<{ label: string; totalPence: number; count: number }>;
  thisQuarterPence: number;
  lastQuarterPence: number;
  /** Percentage change vs last quarter; null when last quarter was zero. */
  pctChange: number | null;
  recent: Array<{
    paymentId: string;
    invoiceId: string;
    invoiceNumber: string;
    clientId: string | null;
    clientName: string;
    amountPence: number;
    method: string | null;
    receivedAt: string;
  }>;
  topPayers: Array<{ clientId: string | null; name: string; totalPence: number; count: number }>;
  methodSplit: Array<{ method: string; totalPence: number }>;
}

export interface PaymentAggregate {
  paymentId: string;
  invoiceId: string;
  invoiceNumber: string;
  amountPence: number;
  receivedAt: Date;
  clientId: string | null;
  clientName: string;
  method: string | null;
}

export function quarterOf(date: Date): { year: number; quarter: number } {
  return { year: date.getFullYear(), quarter: Math.floor(date.getMonth() / 3) + 1 };
}

export function quarterLabel(q: { year: number; quarter: number }): string {
  return `Q${q.quarter} ${q.year}`;
}

/** Maps raw stored method strings to display buckets. */
export function methodLabel(method: string | null | undefined): string {
  switch ((method ?? "").trim().toUpperCase()) {
    case "BANK_TRANSFER":
    case "STANDING_ORDER":
    case "BACS":
      return "BACS";
    case "CASH":
      return "Cash";
    case "CARD":
      return "Card";
    case "CHEQUE":
      return "Cheque";
    default:
      return "Other";
  }
}

/**
 * Buckets payments into the last `quarters` quarter buckets (oldest → newest),
 * ending at the quarter containing `now`. Buckets outside the window are
 * dropped.
 */
export function bucketPaymentsByQuarter(
  payments: Array<{ amountPence: number; receivedAt: Date }>,
  now: Date,
  quarters = 4,
): Array<{ label: string; totalPence: number; count: number }> {
  const currentIndex = quarterOf(now).year * 4 + (quarterOf(now).quarter - 1);
  const buckets: Array<{ label: string; totalPence: number; count: number }> = [];
  for (let i = quarters - 1; i >= 0; i--) {
    const idx = currentIndex - i;
    buckets.push({ label: quarterLabel({ year: Math.floor(idx / 4), quarter: (idx % 4) + 1 }), totalPence: 0, count: 0 });
  }
  for (const p of payments) {
    const q = quarterOf(p.receivedAt);
    const slot = quarters - 1 - (currentIndex - (q.year * 4 + q.quarter - 1));
    const bucket = buckets[slot];
    if (!bucket) continue;
    bucket.totalPence += p.amountPence;
    bucket.count += 1;
  }
  return buckets;
}

/** Top `limit` payers within the quarter containing `now`, by total received. */
export function topPayersFor(
  payments: Array<{ amountPence: number; receivedAt: Date; clientId?: string | null; clientName?: string }>,
  now: Date,
  limit = 3,
): Array<{ clientId: string | null; name: string; totalPence: number; count: number }> {
  const current = quarterOf(now);
  const map = new Map<string, { clientId: string | null; name: string; totalPence: number; count: number }>();
  for (const p of payments) {
    const q = quarterOf(p.receivedAt);
    if (q.year !== current.year || q.quarter !== current.quarter) continue;
    const key = p.clientId ?? "__none__";
    const entry = map.get(key) ?? { clientId: p.clientId ?? null, name: p.clientName ?? "No client", totalPence: 0, count: 0 };
    entry.totalPence += p.amountPence;
    entry.count += 1;
    map.set(key, entry);
  }
  return [...map.values()].sort((a, b) => b.totalPence - a.totalPence).slice(0, limit);
}

/** Takings by method bucket within the quarter containing `now`. */
export function methodSplitFor(
  payments: Array<{ amountPence: number; receivedAt: Date; method?: string | null }>,
  now: Date,
): Array<{ method: string; totalPence: number }> {
  const current = quarterOf(now);
  const map = new Map<string, number>();
  for (const p of payments) {
    const q = quarterOf(p.receivedAt);
    if (q.year !== current.year || q.quarter !== current.quarter) continue;
    const label = methodLabel(p.method);
    map.set(label, (map.get(label) ?? 0) + p.amountPence);
  }
  return [...map.entries()]
    .map(([method, totalPence]) => ({ method, totalPence }))
    .sort((a, b) => b.totalPence - a.totalPence);
}
