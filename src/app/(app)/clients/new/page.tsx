import type { Metadata } from "next";
import { Card, PageHeader } from "@/components/ui/display";
import { ClientForm } from "@/components/clients/ClientForm";

export const metadata: Metadata = { title: "New client" };

export default function NewClientPage() {
  return (
    <div>
      <PageHeader title="New client" description="Capture the details once — reuse them on every quotation." />
      <Card className="mt-6 p-5 sm:p-6">
        <ClientForm initial={{ name: "", companyName: "", addressLine1: "", addressLine2: "", city: "", county: "", postcode: "", phone: "", email: "", notes: "" }} />
      </Card>
    </div>
  );
}