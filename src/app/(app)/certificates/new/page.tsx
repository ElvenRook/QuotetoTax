import type { Metadata } from "next";
import { NewCertificateForm } from "@/components/certificates/NewCertificateForm";

export const metadata: Metadata = { title: "New Certificate" };

export default function NewCertificatePage() {
  return <NewCertificateForm />;
}
