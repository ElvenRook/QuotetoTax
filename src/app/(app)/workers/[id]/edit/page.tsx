import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/ui/display";
import { WorkerForm } from "@/components/workers/WorkerForm";
import { requireOrgPage } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { getWorker } from "@/server/workers";
import type { WorkerDto } from "@/components/workers/worker-ui";

export const metadata: Metadata = { title: "Edit worker" };

export default async function EditWorkerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const orgCtx = await requireOrgPage();
  authorizeOrg(orgCtx, "worker:update");
  const worker = await getWorker(orgCtx.businessId, id).catch(() => null);
  if (!worker) notFound();

  const formWorker: WorkerDto = worker;

  return (
    <div className="flex flex-col gap-6">
      <Link
        href={`/workers/${id}`}
        className="inline-flex h-11 items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100"
      >
        <ArrowLeft className="size-4" aria-hidden /> Back to worker
      </Link>
      <PageHeader title="Edit worker" description={worker.name} />
      <WorkerForm worker={formWorker} />
    </div>
  );
}
