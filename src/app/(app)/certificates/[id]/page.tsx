import type { Metadata } from "next";
import { CertificateDetailPage } from "@/components/certificates/CertificateDetailPage";

export const metadata: Metadata = { title: "Certificate" };

export default function CertificateDetailPageWrapper({ params }: { params: Promise<{ id: string }> }) {
  return <CertificateDetailPage params={params} />;
}
