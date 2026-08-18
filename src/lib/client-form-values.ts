import type { Client } from "@prisma/client";

/**
 * Plain (non-client) mapping between a Prisma Client row and the client form's
 * editable values. Lives outside ClientForm so server components can pre-fill
 * the form without invoking a "use client" module.
 */
export interface ClientFormValues {
  name: string;
  companyName: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  county: string;
  postcode: string;
  phone: string;
  email: string;
  notes: string;
  emailChaserOptOut: boolean;
}

export const emptyClientFormValues: ClientFormValues = {
  name: "",
  companyName: "",
  addressLine1: "",
  addressLine2: "",
  city: "",
  county: "",
  postcode: "",
  phone: "",
  email: "",
  notes: "",
  emailChaserOptOut: false,
};

export function toFormValues(client?: Client): ClientFormValues {
  if (!client) return emptyClientFormValues;
  return {
    name: client.name ?? "",
    companyName: client.companyName ?? "",
    addressLine1: client.addressLine1 ?? "",
    addressLine2: client.addressLine2 ?? "",
    city: client.city ?? "",
    county: client.county ?? "",
    postcode: client.postcode ?? "",
    phone: client.phone ?? "",
    email: client.email ?? "",
    notes: client.notes ?? "",
    emailChaserOptOut: client.emailChaserOptOut ?? false,
  };
}
