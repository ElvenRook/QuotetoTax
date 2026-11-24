/**
 * Client-side image compression for receipt uploads.
 * Uses the browser Canvas API — zero dependencies.
 *
 * Phone cameras produce 3-8 MB photos. This resizes and re-encodes
 * them to ~200-400 KB while keeping text readable for OCR.
 */

export const MAX_RECEIPT_BYTES = 10 * 1024 * 1024; // 10 MB
export const ALLOWED_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf"]);

const DEFAULT_MAX_DIMENSION = 2048;
const DEFAULT_QUALITY = 0.85;

interface CompressOptions {
  /** Longest edge in pixels. Default: 2048. */
  maxDimension?: number;
  /** JPEG quality 0-1. Default: 0.85. */
  quality?: number;
}

/**
 * Compress an image file for upload. Returns the original file untouched
 * if it is a PDF or already small enough. For images, resizes to fit
 * within maxDimension and re-encodes as JPEG at the given quality.
 *
 * EXIF orientation is handled automatically by the Canvas API.
 */
export async function compressImage(
  file: File,
  opts?: CompressOptions,
): Promise<File> {
  const maxDim = opts?.maxDimension ?? DEFAULT_MAX_DIMENSION;
  const quality = opts?.quality ?? DEFAULT_QUALITY;

  // PDFs and non-images pass through unchanged
  if (!file.type.startsWith("image/")) {
    return file;
  }

  // Already small enough — skip compression
  if (file.size <= 200 * 1024) {
    return file;
  }

  const bitmap = await createImageBitmap(file);

  let { width, height } = bitmap;

  // Scale down if either dimension exceeds the limit
  if (width > maxDim || height > maxDim) {
    const scale = maxDim / Math.max(width, height);
    width = Math.round(width * scale);
    height = Math.round(height * scale);
  }

  // Use OffscreenCanvas when available (all modern browsers), fallback to DOM canvas
  let canvas: OffscreenCanvas | HTMLCanvasElement;
  let blobFn: () => Promise<Blob>;

  if (typeof OffscreenCanvas !== "undefined") {
    canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Failed to create canvas context");
    ctx.drawImage(bitmap, 0, 0, width, height);
    blobFn = () => (canvas as OffscreenCanvas).convertToBlob({ type: "image/jpeg", quality });
  } else {
    const c = document.createElement("canvas");
    c.width = width;
    c.height = height;
    const ctx = c.getContext("2d");
    if (!ctx) throw new Error("Failed to create canvas context");
    ctx.drawImage(bitmap, 0, 0, width, height);
    canvas = c;
    blobFn = () =>
      new Promise<Blob>((resolve, reject) => {
        (canvas as HTMLCanvasElement).toBlob(
          (b) => (b ? resolve(b) : reject(new Error("Canvas toBlob failed"))),
          "image/jpeg",
          quality,
        );
      });
  }

  const blob = await blobFn();
  bitmap.close();

  // Build a new File with the compressed blob, keeping the original name
  const ext = "jpg";
  const baseName = file.name.replace(/\.[^.]+$/, "");
  return new File([blob], `${baseName}.${ext}`, {
    type: "image/jpeg",
    lastModified: Date.now(),
  });
}

/**
 * Validate a file before upload. Returns an error message or null if valid.
 */
export function validateReceiptFile(file: File): string | null {
  if (!ALLOWED_MIME_TYPES.has(file.type)) {
    // HEIC/HEIF is the iPhone camera default. The camera input's accept list
    // (ReceiptsPage) excludes it so iOS transcodes to JPEG automatically — this
    // only fires for drag-and-drop or a file manager, so say what to do about it.
    if (file.type === "image/heic" || file.type === "image/heif") {
      return "HEIC photos aren't supported — export or save the photo as JPG, then upload it again.";
    }
    return "Only JPG, PNG, WebP and PDF files are accepted.";
  }
  if (file.size > MAX_RECEIPT_BYTES) {
    return `File too large (${formatSize(file.size)}). Maximum is 10 MB.`;
  }
  return null;
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
