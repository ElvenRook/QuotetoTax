import type { Metadata } from "next";
import { Card } from "@/components/ui/display";
import { ClientList } from "@/components/clients/ClientList";

export const metadata: Metadata = { title: "Clients" };

export default function ClientsPage() {
  return <ClientList />;
}