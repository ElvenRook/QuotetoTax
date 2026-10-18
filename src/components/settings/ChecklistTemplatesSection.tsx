"use client";

import { useState } from "react";
import { Plus, Trash2, Pencil } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Input, Select } from "@/components/ui/inputs";
import { cn } from "@/lib/cn";
import { TRADES } from "@/lib/spec";
import {
  MAX_CHECKLIST_NAME,
  MAX_CHECKLIST_TEMPLATES,
  MAX_TEMPLATE_ITEMS,
  newTemplateId,
  parseChecklistTemplates,
  type ChecklistTemplate,
} from "@/lib/checklist-templates";

const TRADE_OPTIONS = [{ value: "", label: "All trades" }, ...TRADES.map((t) => ({ value: t.value, label: t.label }))];

/**
 * Settings → Job checklists: reusable per-business checklist templates.
 * Saved as checklistTemplatesJson on BusinessSettings (same pattern as
 * reminderConfigJson); the built-in snag list is always available on jobs.
 */
export function ChecklistTemplatesSection({
  checklistTemplatesJson,
  onChange,
}: {
  checklistTemplatesJson: string;
  onChange: (json: string) => void;
}) {
  const [templates, setTemplates] = useState<ChecklistTemplate[]>(() =>
    parseChecklistTemplates(checklistTemplatesJson),
  );
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function persist(next: ChecklistTemplate[]) {
    setTemplates(next);
    setError(null);
    onChange(JSON.stringify(next));
  }

  function addTemplate() {
    if (templates.length >= MAX_CHECKLIST_TEMPLATES) {
      setError(`You can save up to ${MAX_CHECKLIST_TEMPLATES} templates.`);
      return;
    }
    const t: ChecklistTemplate = {
      id: newTemplateId(),
      name: "",
      tradeType: null,
      items: [],
    };
    persist([...templates, t]);
    setExpandedId(t.id);
  }

  function updateTemplate(id: string, patch: Partial<ChecklistTemplate>) {
    persist(templates.map((t) => (t.id === id ? { ...t, ...patch } : t)));
  }

  function removeTemplate(id: string) {
    persist(templates.filter((t) => t.id !== id));
    if (expandedId === id) setExpandedId(null);
  }

  function addItem(templateId: string) {
    const template = templates.find((t) => t.id === templateId);
    if (!template) return;
    if (template.items.length >= MAX_TEMPLATE_ITEMS) {
      setError(`Each template can hold up to ${MAX_TEMPLATE_ITEMS} items.`);
      return;
    }
    updateTemplate(templateId, { items: [...template.items, { title: "" }] });
  }

  function updateItem(templateId: string, index: number, title: string) {
    const template = templates.find((t) => t.id === templateId);
    if (!template) return;
    updateTemplate(templateId, {
      items: template.items.map((it, i) => (i === index ? { ...it, title } : it)),
    });
  }

  function removeItem(templateId: string, index: number) {
    const template = templates.find((t) => t.id === templateId);
    if (!template) return;
    updateTemplate(templateId, { items: template.items.filter((_, i) => i !== index) });
  }

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-sm font-semibold text-slate-800 dark:text-zinc-200">Job checklists</h3>
        <p className="mt-1 text-sm text-slate-500 dark:text-zinc-400">
          Save reusable checklists per trade, then spawn them onto any job from the job task card.
          A built-in snag list is always available. Up to {MAX_CHECKLIST_TEMPLATES} templates,
          {" "}{MAX_TEMPLATE_ITEMS} items each.
        </p>
      </div>

      {templates.length === 0 && (
        <p className="text-sm text-slate-500 dark:text-zinc-400">
          No templates yet. Add one for your most common job, e.g. a boiler service or bathroom refit.
        </p>
      )}

      <ul className="space-y-3">
        {templates.map((t) => {
          const expanded = expandedId === t.id;
          const valid = t.name.trim().length > 0 && t.items.some((i) => i.title.trim());
          return (
            <li
              key={t.id}
              className={cn(
                "rounded-lg border p-3 dark:border-zinc-700",
                expanded ? "border-slate-300 dark:border-zinc-600" : "border-slate-200",
              )}
            >
              <div className="flex flex-wrap items-end gap-2">
                <div className="min-w-0 flex-1 basis-48">
                  <Field label="Template name" htmlFor={`tmpl-name-${t.id}`}>
                    <Input
                      id={`tmpl-name-${t.id}`}
                      value={t.name}
                      maxLength={MAX_CHECKLIST_NAME}
                      placeholder="e.g. Boiler annual service"
                      onChange={(e) => updateTemplate(t.id, { name: e.target.value })}
                    />
                  </Field>
                </div>
                <div className="basis-40">
                  <Field label="Trade" htmlFor={`tmpl-trade-${t.id}`}>
                    <Select
                      id={`tmpl-trade-${t.id}`}
                      value={t.tradeType ?? ""}
                      onChange={(e) => updateTemplate(t.id, { tradeType: e.target.value || null })}
                    >
                      {TRADE_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>{o.label}</option>
                      ))}
                    </Select>
                  </Field>
                </div>
                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    icon={<Pencil className="size-4" />}
                    aria-expanded={expanded}
                    onClick={() => setExpandedId(expanded ? null : t.id)}
                  >
                    {expanded ? "Close" : "Edit"}<span className="sr-only"> {t.name || "template"}</span>
                  </Button>
                  <button
                    type="button"
                    onClick={() => removeTemplate(t.id)}
                    className="flex size-11 items-center justify-center rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-600 dark:text-zinc-400"
                    aria-label={`Delete template ${t.name || "unnamed"}`}
                  >
                    <Trash2 className="size-4" aria-hidden />
                  </button>
                </div>
              </div>

              {!expanded && (
                <p className="mt-2 text-xs text-slate-500 dark:text-zinc-400">
                  {t.items.filter((i) => i.title.trim()).length} item{t.items.filter((i) => i.title.trim()).length === 1 ? "" : "s"}
                  {!valid ? " · needs a name and at least one item" : ""}
                </p>
              )}

              {expanded && (
                <div className="mt-3 space-y-2">
                  <p className="text-sm font-medium text-slate-700 dark:text-zinc-300">
                    Checklist items ({t.items.length})
                  </p>
                  <ul className="space-y-2">
                    {t.items.map((item, idx) => (
                      <li key={idx} className="flex items-center gap-1">
                        <Input
                          aria-label={`Item ${idx + 1} for ${t.name || "template"}`}
                          value={item.title}
                          maxLength={200}
                          placeholder="e.g. Check system pressure and top up if low"
                          onChange={(e) => updateItem(t.id, idx, e.target.value)}
                        />
                        <button
                          type="button"
                          onClick={() => removeItem(t.id, idx)}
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
                    disabled={t.items.length >= MAX_TEMPLATE_ITEMS}
                    onClick={() => addItem(t.id)}
                  >
                    Add item
                  </Button>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}

      <Button
        type="button"
        variant="secondary"
        icon={<Plus className="size-4" />}
        disabled={templates.length >= MAX_CHECKLIST_TEMPLATES}
        onClick={addTemplate}
      >
        Add template
      </Button>
    </div>
  );
}
