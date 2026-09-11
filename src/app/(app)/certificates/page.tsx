import type { Metadata } from "next";
import { CertificatesPage } from "@/components/certificates/CertificatesPage";

export const metadata: Metadata = { title: "Compliance Certificates" };

export default function CertificatesPageWrapper() {
  return <CertificatesPage />;
}
