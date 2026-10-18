"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Plus, Trash2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Input } from "@/components/ui/inputs";

export interface ChecklistDraftItem {
  title: string;
}

export interface ChecklistDraft {
  name: string;
  items: ChecklistDraftItem[];
}

/**
 * AI checklist draft preview — nothing is spawned until the user confirms.
 * Items and the name are editable (AI content always needs owner review).
 */
export function ChecklistDraftDialog({
  draft,
  saving,
  onAdd,
  onCancel,
}: {
  draft: ChecklistDraft;
  saving: boolean;
  onAdd: (name: string, items: ChecklistDraftItem[]) => void;
  onCancel: () => void;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const [name, setName] = useState(draft.name);
  const [items, setItems] = useState<ChecklistDraftItem[]>(
    draft.items.map((i) => ({ title: i.title })),
  );

  useEffect(() => {
    previousFocus.current = document.activeElement as HTMLElement;
    return () => previousFocus.current?.focus();
  }, []);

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

  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Tab") return;
      const focusable = panel.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey) {
        if (document.activeElement === first) {
          e.preventDefault();
          last.focus();
        }
      } else if (document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const canAdd =
    !saving && name.trim().length > 0 && items.some((i) => i.title.trim().length > 0);

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4 animate-in fade-in dark:bg-black/60"
      onClick={onCancel}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="checklist-draft-title"
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl animate-in zoom-in-95 duration-150 sm:rounded-xl dark:bg-zinc-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2">
          <Sparkles className="size-4 text-violet-500" aria-hidden />
          <h2 id="checklist-draft-title" className="text-base font-semibold text-slate-900 dark:text-zinc-100">
            AI checklist draft
          </h2>
        </div>
        <p className="mt-1 text-sm text-slate-600 dark:text-zinc-400">
          Review and edit before adding — nothing is saved until you confirm.
        </p>

        <div className="mt-4 space-y-3">
          <Field label="Checklist name" htmlFor="ai-checklist-name">
            <Input
              id="ai-checklist-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={120}
              required
            />
          </Field>

          <div>
            <p className="text-sm font-medium text-slate-700 dark:text-zinc-300">
              Items ({items.filter((i) => i.title.trim()).length})
            </p>
            <ul className="mt-2 space-y-2">
              {items.map((item, idx) => (
                <li key={idx} className="flex items-center gap-1">
                  <Input
                    aria-label={`Checklist item ${idx + 1}`}
                    value={item.title}
                    maxLength={200}
                    onChange={(e) =>
                      setItems((prev) =>
                        prev.map((p, i) => (i === idx ? { ...p, title: e.target.value } : p)),
                      )
                    }
                  />
                  <button
                    type="button"
                    onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                    className="flex size-11 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-600 dark:text-zinc-400"
                    aria-label={`Remove item ${idx + 1}`}
                  >
                    <Trash2 className="size-4" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              icon={<Plus className="size-4" />}
              className="mt-2"
              onClick={() => setItems((prev) => [...prev, { title: "" }])}
            >
              Add item
            </Button>
          </div>
        </div>

        <div className="mt-5 flex items-center justify-end gap-3">
          <Button type="button" variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="primary"
            loading={saving}
            loadingLabel="Adding…"
            disabled={!canAdd}
            onClick={() =>
              onAdd(
                name.trim(),
                items.map((i) => ({ title: i.title.trim() })).filter((i) => i.title),
              )
            }
          >
            Add {items.filter((i) => i.title.trim()).length} tasks
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
