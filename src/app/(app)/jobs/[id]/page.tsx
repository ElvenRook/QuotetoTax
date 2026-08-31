"use client";

import { use } from "react";
import { JobDetailPage } from "@/components/jobs/JobDetailPage";

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <JobDetailPage jobId={id} />;
}
