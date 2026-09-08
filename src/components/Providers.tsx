"use client";

import type { ReactNode } from "react";
import { Toaster } from "sonner";
import { ConfirmProvider } from "@/components/ui/ConfirmDialog";
import { PromptProvider } from "@/components/ui/PromptDialog";

export function Providers({ children }: { children: ReactNode }) {
  return (
    <ConfirmProvider>
      <PromptProvider>
        {children}
        <Toaster
          position="top-right"
          richColors
          closeButton
          duration={3000}
          toastOptions={{
            className: "max-w-[400px]",
          }}
        />
      </PromptProvider>
    </ConfirmProvider>
  );
}
