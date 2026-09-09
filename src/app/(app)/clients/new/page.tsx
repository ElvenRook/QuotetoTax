import type { Metadata } from "next";
import { Card, PageHeader } from "@/components/ui/display";
import { ClientForm } from "@/components/clients/ClientForm";
import { toFormValues } from "@/lib/client-form-values";
import { requireBusiness } from "@/server/session";
import { listCustomFields } from "@/server/clients";

export const metadata: Metadata = { title: "New client" };

export default async function NewClientPage() {
  const { session: _session, business } = await requireBusiness();
  const fields = await listCustomFields(business.id);
  return (
    <div>
      <PageHeader title="New client" description="Capture the details once — reuse them on every quotation." />
      <Card className="mt-6 p-5 sm:p-6">
        <ClientForm
          initial={toFormValues()}
          customFields={fields.map((f) => ({ id: f.id, name: f.name, type: f.type }))}
        />
      </Card>
    </div>
  );
}