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
  mobile: string;
  email: string;
  website: string;
  vatNumber: string;
  notes: string;
  emailChaserOptOut: boolean;
  smsChaserOptOut: boolean;
  portalEnabled: boolean;
  /** Custom field values keyed by ClientCustomField id. */
  customValues: Record<string, string>;
  /** Team IDs this client is assigned to. */
  teamIds: string[];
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
  mobile: "",
  email: "",
  website: "",
  vatNumber: "",
  notes: "",
  emailChaserOptOut: false,
  smsChaserOptOut: false,
  portalEnabled: false,
  customValues: {},
  teamIds: [],
};

export function toFormValues(client?: Client & { clientTeams?: { teamId: string }[] }): ClientFormValues {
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
    mobile: client.mobile ?? "",
    email: client.email ?? "",
    website: client.website ?? "",
    vatNumber: client.vatNumber ?? "",
    notes: client.notes ?? "",
    emailChaserOptOut: client.emailChaserOptOut ?? false,
    smsChaserOptOut: client.smsChaserOptOut ?? false,
    portalEnabled: client.portalEnabled ?? false,
    customValues: (client.customValues as Record<string, string> | null) ?? {},
    teamIds: client.clientTeams?.map((ct) => ct.teamId) ?? [],
  };
}