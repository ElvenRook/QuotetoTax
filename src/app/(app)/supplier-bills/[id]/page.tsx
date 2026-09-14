import type { Metadata } from "next";
import { SupplierBillDetail } from "@/components/supplier-bills/SupplierBillDetail";

export const metadata: Metadata = { title: "Edit Supplier Bill" };

export default async function SupplierBillDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <SupplierBillDetail billId={id} />;
}
