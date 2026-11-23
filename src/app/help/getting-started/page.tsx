import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, BookOpen } from "lucide-react";
import { requireUser } from "@/server/session";
import { requireOrg, type OrgContext } from "@/server/org";
import { ApiError } from "@/server/errors";
import { getGettingStartedGuide } from "@/server/guide";
import { parseGuideToc } from "@/lib/markdown-slug";
import { PageHeader, Card } from "@/components/ui/display";
import { GuideMarkdown } from "@/components/help/GuideMarkdown";
import { AppShell } from "@/components/layout/AppShell";
import { COPYRIGHT_NOTICE } from "@/lib/copyright";

export const metadata: Metadata = { title: "Getting started" };

/**
 * Resolves the org context without the `(app)` layout's redirect: this route
 * must stay readable from the onboarding welcome step (no business yet).
 * 400/404 (no org/business) → null → pre-business chrome; everything else
 * behaves like requireOrgPage.
 */
async function orgOrNull(): Promise<OrgContext | null> {
  try {
    return await requireOrg();
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) redirect("/auth/signin");
    if (e instanceof ApiError && (e.status === 400 || e.status === 404)) return null;
    throw e;
  }
}

export default async function GettingStartedPage() {
  await requireUser();

  let content: string;
  try {
    content = await getGettingStartedGuide();
  } catch {
    notFound();
  }

  const toc = parseGuideToc(content);
  const org = await orgOrNull();
  // Pre-business (onboarding welcome step) → back to the wizard; otherwise Help.
  const backHref = org ? "/help" : "/onboarding";
  const backLabel = org ? "Back to Help" : "Back to setup";

  const inner = (
    <div className="mx-auto max-w-3xl space-y-6">
      <a
        href={backHref}
        className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100"
      >
        <ArrowLeft className="size-4" aria-hidden /> {backLabel}
      </a>

      <PageHeader
        title="Getting started"
        description="Your simple guide to QuotetoTax — set up, quote, job, invoice, payment."
        icon={<BookOpen className="size-5" aria-hidden />}
      />

      {toc.length > 0 && (
        <Card className="p-4 sm:p-5">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">Contents</h2>
          <ol className="mt-2 grid grid-cols-1 gap-x-6 sm:grid-cols-2">
            {toc.map((entry) => (
              <li key={entry.id}>
                <a
                  href={`#${entry.id}`}
                  className="flex min-h-11 items-center text-sm text-slate-600 hover:text-primary-700 dark:text-zinc-400 dark:hover:text-primary-400"
                >
                  {entry.title}
                </a>
              </li>
            ))}
          </ol>
        </Card>
      )}

      <article>
        <GuideMarkdown content={content} />
      </article>

      <p className="pb-4 text-center text-xs text-text-muted">{COPYRIGHT_NOTICE}</p>
    </div>
  );

  // Signed in with a business → normal app chrome (sidebar + mobile shell).
  if (org) {
    return (
      <AppShell
        businessName={org.business.name}
        uaChanged={org.uaChanged}
        role={org.role}
        customPermissions={org.customPermissions}
      >
        {inner}
      </AppShell>
    );
  }

  // No business yet (welcome step): safe-area-aware minimal chrome, no nav.
  return (
    <div className="min-h-screen supports-[min-height:100dvh]:min-h-dvh bg-slate-50 dark:bg-zinc-950">
      <header className="sticky top-0 z-30 flex min-h-14 items-center border-b border-slate-200 bg-white px-4 pt-[env(safe-area-inset-top)] dark:border-zinc-800 dark:bg-zinc-900">
        <span className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
          QuotetoTax
        </span>
      </header>
      <main className="px-4 py-6 pb-[env(safe-area-inset-bottom)] sm:px-6 sm:py-8">
        {inner}
      </main>
    </div>
  );
}
