"use client";

import { useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { cn } from "@/lib/cn";
import { useFieldContext } from "@/components/ui/Field";

const baseField =
  "w-full rounded-lg border bg-white px-3 py-2.5 text-base min-h-[44px] text-slate-900 " +
  "placeholder:text-slate-500 shadow-sm transition-colors " +
  "border-slate-500 hover:border-slate-600 focus:border-primary-600 focus:outline-none focus:ring-2 focus:ring-primary-600/20 " +
  "disabled:bg-slate-50 disabled:text-slate-400 disabled:cursor-not-allowed " +
  "aria-invalid:border-red-500 aria-invalid:focus:ring-red-500/20 " +
  "dark:bg-zinc-900 dark:text-zinc-100 dark:placeholder:text-zinc-400 " +
  "dark:border-zinc-500 dark:hover:border-zinc-400 dark:focus:border-primary-500 dark:focus:ring-primary-500/20 " +
  "dark:disabled:bg-zinc-800 dark:disabled:text-zinc-600";

export interface MarkdownEditorProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  rows?: number;
  id?: string;
  className?: string;
  disabled?: boolean;
}

export function MarkdownEditor({
  value,
  onChange,
  placeholder = "Enter markdown text...",
  rows = 6,
  id,
  className,
  disabled = false,
}: MarkdownEditorProps) {
  const [isPreview, setIsPreview] = useState(false);
  const field = useFieldContext();
  const controlId = id ?? field?.controlId;
  const ariaDescribedBy = [field?.hintId, field?.errorId].filter(Boolean).join(" ") || undefined;

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setIsPreview(false)}
          className={cn(
            "px-3 py-1.5 text-sm font-medium rounded-md transition-colors",
            !isPreview
              ? "bg-primary-600 text-white"
              : "bg-slate-100 text-slate-600 hover:bg-slate-200"
          )}
        >
          Edit
        </button>
        <button
          type="button"
          onClick={() => setIsPreview(true)}
          className={cn(
            "px-3 py-1.5 text-sm font-medium rounded-md transition-colors",
            isPreview
              ? "bg-primary-600 text-white"
              : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-700"
          )}
        >
          Preview
        </button>
        <span className="ml-auto text-xs text-text-muted">Markdown supported</span>
      </div>

      {isPreview ? (
        <div
          className={cn(
            baseField,
            "prose prose-sm max-w-none min-h-[44px] bg-slate-50 dark:bg-zinc-800 dark:text-zinc-300 dark:prose-invert",
            "[&_p]:mt-0 [&_p]:mb-2 [&_ul]:mt-0 [&_ul]:mb-2 [&_ol]:mt-0 [&_ol]:mb-2 [&_li]:mt-0 [&_li]:mb-0.5"
          )}
        >
          {value ? (
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{value}</ReactMarkdown>
          ) : (
            <span className="text-slate-500 dark:text-zinc-400 italic">Nothing to preview</span>
          )}
        </div>
      ) : (
        <textarea
          id={controlId}
          rows={rows}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          disabled={disabled}
          aria-describedby={ariaDescribedBy}
          aria-invalid={field?.invalid || undefined}
          className={cn(baseField, "font-mono text-sm")}
        />
      )}
    </div>
  );
}
