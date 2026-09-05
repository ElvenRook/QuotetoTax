import type { Metadata } from "next";
import { AssetDetailPage } from "@/components/assets/AssetDetailPage";

export const metadata: Metadata = { title: "Asset" };

export default async function AssetPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <AssetDetailPage assetId={id} />;
}
