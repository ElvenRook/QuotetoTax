"use client";

import { toast as sonnerToast, type ExternalToast } from "sonner";

// ---------------------------------------------------------------------------
// Toast types aligned with the notification-patterns skill
// ---------------------------------------------------------------------------

export type ToastType = "success" | "error" | "warning" | "info" | "loading";

export interface ToastOptions extends ExternalToast {
  /** Optional description below the main message */
  description?: string;
  /** Action button configuration */
  action?: { label: string; onClick: () => void };
}

// ---------------------------------------------------------------------------
// Timing defaults (ms) — matching the notification-patterns skill
// ---------------------------------------------------------------------------

const DURATIONS: Record<ToastType, number> = {
  success: 3000,
  info: 4000,
  warning: 6000,
  error: Infinity,
  loading: Infinity,
};

// ---------------------------------------------------------------------------
// useToast hook — thin wrapper around sonner with skill-guided defaults
// ---------------------------------------------------------------------------

export function useToast() {
  return {
    /** Show a success toast — auto-dismisses in 3s */
    success(message: string, opts?: ToastOptions) {
      return sonnerToast.success(message, {
        duration: DURATIONS.success,
        ...opts,
      });
    },

    /** Show an error toast — persists until manually dismissed */
    error(message: string, opts?: ToastOptions) {
      return sonnerToast.error(message, {
        duration: DURATIONS.error,
        ...opts,
      });
    },

    /** Show a warning toast — auto-dismisses in 6s */
    warning(message: string, opts?: ToastOptions) {
      return sonnerToast.warning(message, {
        duration: DURATIONS.warning,
        ...opts,
      });
    },

    /** Show an info toast — auto-dismisses in 4s */
    info(message: string, opts?: ToastOptions) {
      return sonnerToast.info(message, {
        duration: DURATIONS.info,
        ...opts,
      });
    },

    /** Show a loading toast — persists until manually dismissed or replaced */
    loading(message: string, opts?: ToastOptions) {
      return sonnerToast.loading(message, {
        duration: DURATIONS.loading,
        ...opts,
      });
    },

    /** Show a promise-based toast that transitions loading → success/error */
    promise<T>(
      promise: Promise<T>,
      msgs: { loading: string; success: string; error: string },
    ) {
      return sonnerToast.promise(promise, msgs);
    },

    /** Dismiss a specific toast by ID */
    dismiss: sonnerToast.dismiss,

    /** Dismiss all visible toasts */
    dismissAll: sonnerToast.dismiss,
  };
}
