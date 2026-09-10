import type { Metadata } from "next";
import { PoDetail } from "@/components/purchase-orders/PoDetail";

export const metadata: Metadata = { title: "Purchase Order" };

export default async function PoDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PoDetail poId={id} />;
}
