import type { Metadata } from "next";
import { SupplierBillList } from "@/components/supplier-bills/SupplierBillList";

export const metadata: Metadata = { title: "Supplier Bills" };

export default function SupplierBillsPage() {
  return <SupplierBillList />;
}
