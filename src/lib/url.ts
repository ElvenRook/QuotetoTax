/**
 * True only for absolute `http(s)` URLs.
 *
 * `z.url()` accepts any WHATWG-valid scheme (including `javascript:`), so
 * anything rendered as an `href`/`src` must be narrowed to http(s) explicitly.
 * Returns a type guard so callers can drop the value from a nullable field.
 */
export function isHttpUrl(value: string | null | undefined): value is string {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}
