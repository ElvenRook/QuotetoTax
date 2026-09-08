"use client";

import { Suspense, lazy, type ReactNode } from "react";
import { ThemeProvider } from "next-themes";
import { Toaster } from "sonner";
import { ConfirmProvider } from "@/components/ui/ConfirmDialog";
import { PromptProvider } from "@/components/ui/PromptDialog";

const CommandPalette = lazy(() =>
  import("@/components/ui/CommandPalette").then((m) => ({ default: m.CommandPalette })),
);

export function Providers({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      <ConfirmProvider>
        <PromptProvider>
          {children}
          <Toaster
            position="top-right"
            richColors
            closeButton
            duration={3000}
            theme="system"
            toastOptions={{
              className: "max-w-[400px]",
            }}
          />
          <Suspense>
            <CommandPalette />
          </Suspense>
        </PromptProvider>
      </ConfirmProvider>
    </ThemeProvider>
  );
}
