/**
 * UK GDPR storage-limitation helper (Art. 5(1)(e)): the date by which a
 * record's personal data must be purged.
 *
 * Calendar-year arithmetic via `setFullYear` (never month arithmetic, which
 * drifts on long months); a Feb 29 base lands on Mar 1 in a non-leap target
 * year. Shared by invoices (HMRC 6-year retention) and rejected quotations
 * (12-month re-quote / dispute window).
 */
export function retainUntilFor(base: Date, years: number): Date {
  const d = new Date(base);
  d.setFullYear(d.getFullYear() + years);
  return d;
}