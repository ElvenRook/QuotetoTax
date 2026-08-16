"use client";

import { ErrorPanel } from "@/components/ui/ErrorPanel";

export default function AppErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="p-6">
      <ErrorPanel
        title="Something went wrong"
        message="An unexpected error occurred while loading this page. Your data is safe."
        requestId={error.digest}
        onReset={reset}
      />
    </div>
  );
}