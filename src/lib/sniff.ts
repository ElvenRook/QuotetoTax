/**
 * Content-type sniffing via magic bytes (not trusting client-supplied MIME).
 *
 * Shared by receipts and floor-plans.
 */
export function sniffMimeType(buffer: Buffer): string | null {
  const sig = buffer.subarray(0, 8).toString("hex");
  if (sig.startsWith("89504e470d0a1a0a")) return "image/png";
  if (sig.startsWith("ffd8ff")) return "image/jpeg";
  if (sig.startsWith("52494646")) return "image/webp";
  if (sig.startsWith("255044462d")) return "application/pdf";
  return null;
}
