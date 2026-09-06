"use client";

import { Input } from "@/components/ui/inputs";
import { Field } from "@/components/ui/Field";
import { LogoUploader } from "@/components/settings/LogoUploader";

export function ProfileSection({ profile, setP }: { profile: Record<string, string>; setP: (k: string, v: string) => void }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <LogoUploader />
      <Field label="Business name" htmlFor="name" className="sm:col-span-2">
        <Input id="name" required autoComplete="organization" value={profile.name ?? ""} onChange={(e) => setP("name", e.target.value)} />
      </Field>
      <Field label="Contact name" htmlFor="contactName" optional>
        <Input id="contactName" autoComplete="name" value={profile.contactName ?? ""} onChange={(e) => setP("contactName", e.target.value)} />
      </Field>
      <Field label="Phone" htmlFor="phone" optional>
        <Input id="phone" type="tel" autoComplete="tel" value={profile.phone ?? ""} onChange={(e) => setP("phone", e.target.value)} />
      </Field>
      <Field label="Email" htmlFor="email" optional className="sm:col-span-2">
        <Input id="email" type="email" autoComplete="email" value={profile.email ?? ""} onChange={(e) => setP("email", e.target.value)} />
      </Field>
      <Field label="Website" htmlFor="website" optional className="sm:col-span-2">
        <Input id="website" type="url" autoComplete="url" value={profile.website ?? ""} onChange={(e) => setP("website", e.target.value)} placeholder="https://…" />
      </Field>
      <Field label="Address line 1" htmlFor="a1" optional className="sm:col-span-2">
        <Input id="a1" autoComplete="address-line1" value={profile.addressLine1 ?? ""} onChange={(e) => setP("addressLine1", e.target.value)} />
      </Field>
      <Field label="Address line 2" htmlFor="a2" optional className="sm:col-span-2">
        <Input id="a2" autoComplete="address-line2" value={profile.addressLine2 ?? ""} onChange={(e) => setP("addressLine2", e.target.value)} />
      </Field>
      <Field label="City" htmlFor="city" optional>
        <Input id="city" autoComplete="address-level2" value={profile.city ?? ""} onChange={(e) => setP("city", e.target.value)} />
      </Field>
      <Field label="County" htmlFor="county" optional>
        <Input id="county" value={profile.county ?? ""} onChange={(e) => setP("county", e.target.value)} />
      </Field>
      <Field label="Postcode" htmlFor="postcode" optional>
        <Input id="postcode" autoComplete="postal-code" value={profile.postcode ?? ""} onChange={(e) => setP("postcode", e.target.value)} />
      </Field>
      <Field label="Company / registration number" htmlFor="regno" optional hint="e.g. Companies House number">
        <Input id="regno" value={profile.registrationNo ?? ""} onChange={(e) => setP("registrationNo", e.target.value)} />
      </Field>
      <Field label="VAT registration number" htmlFor="vat" optional className="sm:col-span-2">
        <Input id="vat" value={profile.vatNumber ?? ""} onChange={(e) => setP("vatNumber", e.target.value)} placeholder="GB 123 4567 89" />
      </Field>
    </div>
  );
}
