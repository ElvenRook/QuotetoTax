/**
 * Quotation numbering.
 *
 * Formats:
 *   QT-{SEQ:5}-{YYYY}   ->  QT-00001-2026
 *   INV-{SEQ}-{YY}      ->  INV-42-26
 *   {YYYY}/Q-{SEQ:4}    ->  2026/Q-0001
 * Tokens: {SEQ}, {SEQ:N} (zero-padded to N), {YYYY}, {YY}, {MM}, {M}.
 */
export function renderQuoteNumber(format: string, seq: number, date: Date = new Date()): string {
  const fmt = format.trim() || "QT-{SEQ:5}-{YYYY}";
  const yyyy = date.getFullYear().toString();
  const yy = yyyy.slice(-2);
  const mm = (date.getMonth() + 1).toString().padStart(2, "0");
  const m = (date.getMonth() + 1).toString();

  return fmt
    .replace(/\{SEQ:(\d+)\}/g, (_, n: string) => seq.toString().padStart(Number(n), "0"))
    .replace(/\{SEQ\}/g, seq.toString())
    .replace(/\{YYYY\}/g, yyyy)
    .replace(/\{YY\}/g, yy)
    .replace(/\{MM\}/g, mm)
    .replace(/\{M\}/g, m);
}

/**
 * Payment reference numbering.
 *
 * Format: PAY-{SEQ:5}-{YYYY}  ->  PAY-00001-2026
 * Unique per-business sequential reference for HMRC audit trail.
 */
export function renderPaymentRef(seq: number, date: Date = new Date()): string {
  return renderQuoteNumber("PAY-{SEQ:5}-{YYYY}", seq, date);
}