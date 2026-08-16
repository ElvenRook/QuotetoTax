/**
 * AI content review gate.
 *
 * aiWarningsJson is stored as a JSON string (array of warning strings). While
 * it is non-null the document is treated as "AI content pending review" and
 * send actions (status SENT / email) are blocked server-side until the owner
 * records their review via the /review-ai endpoints.
 */
export const AI_REVIEW_WARNING_JSON = JSON.stringify([
  "AI-drafted content — review all figures, measurements and wording before sending.",
]);

/** Parse the stored JSON string into a list of human-readable warnings. */
export function parseAiWarnings(json: string | null): string[] {
  if (!json) return [];
  try {
    const parsed = JSON.parse(json);
    if (Array.isArray(parsed)) return parsed.filter((x): x is string => typeof x === "string");
    if (typeof parsed === "string") return [parsed];
  } catch {
    return [json];
  }
  return [];
}