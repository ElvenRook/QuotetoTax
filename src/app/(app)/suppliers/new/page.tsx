import type { Metadata } from "next";
import { NewSupplierForm } from "@/components/suppliers/NewSupplierForm";

export const metadata: Metadata = { title: "New Supplier" };

export default function NewSupplierPage() {
  return <NewSupplierForm />;
}
