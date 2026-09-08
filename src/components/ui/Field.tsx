import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { Tooltip } from "@/components/ui/Tooltip";

export function Field({
  label,
  htmlFor,
  error,
  hint,
  optional,
  tooltip,
  children,
  className,
}: {
  label: string;
  htmlFor?: string;
  error?: string;
  hint?: string;
  optional?: boolean;
  /** Renders an info tooltip beside the label. */
  tooltip?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <div className="flex items-center gap-1">
        <label htmlFor={htmlFor} className="text-sm font-medium text-slate-800 dark:text-zinc-200">
          {label}
          {optional && <span className="ml-1 text-xs font-normal text-slate-400 dark:text-zinc-500">(optional)</span>}
        </label>
        {tooltip ? <Tooltip label={tooltip} /> : null}
      </div>
      {children}
      {error ? (
        <p id={htmlFor ? `${htmlFor}-error` : undefined} role="alert" className="text-sm text-red-600">
          {error}
        </p>
      ) : hint ? (
        <p className="text-xs text-slate-500 dark:text-zinc-500">{hint}</p>
      ) : null}
    </div>
  );
}