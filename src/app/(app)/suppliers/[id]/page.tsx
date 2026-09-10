import type { Metadata } from "next";
import { SupplierDetail } from "@/components/suppliers/SupplierDetail";

export const metadata: Metadata = { title: "Edit Supplier" };

export default async function SupplierDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <SupplierDetail supplierId={id} />;
}
