import "server-only";
import { readFile } from "fs/promises";
import path from "path";

/**
 * Load the user-facing Getting Started guide (single source of truth:
 * docs/getting-started.md — rendered at /help/getting-started).
 * Throws when the file is missing so the page can 404 rather than
 * serve a silently-empty guide.
 */
export async function getGettingStartedGuide(): Promise<string> {
  const file = path.join(process.cwd(), "docs", "getting-started.md");
  return readFile(file, "utf8");
}
