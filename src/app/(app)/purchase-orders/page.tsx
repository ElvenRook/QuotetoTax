import type { Metadata } from "next";
import { PurchaseOrderList } from "@/components/purchase-orders/PurchaseOrderList";

export const metadata: Metadata = { title: "Purchase Orders" };

export default function PurchaseOrdersPage() {
  return <PurchaseOrderList />;
}
