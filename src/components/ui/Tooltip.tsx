"use client";

import { useId, type ReactNode } from "react";
import { Info } from "lucide-react";
import { cn } from "@/lib/cn";

const TIP_CLASSES = cn(
  "pointer-events-none absolute z-30 w-56 rounded-lg bg-slate-900 px-3 py-2 text-xs leading-relaxed text-white shadow-lg opacity-0 transition-opacity",
  "group-hover/tip:opacity-100 group-focus-within/tip:opacity-100",
);

const ALIGN_CLASSES = {
  start: "left-0",
  center: "left-1/2 -translate-x-1/2",
  end: "right-0",
} as const;

export type TooltipAlign = keyof typeof ALIGN_CLASSES;

/**
 * Accessible inline tooltip. The trigger is a 44px button (WCAG 2.5.5) that
 * shows a labelled panel on hover and on keyboard focus. Pure CSS — no state,
 * SSR-safe, Escape/focus-out hide it naturally (focus is the only "open").
 */
export function Tooltip({
  label,
  side = "top",
  align = "center",
  className,
}: {
  /** Tooltip text — also the accessible name via aria-describedby. */
  label: string;
  side?: "top" | "bottom";
  /** Horizontal anchor. `start`/`end` keep the panel inside narrow viewports. */
  align?: TooltipAlign;
  className?: string;
}) {
  const tipId = useId();
  return (
    <span className={cn("group/tip relative inline-flex", className)}>
      <button
        type="button"
        aria-describedby={tipId}
        aria-label="More information"
        className="flex size-11 shrink-0 items-center justify-center rounded-lg text-slate-500 dark:text-zinc-400 hover:bg-slate-100 hover:text-slate-600 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary-600"
      >
        <Info className="size-4" aria-hidden />
      </button>
      <span
        id={tipId}
        role="tooltip"
        className={cn(
          TIP_CLASSES,
          ALIGN_CLASSES[align],
          side === "top" ? "bottom-full mb-1.5" : "top-full mt-1.5",
        )}
      >
        {label}
      </span>
    </span>
  );
}

/**
 * Styled tooltip wrapper for any element (typically a button). Uses the same
 * dark popover CSS as `Tooltip` but wraps arbitrary children instead of
 * rendering an info icon. Hover or keyboard-focus the children to reveal.
 */
export function ButtonTooltip({
  label,
  side = "top",
  align = "center",
  className,
  children,
}: {
  label: string;
  side?: "top" | "bottom";
  align?: TooltipAlign;
  className?: string;
  children: ReactNode;
}) {
  const tipId = useId();
  return (
    <span
      className={cn("group/tip relative inline-flex", className)}
      aria-describedby={tipId}
    >
      {children}
      <span
        id={tipId}
        role="tooltip"
        className={cn(
          TIP_CLASSES,
          ALIGN_CLASSES[align],
          side === "top" ? "bottom-full mb-1.5" : "top-full mt-1.5",
        )}
      >
        {label}
      </span>
    </span>
  );
}