import SignUpForm from "@/components/auth/SignUpForm";
import { emailVerificationRequired, isEmailConfigured } from "@/lib/env";

export default function SignUpPage() {
  return (
    <SignUpForm
      emailVerificationRequired={emailVerificationRequired()}
      emailConfigured={isEmailConfigured()}
    />
  );
}
