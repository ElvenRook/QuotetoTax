import { ReloadButton } from "./ReloadButton";

export const metadata = {
  title: "Offline — QuotetoTax",
  robots: { index: false },
};

export default function OfflinePage() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center px-4 text-center">
      <h1 className="text-2xl font-semibold text-slate-900 dark:text-zinc-100">
        You&apos;re offline
      </h1>
      <p className="mt-2 max-w-md text-sm text-slate-600 dark:text-zinc-400">
        No connection to QuotetoTax. Pages you&apos;ve already opened may still
        be available from the back button — new data needs a connection.
      </p>
      <ReloadButton />
    </div>
  );
}
