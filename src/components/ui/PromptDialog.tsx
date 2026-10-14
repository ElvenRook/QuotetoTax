"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/Button";

interface PromptOptions {
  title: string;
  message: string;
  inputLabel?: string;
  placeholder?: string;
  required?: boolean;
  initialValue?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: "danger" | "default";
}

interface PromptState extends PromptOptions {
  open: boolean;
  resolve: (value: string | null) => void;
}

const PromptContext = createContext<((opts: PromptOptions) => Promise<string | null>) | null>(null);

export function usePrompt() {
  const fn = useContext(PromptContext);
  if (!fn) throw new Error("usePrompt must be used within a PromptProvider");
  return fn;
}

export function PromptProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<PromptState>({
    open: false,
    title: "",
    message: "",
    resolve: () => {},
  });

  const prompt = useCallback((opts: PromptOptions) => {
    return new Promise<string | null>((resolve) => {
      setState({ ...opts, open: true, resolve });
    });
  }, []);

  const close = (value: string | null) => {
    setState((prev) => {
      prev.resolve(value);
      return { ...prev, open: false };
    });
  };

  return (
    <PromptContext.Provider value={prompt}>
      {children}
      {state.open ? (
        <PromptDialogInner
          title={state.title}
          message={state.message}
          inputLabel={state.inputLabel}
          placeholder={state.placeholder}
          required={state.required ?? false}
          initialValue={state.initialValue ?? ""}
          confirmLabel={state.confirmLabel ?? "Confirm"}
          cancelLabel={state.cancelLabel ?? "Cancel"}
          variant={state.variant ?? "default"}
          onConfirm={(val) => close(val)}
          onCancel={() => close(null)}
        />
      ) : null}
    </PromptContext.Provider>
  );
}

function PromptDialogInner({
  title,
  message,
  inputLabel,
  placeholder,
  required = false,
  initialValue = "",
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  variant = "default",
  onConfirm,
  onCancel,
}: {
  title: string;
  message: string;
  inputLabel?: string;
  placeholder?: string;
  required: boolean;
  initialValue: string;
  confirmLabel: string;
  cancelLabel: string;
  variant: "danger" | "default";
  onConfirm: (value: string) => void;
  onCancel: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const [value, setValue] = useState(initialValue);

  // Auto-focus input on open, restore on close
  useEffect(() => {
    previousFocus.current = document.activeElement as HTMLElement;
    inputRef.current?.focus();
    // Place cursor at end
    if (inputRef.current) {
      inputRef.current.setSelectionRange(inputRef.current.value.length, inputRef.current.value.length);
    }
    return () => {
      previousFocus.current?.focus();
    };
  }, []);

  // Escape key
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onCancel();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  // Tab trap
  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Tab") return;
      const focusable = panel.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey) {
        if (document.activeElement === first) {
          e.preventDefault();
          last.focus();
        }
      } else {
        if (document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const handleSubmit = () => {
    if (required && !value.trim()) {
      inputRef.current?.focus();
      return;
    }
    onConfirm(value);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleSubmit();
    }
  };

  const titleId = "prompt-dialog-title";
  const msgId = "prompt-dialog-message";

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 animate-in fade-in dark:bg-black/60"
      onClick={onCancel}
    >
      <div
        ref={panelRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={msgId}
        className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl animate-in zoom-in-95 duration-150 dark:bg-zinc-900"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id={titleId} className="text-base font-semibold text-slate-900 dark:text-zinc-100">
          {title}
        </h2>
        <p id={msgId} className="mt-2 text-sm text-slate-600 dark:text-zinc-400">
          {message}
        </p>
        <div className="mt-4">
          {inputLabel ? (
            <label htmlFor="prompt-dialog-input" className="block text-sm font-medium text-slate-700 dark:text-zinc-300">
              {inputLabel}
            </label>
          ) : null}
          <input
            ref={inputRef}
            id="prompt-dialog-input"
            type="text"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            required={required}
            className="mt-1 block w-full rounded-lg border border-slate-500 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm placeholder:text-slate-500 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500 dark:border-zinc-500 dark:bg-zinc-800 dark:text-zinc-100 dark:placeholder:text-zinc-400 dark:focus:border-primary-400 dark:focus:ring-primary-400"
          />
        </div>
        <div className="mt-5 flex items-center justify-end gap-3">
          <Button ref={cancelRef} type="button" variant="secondary" size="sm" onClick={onCancel}>
            {cancelLabel}
          </Button>
          <Button
            type="button"
            variant={variant === "danger" ? "danger" : "primary"}
            size="sm"
            onClick={handleSubmit}
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
