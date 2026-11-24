"use client";

import { FileText, ReceiptText, Users, Sparkles, Share2, ShieldCheck } from "lucide-react";
import { PageHeader, Card } from "@/components/ui/display";
import { COPYRIGHT_NOTICE } from "@/lib/copyright";

const ARTICLES = [
  {
    id: "getting-started",
    icon: FileText,
    title: "Getting started",
    body: [
      "Create a quotation, send it, and turn it into an invoice when it's accepted. Your dashboard shows what needs attention.",
      "Start from the blue \"New quotation\" button — available everywhere. Add line items, set labour and markup, and the totals are calculated automatically.",
    ],
  },
  {
    id: "quotations",
    icon: FileText,
    title: "Quotations",
    body: [
      "Quotations flow through stages: draft → sent → accepted / rejected / expired. Rejected quotations are kept for 12 months for HMRC, then anonymised automatically.",
      "You can draft a quotation from a short chat description with the AI assistant. AI-drafted documents must be reviewed by you before they can be sent — a warning banner shows until you've reviewed and confirmed each item.",
    ],
  },
  {
    id: "invoices",
    icon: ReceiptText,
    title: "Invoices",
    body: [
      "Invoices are created from the Jobs section - add costs on the job, then invoice it for the final total. You can also invoice an accepted quotation directly, or raise a blank invoice for one-off work. Invoices track part payments and overdue amounts.",
      "UK statutory interest and compensation are calculated automatically on overdue invoices. Chasers respect each client's marketing opt-out.",
      "A paid invoice can't be edited — issue a credit note instead. Sent invoices can be revised (this snapshots the previous version).",
    ],
  },
  {
    id: "clients-calendar",
    icon: Users,
    title: "Clients, jobs & calendar",
    body: [
      "Keep client contact details so you can email or WhatsApp them directly. The calendar and job board help you plan work and remember key dates.",
    ],
  },
  {
    id: "ai",
    icon: Sparkles,
    title: "The AI assistant",
    body: [
      "The assistant can draft quotation content from a plain-language description. It works with any OpenAI-compatible provider (e.g. Groq).",
      "Switch on AI privacy mode in Settings → Data & privacy to run AI entirely on your device — your data never leaves the machine, with reduced draft quality.",
      "Never send AI-drafted content without reviewing it — the app blocks sending until every AI-suggested item is confirmed.",
    ],
  },
  {
    id: "sharing",
    icon: Share2,
    title: "WhatsApp & share links",
    body: [
      "Send a document by email, WhatsApp or a share link. WhatsApp uses the client's phone number and opens a chat with the document ready to send.",
      "Share links are private — a unique unguessable token, valid for 30 days, showing only that document. You can generate a fresh link any time.",
    ],
  },
  {
    id: "gdpr",
    icon: ShieldCheck,
    title: "Your data & GDPR",
    body: [
      "You control your data. Export a client's full record or erase it in Settings → Data & privacy.",
      "Invoices keep client data for 6 years from issue (HMRC). Rejected quotations are anonymised after 12 months. The app never sells or shares your data.",
    ],
  },
] as const;

export function Help() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Help & guides"
        description="Short answers for the things you'll do most."
        icon={<FileText className="size-5" aria-hidden />}
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {ARTICLES.map((a) => (
          <Card key={a.id} className="p-5">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-zinc-100">
              <a.icon className="size-4 text-primary-600" aria-hidden /> {a.title}
            </h2>
            <ul className="mt-3 space-y-2">
              {a.body.map((p, i) => (
                <li key={i} className="text-sm leading-relaxed text-slate-600 dark:text-zinc-400">
                  {p}
                </li>
              ))}
            </ul>
            {a.id === "getting-started" ? (
              <a
                href="/help/getting-started"
                className="mt-4 inline-flex min-h-11 items-center text-sm font-medium text-primary-700 hover:text-primary-800 dark:hover:text-primary-400 dark:text-primary-400"
              >
                Read the full guide →
              </a>
            ) : null}
          </Card>
        ))}
      </div>

      <Card className="p-5">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">Need more help?</h2>
        <p className="mt-1 text-sm text-text-muted">
          For anything else, check the tooltip (the info icon) on the field you&apos;re unsure about, or review the{" "}
          <a href="/terms" className="font-medium text-primary-700 dark:text-primary-400 underline underline-offset-2 hover:text-primary-800 dark:hover:text-primary-400">
            Terms
          </a>
          {", "}
          <a href="/privacy" className="font-medium text-primary-700 dark:text-primary-400 underline underline-offset-2 hover:text-primary-800 dark:hover:text-primary-400">
            Privacy Policy
          </a>
          {", the "}
          <a href="/cookies" className="font-medium text-primary-700 dark:text-primary-400 underline underline-offset-2 hover:text-primary-800 dark:hover:text-primary-400">
            Cookie &amp; Storage Policy
          </a>
          {" and the "}
          <a href="/accessibility" className="font-medium text-primary-700 dark:text-primary-400 underline underline-offset-2 hover:text-primary-800 dark:hover:text-primary-400">
            accessibility statement
          </a>
          .
        </p>
      </Card>

      <p className="pb-2 text-center text-xs text-text-muted">{COPYRIGHT_NOTICE}</p>
    </div>
  );
}