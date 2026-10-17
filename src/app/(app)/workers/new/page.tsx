import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/display";
import { WorkerForm } from "@/components/workers/WorkerForm";

export const metadata: Metadata = {
  title: "Add worker",
};

export default function Page() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Add worker" description="Record a casual labourer or subcontractor." />
      <WorkerForm />
    </div>
  );
}
