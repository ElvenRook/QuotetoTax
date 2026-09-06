"use client";

import type { ReactNode } from "react";
import { ConfirmProvider } from "@/components/ui/ConfirmDialog";
import { PromptProvider } from "@/components/ui/PromptDialog";

export function Providers({ children }: { children: ReactNode }) {
  return (
    <ConfirmProvider>
      <PromptProvider>{children}</PromptProvider>
    </ConfirmProvider>
  );
}
