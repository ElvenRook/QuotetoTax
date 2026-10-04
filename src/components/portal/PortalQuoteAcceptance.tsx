"use client";

import { useRouter } from "next/navigation";
import { ShareAcceptancePanel } from "@/components/share/ShareAcceptancePanel";
import type { PortalQuotationDetail } from "@/server/portal-queries";

type QuoteForAcceptance = Pick<
  PortalQuotationDetail,
  | "id"
  | "status"
  | "customerAcceptedAt"
  | "customerDeclinedAt"
  | "customerDeclineReason"
  | "acceptedByName"
  | "termsAndConditions"
  | "showCancellationNotice"
  | "businessName"
  | "businessEmail"
  | "businessAddress"
>;

/**
 * Portal acceptance actions — wraps the shared ShareAcceptancePanel with
 * session-authed endpoints (portal cookie travels with the fetch) and a
 * router.refresh() so the server-rendered status badge flips after signing
 * or declining.
 */
export function PortalQuoteAcceptance({ quote }: { quote: QuoteForAcceptance }) {
  const router = useRouter();
  return (
    <ShareAcceptancePanel
      documentType="QUOTATION"
      signEndpoint={`/api/portal/quotes/${quote.id}/sign`}
      declineEndpoint={`/api/portal/quotes/${quote.id}/decline`}
      onSuccess={() => router.refresh()}
      status={quote.status}
      customerAcceptedAt={quote.customerAcceptedAt}
      customerDeclinedAt={quote.customerDeclinedAt}
      customerDeclineReason={quote.customerDeclineReason}
      acceptedByName={quote.acceptedByName}
      termsAndConditions={quote.termsAndConditions}
      showCancellationNotice={quote.showCancellationNotice}
      businessName={quote.businessName}
      businessEmail={quote.businessEmail}
      businessAddress={quote.businessAddress}
    />
  );
}
