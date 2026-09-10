import { Suspense } from "react";
import { VerifyHandler } from "@/components/portal/VerifyHandler";

export default function PortalVerifyPage() {
  return (
    <div className="flex items-center justify-center px-4 py-12">
      <Suspense fallback={
        <div className="w-full max-w-md text-center">
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-4 border-emerald-200 border-t-emerald-600" />
          <p className="mt-4 text-sm text-gray-600">Verifying your link...</p>
        </div>
      }>
        <VerifyHandler />
      </Suspense>
    </div>
  );
}
