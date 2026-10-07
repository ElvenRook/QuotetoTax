import { requireUser } from "@/server/session";
import { getBusinessByOwnerIdOrDefault } from "@/server/businesses";
import { OnboardingWizard } from "@/components/onboarding/OnboardingWizard";

/**
 * First-run setup. Users who already created a business (they skipped the
 * rest of the wizard, then came back via Settings → First-run setup) resume
 * at "Connect tools" instead of being bounced to the dashboard.
 */
export default async function OnboardingPage() {
  const session = await requireUser();
  const business = await getBusinessByOwnerIdOrDefault(session.user.id);
  return <OnboardingWizard hasBusiness={Boolean(business)} />;
}
