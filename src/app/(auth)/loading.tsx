import { Spinner } from "@/components/ui/display";

export default function Loading() {
  return (
    <div className="flex justify-center py-16" aria-busy="true">
      <Spinner />
    </div>
  );
}
