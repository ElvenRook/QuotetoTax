import type { Metadata } from "next";
import { NewSupplierBillForm } from "@/components/supplier-bills/NewSupplierBillForm";

export const metadata: Metadata = { title: "New Supplier Bill" };

export default function NewSupplierBillPage() {
  return <NewSupplierBillForm />;
}
