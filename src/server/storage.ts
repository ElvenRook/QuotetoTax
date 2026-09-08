import "server-only";

/**
 * Filesystem storage for quotation attachments.
 * All paths are scoped to STORAGE_DIR and validated against path traversal.
 */
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { env } from "@/lib/env";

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

/** Strip potentially dangerous characters from a filename, keeping only safe chars. */
function safeFilename(original: string): string {
  const ext = path.extname(original).toLowerCase();
  const base = path.basename(original, ext)
    .replace(/[^a-zA-Z0-9_\- ]/g, "_")
    .slice(0, 80);
  return `${base || "file"}${ext}`;
}

/** Compute a unique relative path: {businessId}/{quoteId}/{cuid}.{ext} */
export function attachmentRelativePath(businessId: string, quoteId: string, originalFilename: string): string {
  const id = crypto.randomUUID().replace(/-/g, "").slice(0, 24);
  const safe = safeFilename(originalFilename);
  return path.join(businessId, quoteId, `${id}${path.extname(safe)}`).replace(/\\/g, "/");
}

/** Save a file buffer to the storage directory. Returns the relative path. */
export async function saveAttachmentFile(
  businessId: string,
  quoteId: string,
  originalFilename: string,
  buffer: Buffer,
): Promise<string> {
  const baseDir = await getStorageDir();
  const relPath = attachmentRelativePath(businessId, quoteId, originalFilename);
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
