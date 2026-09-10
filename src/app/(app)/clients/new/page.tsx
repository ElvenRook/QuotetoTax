import type { Metadata } from "next";
import { Card, PageHeader } from "@/components/ui/display";
import { ClientForm } from "@/components/clients/ClientForm";
import { toFormValues } from "@/lib/client-form-values";
import { requireBusiness } from "@/server/session";
import { listCustomFields } from "@/server/clients";
import { getUserOrgTeams } from "@/server/teams";

export const metadata: Metadata = { title: "New client" };

export default async function NewClientPage() {
  const { session, business } = await requireBusiness();
  const fields = await listCustomFields(business.id);

  // Fetch teams for the user's organization
  let teams: { id: string; name: string }[] = [];
  if (business.organizationId) {
    const orgTeams = await getUserOrgTeams(session.user.id, business.organizationId);
    teams = orgTeams.map((t) => ({ id: t.id, name: t.name }));
  }

  return (
    <div>
      <PageHeader title="New client" description="Capture the details once — reuse them on every quotation." />
      <Card className="mt-6 p-5 sm:p-6">
        <ClientForm
          initial={toFormValues()}
          customFields={fields.map((f) => ({ id: f.id, name: f.name, type: f.type }))}
          teams={teams}
        />
      </Card>
    </div>
  );
}