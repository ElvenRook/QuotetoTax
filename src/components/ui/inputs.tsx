"use client";

import {
  forwardRef,
  useRef,
  useState,
  type InputHTMLAttributes,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import { Eye, EyeOff } from "lucide-react";
import { cn } from "@/lib/cn";
import { useFieldContext } from "@/components/ui/Field";
import { parsePence, parsePercentToBp, bpToPercentString, penceToInputString } from "@/lib/money";

const baseField =
  "w-full rounded-lg border bg-white px-3 py-2.5 text-base min-h-[44px] text-slate-900 " +
  "placeholder:text-slate-500 shadow-sm transition-colors " +
  "border-slate-500 hover:border-slate-600 focus:border-primary-600 focus:outline-none focus:ring-2 focus:ring-primary-600/20 " +
  "disabled:bg-slate-50 disabled:text-slate-400 disabled:cursor-not-allowed " +
  "aria-invalid:border-red-500 aria-invalid:focus:ring-red-500/20 " +
  "dark:bg-zinc-900 dark:text-zinc-100 dark:placeholder:text-zinc-400 " +
  "dark:border-zinc-500 dark:hover:border-zinc-400 dark:focus:border-primary-500 dark:focus:ring-primary-500/20 " +
  "dark:disabled:bg-zinc-800 dark:disabled:text-zinc-600";

/**
 * Merge a control's own id/describedby/invalid with the enclosing Field's
 * (label target, hint id, error id, error state). Explicit props always win.
 */
function useFieldAria({ id, describedBy, invalid }: { id?: string; describedBy?: string; invalid?: boolean } = {}) {
  const field = useFieldContext();
  const ariaDescribedBy = [describedBy, field?.hintId, field?.errorId].filter(Boolean).join(" ");
  return {
    id: id ?? field?.controlId,
    "aria-describedby": ariaDescribedBy || undefined,
    "aria-invalid": invalid || field?.invalid || undefined,
    required: field?.required || undefined,
  };
}

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  invalid?: boolean;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { className, invalid, id, "aria-describedby": describedBy, ...rest },
  ref,
) {
  const field = useFieldAria({ id, describedBy, invalid });
  return <input ref={ref} {...field} className={cn(baseField, className)} {...rest} />;
});

// ---------------------------------------------------------------------------
// Password input with show/hide toggle
// ---------------------------------------------------------------------------

export const PasswordInput = forwardRef<HTMLInputElement, Omit<InputHTMLAttributes<HTMLInputElement>, "type">>(function PasswordInput(
  { className, id, "aria-describedby": describedBy, ...rest },
  ref,
) {
  const [visible, setVisible] = useState(false);
  const field = useFieldAria({ id, describedBy });
  return (
    <div className="relative">
      <input
        ref={ref}
        type={visible ? "text" : "password"}
        className={cn(baseField, "pr-11", className)}
        {...field}
        {...rest}
      />
      <button
        type="button"
        tabIndex={-1}
        aria-label={visible ? "Hide password" : "Show password"}
        className="absolute right-0 top-1/2 flex min-h-11 min-w-11 -translate-y-1/2 items-center justify-center rounded-md text-text-muted hover:text-slate-600 focus:outline-none dark:text-zinc-400 dark:hover:text-zinc-300"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setVisible((v) => !v)}
      >
        {visible ? <EyeOff className="size-4.5" /> : <Eye className="size-4.5" />}
      </button>
    </div>
  );
});

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  invalid?: boolean;
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { className, invalid, rows = 3, id, "aria-describedby": describedBy, ...rest },
  ref,
) {
  const field = useFieldAria({ id, describedBy, invalid });
  return (
    <textarea ref={ref} rows={rows} {...field} className={cn(baseField, "min-h-[44px]", className)} {...rest} />
  );
});

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  invalid?: boolean;
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { className, invalid, children, id, "aria-describedby": describedBy, ...rest },
  ref,
) {
  const field = useFieldAria({ id, describedBy, invalid });
  return (
    <select ref={ref} {...field} className={cn(baseField, "appearance-none", className)} {...rest}>
      {children}
    </select>
  );
});

// ---------------------------------------------------------------------------
// Money & percent inputs — accept loose UK input, normalise on blur.
// ---------------------------------------------------------------------------

export interface MoneyInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange"> {
  valuePence: number | null;
  onChange: (pence: number | null) => void;
  prefix?: string;
}

export const MoneyInput = forwardRef<HTMLInputElement, MoneyInputProps>(function MoneyInput(
  { valuePence, onChange, prefix = "£", className, onBlur, onFocus, id, "aria-describedby": describedBy, ...rest },
  ref,
) {
  const inputRef = useRef<HTMLInputElement>(null);
  const field = useFieldAria({ id, describedBy });

  const display = valuePence === null || valuePence === undefined ? "" : penceToInputString(valuePence);

  return (
    <div
      className={cn("relative", className)}
      onClick={() => inputRef.current?.focus()}
    >
      {prefix ? (
        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-slate-500 dark:text-zinc-400" aria-hidden>
          {prefix}
        </span>
      ) : null}
      <input
        ref={(node) => {
          inputRef.current = node;
          if (typeof ref === "function") ref(node);
          else if (ref) ref.current = node;
        }}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        defaultValue={display}
        onFocus={onFocus}
        onBlur={(e) => {
          const parsed = parsePence(e.target.value);
          onChange(parsed);
          if (parsed !== null) {
            e.target.value = penceToInputString(parsed);
          }
          onBlur?.(e);
        }}
        className={cn(baseField, prefix && "pl-8", className)}
        {...field}
        {...rest}
      />
    </div>
  );
});

export interface PercentInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange"> {
  valueBp: number | null;
  onChange: (bp: number | null) => void;
}

export const PercentInput = forwardRef<HTMLInputElement, PercentInputProps>(function PercentInput(
  { valueBp, onChange, className, onBlur, onFocus, id, "aria-describedby": describedBy, ...rest },
  ref,
) {
  const inputRef = useRef<HTMLInputElement>(null);
  const field = useFieldAria({ id, describedBy });

  const display = valueBp === null || valueBp === undefined ? "" : bpToPercentString(valueBp);

  return (
    <div
      className={cn("relative", className)}
      onClick={() => inputRef.current?.focus()}
    >
      <input
        ref={(node) => {
          inputRef.current = node;
          if (typeof ref === "function") ref(node);
          else if (ref) ref.current = node;
        }}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        defaultValue={display}
        onFocus={onFocus}
        onBlur={(e) => {
          const parsed = parsePercentToBp(e.target.value);
          onChange(parsed);
          if (parsed !== null) {
            e.target.value = bpToPercentString(parsed);
          }
          onBlur?.(e);
        }}
        className={cn(baseField, "pr-7", className)}
        aria-label={rest["aria-label"]}
        {...field}
        {...rest}
      />
      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-slate-500 dark:text-zinc-400" aria-hidden>
        %
      </span>
    </div>
  );
});
