import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { WorkerDetail } from "@/components/workers/WorkerDetail";

export const metadata: Metadata = {
  title: "Worker",
};

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!id) notFound();
  return <WorkerDetail workerId={id} />;
}
