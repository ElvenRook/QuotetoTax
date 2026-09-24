import "server-only";

/**
 * Filesystem storage for quotation attachments.
 * All paths are scoped to STORAGE_DIR and validated against path traversal.
 */
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { env } from "@/lib/env";
import { extensionForMimeType, safeExtensionForFilename } from "@/lib/files";

/** Resolve and ensure the storage directory exists. */
export async function getStorageDir(): Promise<string> {
  const dir = env.storageDir;
  await fs.mkdir(dir, { recursive: true });
  return dir;
}

/**
 * Validate a relative path — must not escape the storage root.
 * Resolves against the base dir and checks the result starts with it.
 */
function assertSafePath(baseDir: string, relativePath: string): void {
  const resolved = path.resolve(baseDir, relativePath);
  const normalizedBase = path.resolve(baseDir);
  if (!resolved.startsWith(normalizedBase + path.sep) && resolved !== normalizedBase) {
    throw new Error("Path traversal detected");
  }
}

/** Compute a unique relative path: {businessId}/{quoteId}/{uuid}.{ext}.
 * The extension derives from the *validated* MIME type — never the client
 * filename — so a PNG uploaded as `evil.html` is stored as `{uuid}.png` (FU-02).
 * Falls back to an allow-listed extension from the filename when no MIME is
 * supplied, degrading to `.bin` otherwise. */
export function attachmentRelativePath(
  businessId: string,
  quoteId: string,
  originalFilename: string,
  mimeType?: string | null,
): string {
  const id = crypto.randomUUID().replace(/-/g, "").slice(0, 24);
  const ext = mimeType ? extensionForMimeType(mimeType) : safeExtensionForFilename(originalFilename);
  return path.join(businessId, quoteId, `${id}${ext}`).replace(/\\/g, "/");
}

/** Save a file buffer to the storage directory. Returns the relative path.
 * Pass the already-validated MIME type so the on-disk extension is derived
 * from content, not from the client filename. */
export async function saveAttachmentFile(
  businessId: string,
  quoteId: string,
  originalFilename: string,
  buffer: Buffer,
  mimeType?: string | null,
): Promise<string> {
  const baseDir = await getStorageDir();
  const relPath = attachmentRelativePath(businessId, quoteId, originalFilename, mimeType);
  assertSafePath(baseDir, relPath);

  const absolute = path.join(baseDir, relPath);
  await fs.mkdir(path.dirname(absolute), { recursive: true });
  await fs.writeFile(absolute, buffer);
  return relPath;
}

/** Read a file from its relative storage path. */
export async function readAttachmentFile(storagePath: string): Promise<Buffer> {
  const baseDir = await getStorageDir();
  assertSafePath(baseDir, storagePath);

  const absolute = path.join(baseDir, storagePath);
  return fs.readFile(absolute);
}

/** Delete a file from its relative storage path. No-op if file doesn't exist. */
export async function deleteAttachmentFile(storagePath: string): Promise<void> {
  const baseDir = await getStorageDir();
  assertSafePath(baseDir, storagePath);

  const absolute = path.join(baseDir, storagePath);
  try {
    await fs.unlink(absolute);
  } catch (e: unknown) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
  }
}
