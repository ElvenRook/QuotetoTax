import type { Metadata } from "next";
import { NewPoForm } from "@/components/purchase-orders/NewPoForm";

export const metadata: Metadata = { title: "New Purchase Order" };

export default function NewPoPage() {
  return <NewPoForm />;
}
