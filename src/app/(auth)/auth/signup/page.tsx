import { connection } from "next/server";

import SignUpForm from "@/components/auth/SignUpForm";
import { emailVerificationRequired, isEmailConfigured } from "@/lib/env";

export default async function SignUpPage() {
  // The props below are read from runtime env: installer-managed desktop
  // installs skip email verification (no mail transport exists), hosted
  // deployments require it. Render at request time so a prerendered page can
  // never bake the build machine's environment into the sign-up gate.
  await connection();

  return (
    <SignUpForm
      emailVerificationRequired={emailVerificationRequired()}
      emailConfigured={isEmailConfigured()}
    />
  );
}
