/**
 * File-upload security helpers (§12 File Upload and Document Security).
 *
 * Pure functions — no I/O — so every rule here is unit-testable in
 * tests/unit/file-upload-security.test.ts.
 */

/** Control characters and the double-quote: never valid in a stored/echoed filename. */
const CONTROL_OR_QUOTE = /[\u0000-\u001f\u007f"]/g;

/** Safe on-disk extensions per validated MIME type. Anything else → .bin (FU-02). */
const EXT_BY_MIME: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "application/pdf": ".pdf",
  "text/csv": ".csv",
};

/** Extensions a client filename may contribute when no MIME type is available. */
const SAFE_FALLBACK_EXTENSIONS = new Set(Object.values(EXT_BY_MIME).concat([".jpeg"]));

/**
 * Map a *validated* MIME type to a safe on-disk extension.
 * The client-supplied filename never decides the extension (FU-02) —
 * unknown/missing MIME always degrades to `.bin`.
 */
export function extensionForMimeType(mimeType: string | null | undefined): string {
  if (!mimeType) return ".bin";
  return EXT_BY_MIME[mimeType.toLowerCase()] ?? ".bin";
}

/** Allow-listed extension from a raw filename — only used when no MIME was supplied. */
export function safeExtensionForFilename(filename: string): string {
  const match = /\.[a-z0-9]+$/i.exec(filename);
  const ext = match ? match[0].toLowerCase() : "";
  return SAFE_FALLBACK_EXTENSIONS.has(ext) ? ext : ".bin";
}

/**
 * Sanitise a client-supplied filename before it is persisted or echoed:
 * drop any path components, neutralise control/quote characters, cap length
 * and never return an empty string (FU-05).
 */
export function sanitizeFilename(original: string, fallback = "file"): string {
  const base = original.split(/[\\/]/).pop() ?? "";
  const clean = base
    .replace(CONTROL_OR_QUOTE, "_")
    .trim()
    .slice(0, 200)
    .trim();
  return clean || fallback;
}

/**
 * Build a safe `Content-Disposition` value (FU-05): quoted ASCII fallback with
 * control/quote/backslash characters neutralised plus an RFC 5987 `filename*`
 * for the exact (sanitised) name. A filename can therefore never inject
 * headers or break out of the quoted string.
 */
export function contentDisposition(kind: "inline" | "attachment", filename: string): string {
  const safe = sanitizeFilename(filename);
  const ascii = safe
    .replace(/[^\u0020-\u007e]/g, "_")
    .replace(/["\\]/g, "_");
  return `${kind}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(safe)}`;
}

/**
 * Bank-CSV upload gate (FU-04): the extension must declare `.csv`
 * (case-insensitive) *and* the decoded content must be text — NUL bytes mean
 * a binary file whose name or part-header MIME was forged. Returns an error
 * message, or null when the upload may proceed.
 */
export function validateCsvUpload(filename: string, text: string): string | null {
  if (!filename.toLowerCase().endsWith(".csv")) return "File must be a .csv file";
  if (text.includes("\u0000")) return "File does not look like a CSV";
  return null;
}
