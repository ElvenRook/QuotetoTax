"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Pencil, Trash2, Upload, Search } from "lucide-react";
import { PageHeader, Card, EmptyState, Spinner } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/inputs";
import { Field } from "@/components/ui/Field";
import { clientApi, errorMessage } from "@/lib/client-api";
import { formatPenceAsGBP } from "@/lib/money";
import { cn } from "@/lib/cn";
import { ExpenseFormModal } from "@/components/expenses/ExpenseFormModal";
import { CsvImportModal } from "@/components/expenses/CsvImportModal";

interface TaxQuarter {
  id: string;
  taxYear: number;
  quarter: number;
  startDate: string;
  endDate: string;
  deadline: string;
  status: string;
  _count: { expenses: number };
}

interface HmrcCategory {
  id: string;
  name: string;
  code: string;
}

interface Expense {
  id: string;
  taxQuarterId: string;
  hmrcCategoryId: string;
  date: string;
  description: string;
  amountPence: string;
  receiptPath: string | null;
  hmrcCategory: HmrcCategory;
}

const QUARTER_LABELS = ["Q1", "Q2", "Q3", "Q4"];

export function ExpensesPage() {
  const router = useRouter();
  const [quarters, setQuarters] = useState<TaxQuarter[]>([]);
  const [hmrcCategories, setHmrcCategories] = useState<HmrcCategory[]>([]);
  const [selectedQuarterId, setSelectedQuarterId] = useState<string>("");
  const [expenses, setExpenses] = useState<Expense[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const mountedRef = useRef(true);

  // Filters
  const [filterCategory, setFilterCategory] = useState("");
  const [filterSearch, setFilterSearch] = useState("");

  // Modals
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [showImportModal, setShowImportModal] = useState(false);

  // Load quarters + categories on mount
  const loadData = useCallback(async () => {
    try {
      const [quartersRes, catsRes] = await Promise.all([
        clientApi<{ quarters: TaxQuarter[]; currentYear: number; currentQuarter: number }>("/api/tax-quarters"),
        clientApi<HmrcCategory[]>("/api/hmrc-categories"),
      ]);
      if (!mountedRef.current) return;
      setQuarters(quartersRes.quarters);
      setHmrcCategories(catsRes);
      // Auto-select the CURRENT quarter, or the most recent
      const current = quartersRes.quarters.find((q) => q.status === "CURRENT");
      if (current) {
        setSelectedQuarterId(current.id);
      } else if (quartersRes.quarters.length > 0) {
        setSelectedQuarterId(quartersRes.quarters[0].id);
      }
      setError(null);
    } catch (e) {
      if (mountedRef.current) setError(errorMessage(e, "Failed to load data"));
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    void loadData();
    const onPageshow = () => void loadData();
    window.addEventListener("pageshow", onPageshow);
    return () => {
      mountedRef.current = false;
      window.removeEventListener("pageshow", onPageshow);
    };
  }, [loadData]);

  // Load expenses when quarter changes
  useEffect(() => {
    if (!selectedQuarterId) {
      setExpenses([]);
      return;
    }
    let cancelled = false;
    setExpenses(null);
    clientApi<Expense[]>(`/api/tax-quarters/${selectedQuarterId}/expenses`)
      .then((data) => {
        if (!cancelled) {
          setExpenses(data);
          setError(null);
        }
      })
      .catch((e) => {
        if (!cancelled) setError(errorMessage(e, "Failed to load expenses"));
      });
    return () => {
      cancelled = true;
    };
  }, [selectedQuarterId]);

  const selectedQuarter = useMemo(
    () => quarters.find((q) => q.id === selectedQuarterId),
    [quarters, selectedQuarterId],
  );

  // Filtered expenses
  const filteredExpenses = useMemo(() => {
    if (!expenses) return [];
    return expenses.filter((e) => {
      if (filterCategory && e.hmrcCategoryId !== filterCategory) return false;
      if (filterSearch) {
        const q = filterSearch.toLowerCase();
        if (!e.description.toLowerCase().includes(q) && !e.hmrcCategory.name.toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }, [expenses, filterCategory, filterSearch]);

  const totalPence = useMemo(
    () => filteredExpenses.reduce((sum, e) => sum + Number(e.amountPence), 0),
    [filteredExpenses],
  );

  async function handleDelete(expense: Expense) {
    if (!window.confirm(`Delete "${expense.description}" (${formatPenceAsGBP(Number(expense.amountPence))})?`)) return;
    try {
      await clientApi(`/api/tax-quarters/${selectedQuarterId}/expenses/${expense.id}`, { method: "DELETE" });
      setExpenses((prev) => (prev ?? []).filter((e) => e.id !== expense.id));
    } catch (e) {
      setError(errorMessage(e, "Failed to delete expense"));
    }
  }

  function handleExpenseSaved() {
    setShowAddModal(false);
    setEditingExpense(null);
    // Reload expenses for the current quarter
    if (selectedQuarterId) {
      setExpenses(null);
      clientApi<Expense[]>(`/api/tax-quarters/${selectedQuarterId}/expenses`)
        .then((data) => {
          setExpenses(data);
          setError(null);
        })
        .catch((e) => setError(errorMessage(e, "Failed to reload expenses")));
    }
  }

  if (loading) {
    return (
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Expenses</h1>
        <div className="flex justify-center py-16"><Spinner /></div>
      </div>
    );
  }

  if (quarters.length === 0) {
    return (
      <div>
        <PageHeader
          title="Expenses"
          description="Track business expenses for HMRC MTD quarterly reports."
        />
        <EmptyState
          title="No tax quarters configured"
          description="Go to Settings → Tax quarters to create quarters for the current tax year."
          action={<Button variant="secondary" onClick={() => router.push("/settings")}>Open settings</Button>}
        />
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Expenses"
        description={`${filteredExpenses.length} expense${filteredExpenses.length !== 1 ? "s" : ""} · ${formatPenceAsGBP(totalPence)} total`}
        actions={
          <>
            <Button variant="secondary" icon={<Upload className="size-4" />} onClick={() => setShowImportModal(true)}>
              Import CSV
            </Button>
            <Button icon={<Plus className="size-4" />} onClick={() => setShowAddModal(true)}>
              Add expense
            </Button>
          </>
        }
      />

      {/* Quarter selector + filters */}
      <div className="mt-4 grid gap-3 sm:grid-cols-[auto_1fr_1fr]">
        <Field label="Tax quarter" htmlFor="quarter">
          <Select
            id="quarter"
            value={selectedQuarterId}
            onChange={(e) => setSelectedQuarterId(e.target.value)}
          >
            {quarters.map((q) => (
              <option key={q.id} value={q.id}>
                {q.taxYear - 1}/{String(q.taxYear).slice(-2)} {QUARTER_LABELS[q.quarter - 1]} ({q._count.expenses} expenses)
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Category" htmlFor="filterCat">
          <Select id="filterCat" value={filterCategory} onChange={(e) => setFilterCategory(e.target.value)}>
            <option value="">All categories</option>
            {hmrcCategories.map((cat) => (
              <option key={cat.id} value={cat.id}>{cat.name}</option>
            ))}
          </Select>
        </Field>
        <Field label="Search" htmlFor="filterSearch">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
            <Input
              id="filterSearch"
              placeholder="Filter by description…"
              value={filterSearch}
              onChange={(e) => setFilterSearch(e.target.value)}
              className="pl-9"
            />
          </div>
        </Field>
      </div>

      {/* Quarter info */}
      {selectedQuarter && (
        <div className="mt-3 flex flex-wrap items-center gap-3 text-sm text-slate-500">
          <span>
            {new Date(selectedQuarter.startDate).toLocaleDateString("en-GB", { day: "numeric", month: "short" })} –{" "}
            {new Date(selectedQuarter.endDate).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
          </span>
          <span>·</span>
          <span>Deadline: {new Date(selectedQuarter.deadline).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</span>
          <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", {
            "bg-slate-100 text-slate-700": selectedQuarter.status === "OPEN",
            "bg-blue-100 text-blue-700": selectedQuarter.status === "CURRENT",
            "bg-green-100 text-green-700": selectedQuarter.status === "CLOSED",
            "bg-purple-100 text-purple-700": selectedQuarter.status === "SUBMITTED",
          })}>
            {selectedQuarter.status}
          </span>
        </div>
      )}

      {error && (
        <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
      )}

      {/* Expense list */}
      <div className="mt-4">
        {expenses === null ? (
          <div className="flex justify-center py-12"><Spinner /></div>
        ) : filteredExpenses.length === 0 ? (
          <EmptyState
            title={expenses.length === 0 ? "No expenses yet" : "No matching expenses"}
            description={expenses.length === 0 ? "Add your first expense to start tracking for MTD." : "Try adjusting your filters."}
            action={expenses.length === 0 ? <Button onClick={() => setShowAddModal(true)}>Add expense</Button> : undefined}
          />
        ) : (
          <Card>
            <div className="divide-y divide-slate-100">
              {filteredExpenses.map((expense) => (
                <div key={expense.id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-slate-800">{expense.description}</p>
                    <p className="text-xs text-slate-500">
                      {new Date(expense.date).toLocaleDateString("en-GB")} · {expense.hmrcCategory.name}
                      {expense.receiptPath ? " · 📎" : ""}
                    </p>
                  </div>
                  <p className="whitespace-nowrap text-sm font-medium text-slate-900">
                    {formatPenceAsGBP(Number(expense.amountPence))}
                  </p>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setEditingExpense(expense)}
                      className="flex size-11 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                      aria-label={`Edit ${expense.description}`}
                    >
                      <Pencil className="size-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete(expense)}
                      className="flex size-11 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600"
                      aria-label={`Delete ${expense.description}`}
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        )}
      </div>

      {/* Add/Edit modal */}
      {(showAddModal || editingExpense) && selectedQuarterId && (
        <ExpenseFormModal
          quarterId={selectedQuarterId}
          quarter={selectedQuarter!}
          expense={editingExpense}
          hmrcCategories={hmrcCategories}
          onClose={() => { setShowAddModal(false); setEditingExpense(null); }}
          onSaved={handleExpenseSaved}
        />
      )}

      {/* CSV Import modal */}
      {showImportModal && selectedQuarterId && (
        <CsvImportModal
          quarterId={selectedQuarterId}
          quarter={selectedQuarter!}
          hmrcCategories={hmrcCategories}
          onClose={() => setShowImportModal(false)}
          onSaved={handleExpenseSaved}
        />
      )}
    </div>
  );
}
