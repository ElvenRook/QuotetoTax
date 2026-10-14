"use client";

import Link from "next/link";
import { ArrowLeft, Package } from "lucide-react";
import { PageHeader } from "@/components/ui/display";
import { AssetForm } from "@/components/assets/AssetForm";

export default function NewAssetPage() {
  return (
    <div>
      <Link href="/assets" className="mb-3 inline-flex items-center gap-1 text-sm text-primary-700 dark:text-primary-400 hover:text-primary-800 dark:hover:text-primary-400">
        <ArrowLeft className="size-4" /> Back to assets
      </Link>
      <PageHeader title="New asset" icon={<Package className="size-5" />} />
      <div className="mt-4">
        <AssetForm mode="create" />
      </div>
    </div>
  );
}
