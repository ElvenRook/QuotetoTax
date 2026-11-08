import "@testing-library/jest-dom/vitest";
import { vi } from "vitest";
import { type ReactNode } from "react";

// Keep DATABASE_URL_DIRECT in sync for non-Prisma consumers (pg-boss in
// src/server/queue.ts reads it directly; Prisma 7 itself only uses
// DATABASE_URL via prisma.config.ts). Derive it from DATABASE_URL when only
// the pooled URL is present so those consumers never hit the pooler. dotenv
// is not loaded by vitest itself; CI sets DATABASE_URL in the job env.
if (process.env.DATABASE_URL && !process.env.DATABASE_URL_DIRECT) {
  process.env.DATABASE_URL_DIRECT = process.env.DATABASE_URL.replace("-pooler.", ".");
}

// Global mock: server-only throws at import time in vitest's Node environment.
// Individual test files that need real server modules (integration tests with
// their own DB) can override with vi.mock("server-only", ...) at the top.
vi.mock("server-only", () => ({}));

// Auto-mock useConfirm/usePrompt for all tests — they resolve to "yes"/empty string
// so confirm-requiring flows proceed without rendering a dialog.
vi.mock("@/components/ui/ConfirmDialog", async () => {
  const confirmFn = vi.fn(async () => true);
  const ConfirmProvider = ({ children }: { children: ReactNode }) => children;
  const useConfirm = () => confirmFn;
  return { ConfirmProvider, useConfirm, __confirmFn: confirmFn };
});

vi.mock("@/components/ui/PromptDialog", async () => {
  const promptFn = vi.fn(async () => "");
  const PromptProvider = ({ children }: { children: ReactNode }) => children;
  const usePrompt = () => promptFn;
  return { PromptProvider, usePrompt, __promptFn: promptFn };
});