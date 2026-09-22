import SignUpForm from "@/components/auth/SignUpForm";
import { isEmailConfigured } from "@/lib/env";

export default function SignUpPage() {
  return <SignUpForm emailConfigured={isEmailConfigured()} />;
}
