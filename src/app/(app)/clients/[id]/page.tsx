import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Card, PageHeader } from "@/components/ui/display";
import { ClientForm } from "@/components/clients/ClientForm";
import { requireBusiness } from "@/server/session";
import { getClientForOwner } from "@/server/clients";

export const metadata: Metadata = { title: "Edit client" };

export default async function EditClientPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { session } = await requireBusiness();
  const client = await getClientForOwner(session.user.id, id).catch(() => null);
  if (!client) notFound();

  return (
    <div>
      <PageHeader title="Edit client" description={client.name} />
      <Card className="mt-6 p-5 sm:p-6">
        <ClientForm clientId={client.id} initial={{ name: client.name, companyName: client.companyName ?? "", addressLine1: client.addressLine1 ?? "", addressLine2: client.addressLine2 ?? "", city: client.city ?? "", county: client.county ?? "", postcode: client.postcode ?? "", phone: client.phone ?? "", email: client.email ?? "", notes: client.notes ?? "" }} />
      </Card>
    </div>
  );
}