"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { Command } from "cmdk";
import {
  LayoutDashboard,
  FileText,
  ReceiptText,
  CreditCard,
  RefreshCw,
  CalendarDays,
  Wallet,
  FileSpreadsheet,
  FileImage,
  Car,
  Briefcase,
  Package,
  Landmark,
  Calculator,
  ClipboardList,
  Users,
  CircleHelp,
  BookOpen,
  Settings,
  Plus,
  Sun,
  Moon,
  Monitor,
  LogOut,
  Search,
} from "lucide-react";
import { signOut } from "@/lib/auth-client";

interface CommandItem {
  id: string;
  label: string;
  category: string;
  icon: React.ReactNode;
  action: () => void;
  keywords?: string[];
  shortcut?: string;
  hint?: string;
}

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const router = useRouter();
  const { setTheme } = useTheme();

  const navigate = useCallback(
    (href: string) => {
      setOpen(false);
      router.push(href);
    },
    [router],
  );

  const runAction = useCallback((action: () => void) => {
    setOpen(false);
    action();
  }, []);

  // Toggle on Cmd+K / Ctrl+K
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((prev) => !prev);
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, []);

  const items: CommandItem[] = [
    // Navigation
    { id: "nav-dashboard", label: "Dashboard", category: "Navigation", icon: <LayoutDashboard className="size-4" />, action: () => navigate("/dashboard"), keywords: ["home", "overview"] },
    { id: "nav-quotations", label: "Quotations", category: "Navigation", icon: <FileText className="size-4" />, action: () => navigate("/quotations"), keywords: ["quotes", "estimates"] },
    { id: "nav-invoices", label: "Invoices", category: "Navigation", icon: <ReceiptText className="size-4" />, action: () => navigate("/invoices"), keywords: ["billing", "payments"] },
    { id: "nav-credit-notes", label: "Credit Notes", category: "Navigation", icon: <CreditCard className="size-4" />, action: () => navigate("/credit-notes"), keywords: ["credits", "refunds"] },
    { id: "nav-recurring", label: "Recurring Invoices", category: "Navigation", icon: <RefreshCw className="size-4" />, action: () => navigate("/recurring-invoices"), keywords: ["subscriptions", "repeating"] },
    { id: "nav-calendar", label: "Calendar", category: "Navigation", icon: <CalendarDays className="size-4" />, action: () => navigate("/calendar"), keywords: ["schedule", "events", "jobs"] },
    { id: "nav-expenses", label: "Expenses", category: "Navigation", icon: <Wallet className="size-4" />, action: () => navigate("/expenses"), keywords: ["costs", "spending"] },
    { id: "nav-bank-imports", label: "Bank Imports", category: "Navigation", icon: <FileSpreadsheet className="size-4" />, action: () => navigate("/bank-imports"), keywords: ["banking", "transactions", "CSV"] },
    { id: "nav-receipts", label: "Receipts", category: "Navigation", icon: <FileImage className="size-4" />, action: () => navigate("/receipts"), keywords: ["photos", "scans"] },
    { id: "nav-mileage", label: "Mileage", category: "Navigation", icon: <Car className="size-4" />, action: () => navigate("/mileage"), keywords: ["travel", "fuel", "expenses"] },
    { id: "nav-jobs", label: "Jobs", category: "Navigation", icon: <Briefcase className="size-4" />, action: () => navigate("/jobs"), keywords: ["projects", "work"] },
    { id: "nav-assets", label: "Assets", category: "Navigation", icon: <Package className="size-4" />, action: () => navigate("/assets"), keywords: ["equipment", "register"] },
    { id: "nav-cis", label: "CIS", category: "Navigation", icon: <Landmark className="size-4" />, action: () => navigate("/cis"), keywords: ["construction", "scheme"] },
    { id: "nav-vat", label: "VAT", category: "Navigation", icon: <Calculator className="size-4" />, action: () => navigate("/vat"), keywords: ["tax", "return"] },
    { id: "nav-self-assessment", label: "Self Assessment", category: "Navigation", icon: <ClipboardList className="size-4" />, action: () => navigate("/self-assessment"), keywords: ["tax", "hmrc", "return"] },
    { id: "nav-clients", label: "Clients", category: "Navigation", icon: <Users className="size-4" />, action: () => navigate("/clients"), keywords: ["customers", "contacts"] },
    { id: "nav-help", label: "Help & Guides", category: "Navigation", icon: <CircleHelp className="size-4" />, action: () => navigate("/help"), keywords: ["support", "docs"] },
    { id: "nav-getting-started", label: "Getting Started Guide", category: "Navigation", icon: <BookOpen className="size-4" />, action: () => navigate("/help/getting-started"), keywords: ["guide", "onboarding", "tutorial", "help", "docs", "new"] },
    { id: "nav-settings", label: "Settings", category: "Navigation", icon: <Settings className="size-4" />, action: () => navigate("/settings"), keywords: ["config", "preferences"] },

    // Quick Actions
    { id: "action-new-quote", label: "New Quotation", category: "Quick Actions", icon: <Plus className="size-4" />, action: () => navigate("/quotations/new"), keywords: ["create", "draft"], shortcut: "N Q" },
    { id: "action-new-invoice", label: "New Invoice", category: "Quick Actions", icon: <Plus className="size-4" />, action: () => navigate("/invoices/new"), keywords: ["create", "bill", "job", "costs"], shortcut: "N I", hint: "From a job - your true total" },
    { id: "action-new-client", label: "New Client", category: "Quick Actions", icon: <Plus className="size-4" />, action: () => navigate("/clients/new"), keywords: ["create", "add", "customer"] },
    { id: "action-new-credit-note", label: "New Credit Note", category: "Quick Actions", icon: <Plus className="size-4" />, action: () => navigate("/credit-notes/new"), keywords: ["create", "credit", "refund"] },

    // Theme
    { id: "theme-light", label: "Light Mode", category: "Theme", icon: <Sun className="size-4" />, action: () => setTheme("light"), keywords: ["day", "bright"] },
    { id: "theme-dark", label: "Dark Mode", category: "Theme", icon: <Moon className="size-4" />, action: () => setTheme("dark"), keywords: ["night", "dim"] },
    { id: "theme-system", label: "System Theme", category: "Theme", icon: <Monitor className="size-4" />, action: () => setTheme("system"), keywords: ["auto", "os"] },

    // Account
    { id: "account-signout", label: "Sign Out", category: "Account", icon: <LogOut className="size-4" />, action: () => { signOut(); router.push("/auth/signin"); }, keywords: ["logout", "exit"] },
  ];

  const filtered = search
    ? items.filter((item) => {
        const text = `${item.label} ${item.category} ${item.keywords?.join(" ")}`.toLowerCase();
        const query = search.toLowerCase();
        // Simple fuzzy: every character in query appears in order in text
        let lastIdx = -1;
        for (const ch of query) {
          const idx = text.indexOf(ch, lastIdx + 1);
          if (idx === -1) return false;
          lastIdx = idx;
        }
        return true;
      })
    : items;

  // Group by category
  const grouped = filtered.reduce(
    (acc, item) => {
      (acc[item.category] ??= []).push(item);
      return acc;
    },
    {} as Record<string, CommandItem[]>,
  );

  return (
    <Command.Dialog
      open={open}
      onOpenChange={setOpen}
      label="Command palette"
      className="fixed inset-0 z-50"
      overlayClassName="fixed inset-0 bg-black/50 dark:bg-black/60"
    >
      <div className="mx-auto mt-[15vh] max-w-lg overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-zinc-700 dark:bg-zinc-900">
        <div className="flex items-center gap-3 border-b border-slate-200 px-4 dark:border-zinc-700">
          <Search className="size-4 shrink-0 text-slate-400 dark:text-zinc-500" aria-hidden />
          <Command.Input
            value={search}
            onValueChange={setSearch}
            placeholder="Search pages and actions..."
            className="h-12 flex-1 bg-transparent text-sm text-slate-900 outline-none placeholder:text-slate-400 dark:text-zinc-100 dark:placeholder:text-zinc-500"
          />
          <kbd className="hidden rounded border border-slate-200 px-1.5 py-0.5 text-[10px] font-medium text-slate-400 dark:border-zinc-700 dark:text-zinc-500 sm:inline">
            ESC
          </kbd>
        </div>

        <Command.List className="max-h-[60vh] overflow-y-auto p-2">
          <Command.Empty className="py-6 text-center text-sm text-slate-500 dark:text-zinc-500">
            No results found.
          </Command.Empty>

          {!search && (
            <Command.Group heading="Tip" className="mb-1">
              <Command.Item value="tip" disabled className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-slate-500 dark:text-zinc-500" onSelect={() => {}}>
                Press <kbd className="mx-0.5 rounded border border-slate-200 px-1 py-0.5 text-[10px] font-medium dark:border-zinc-700">Ctrl+K</kbd> anywhere to open this palette
              </Command.Item>
            </Command.Group>
          )}

          {Object.entries(grouped).map(([category, catItems]) => (
            <Command.Group key={category} heading={category} className="mb-1">
              {catItems.map((item) => (
                <Command.Item
                  key={item.id}
                  value={item.id}
                  keywords={[item.label, item.category, ...(item.keywords ?? [])]}
                  className="flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-slate-700 transition-colors data-[selected=true]:bg-slate-100 data-[selected=true]:text-slate-900 dark:text-zinc-300 dark:data-[selected=true]:bg-zinc-800 dark:data-[selected=true]:text-zinc-100"
                  onSelect={() => runAction(item.action)}
                >
                  <span className="text-slate-400 dark:text-zinc-500">{item.icon}</span>
                  <span className="flex-1">
                    {item.label}
                    {item.hint ? (
                      <span className="block text-xs text-slate-400 dark:text-zinc-500">{item.hint}</span>
                    ) : null}
                  </span>
                  {item.shortcut && (
                    <kbd className="hidden rounded border border-slate-200 px-1.5 py-0.5 text-[10px] font-medium text-slate-400 dark:border-zinc-700 dark:text-zinc-500 sm:inline">
                      {item.shortcut}
                    </kbd>
                  )}
                </Command.Item>
              ))}
            </Command.Group>
          ))}
        </Command.List>
      </div>
    </Command.Dialog>
  );
}
