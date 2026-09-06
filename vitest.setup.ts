import "@testing-library/jest-dom/vitest";
import { vi } from "vitest";
import { type ReactNode } from "react";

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