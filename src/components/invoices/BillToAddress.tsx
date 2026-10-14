"use client";

import type { InvoiceDto } from "@/server/invoices";
import type { PickableClient } from "@/components/quote/ClientPicker";

export interface BillTo {
  name: string | null;
  companyName: string | null;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  county: string | null;
  postcode: string | null;
  phone: string | null;
  email: string | null;
}

/** Snapshot wins (immutable, taken at creation from the quotation's client
 *  with the quotation's site-address fallback); the live client record fills
 *  gaps for legacy invoices created before snapshots existed. Mirrors
 *  src/server/pdf.tsx so the screen shows what the PDF prints. */
export function billToFromInvoice(invoice: InvoiceDto): BillTo {
  return {
    name: invoice.billToName ?? invoice.client?.name ?? null,
    companyName: invoice.billToCompanyName ?? invoice.client?.companyName ?? null,
    addressLine1: invoice.billToAddressLine1 ?? invoice.client?.addressLine1 ?? null,
    addressLine2: invoice.billToAddressLine2 ?? invoice.client?.addressLine2 ?? null,
    city: invoice.billToCity ?? invoice.client?.city ?? null,
    county: invoice.billToCounty ?? invoice.client?.county ?? null,
    postcode: invoice.billToPostcode ?? invoice.client?.postcode ?? null,
    phone: invoice.billToPhone ?? invoice.client?.phone ?? null,
    email: invoice.billToEmail ?? invoice.client?.email ?? null,
  };
}

/** Draft preview: the picked client's own address wins (that is what gets
 *  snapshotted on save); the existing snapshot fills any gaps (e.g. the
 *  quotation's site address used at creation). */
export function billToPreview(picked: PickableClient | null, invoice: InvoiceDto): BillTo {
  const base = billToFromInvoice(invoice);
  return {
    name: picked?.name ?? base.name,
    companyName: picked?.companyName ?? base.companyName,
    addressLine1: picked?.addressLine1 ?? base.addressLine1,
    addressLine2: picked?.addressLine2 ?? base.addressLine2,
    city: picked?.city ?? base.city,
    county: picked?.county ?? base.county,
    postcode: picked?.postcode ?? base.postcode,
    phone: picked?.phone ?? base.phone,
    email: picked?.email ?? base.email,
  };
}

export function BillToAddress({ billTo, emptyLabel }: { billTo: BillTo; emptyLabel: string }) {
  const lines = [
    billTo.companyName,
    billTo.name,
    billTo.addressLine1,
    billTo.addressLine2,
    [billTo.city, billTo.county].filter(Boolean).join(", ") || null,
    billTo.postcode,
    billTo.phone,
    billTo.email,
  ].filter((l): l is string => Boolean(l));

  if (lines.length === 0) {
    return <p className="mt-1 text-sm text-slate-500 dark:text-zinc-400">{emptyLabel}</p>;
  }
  return (
    <div className="mt-1 text-sm">
      {lines.map((l, i) => (
        <p key={i} className={i === 0 ? "font-medium text-slate-900" : "text-slate-700 dark:text-zinc-300"}>
          {l}
        </p>
      ))}
    </div>
  );
}
