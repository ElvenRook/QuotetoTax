"use client";

import { createContext, useContext, useId, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { Tooltip } from "@/components/ui/Tooltip";

export interface FieldContextValue {
  /** id the Field's label points at — controls adopt it when they have no explicit id. */
  controlId: string;
  labelId: string;
  hintId?: string;
  errorId?: string;
  /** True when the Field is rendering an error — controls set aria-invalid from this. */
  invalid: boolean;
  /** Field is required — controls set the native `required` attr (implies aria-required). */
  required: boolean;
}

/**
 * Ids/invalid state of the enclosing `<Field>`. Controls (`Input`, `Select`,
 * `MoneyInput`, …) read this so every label ↔ control ↔ error/hint association
 * works without callers wiring ids by hand. Provide `null` to opt a subtree out
 * (composite widgets whose internals must not steal the Field's control id).
 */
export const FieldContext = createContext<FieldContextValue | null>(null);

export function useFieldContext(): FieldContextValue | null {
  return useContext(FieldContext);
}

const labelCls = "text-sm font-medium text-slate-800 dark:text-zinc-200";

export function Field({
  label,
  htmlFor,
  error,
  hint,
  optional,
  required,
  tooltip,
  children,
  className,
  groupLabel = false,
}: {
  label: string;
  htmlFor?: string;
  error?: string;
  hint?: string;
  optional?: boolean;
  /** Marks the field required: native `required` on the control + a shape-based
   *  `*` indicator (shape, not colour alone — screen readers get "required"
   *  from the attribute). */
  required?: boolean;
  /** Renders an info tooltip beside the label. */
  tooltip?: string;
  children: ReactNode;
  className?: string;
  /**
   * Renders the label as a group heading (span + role="group") instead of a
   * `<label for>` — use when children label themselves (e.g. a wrapping
   * `<label>` around a checkbox), so the field isn't double-labelled.
   */
  groupLabel?: boolean;
}) {
  const autoId = useId();
  const controlId = htmlFor ?? autoId;
  const labelId = `${controlId}-label`;
  const hintId = hint ? `${controlId}-hint` : undefined;
  const errorId = error ? `${controlId}-error` : undefined;
  const describedBy = errorId ?? hintId;

  return (
    <FieldContext.Provider
      value={{ controlId, labelId, hintId, errorId, invalid: Boolean(error), required: Boolean(required) }}
    >
      <div className={cn("flex flex-col gap-1.5", className)}>
        <div className="flex items-center gap-1">
          {groupLabel ? (
            <span id={labelId} className={labelCls}>
              {label}
              {optional && <span className="ml-1 text-xs font-normal text-text-muted">(optional)</span>}
              {required && !optional && (
                <span aria-hidden className="ml-0.5 font-normal text-red-600 dark:text-red-400" title="Required">
                  *
                </span>
              )}
            </span>
          ) : (
            <label id={labelId} htmlFor={controlId} className={labelCls}>
              {label}
              {optional && <span className="ml-1 text-xs font-normal text-text-muted">(optional)</span>}
              {required && !optional && (
                <span aria-hidden className="ml-0.5 font-normal text-red-600 dark:text-red-400" title="Required">
                  *
                </span>
              )}
            </label>
          )}
          {tooltip ? <Tooltip label={tooltip} /> : null}
        </div>
        {groupLabel ? (
          <div role="group" aria-labelledby={labelId} aria-describedby={describedBy}>
            {children}
          </div>
        ) : (
          children
        )}
        {error ? (
          <p id={errorId} role="alert" className="text-sm text-red-600 dark:text-red-400">
            {error}
          </p>
        ) : hint ? (
          <p id={hintId} className="text-xs text-text-muted">{hint}</p>
        ) : null}
      </div>
    </FieldContext.Provider>
  );
}
