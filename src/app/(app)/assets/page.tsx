import type { Metadata } from "next";
import { AssetRegisterPage } from "@/components/assets/AssetRegisterPage";

export const metadata: Metadata = { title: "Assets" };

export default function AssetsPage() {
  return <AssetRegisterPage />;
}
