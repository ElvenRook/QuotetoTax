"use client";

import { useEffect, useState } from "react";
import { MapPin, ExternalLink, Loader2 } from "lucide-react";
import { Card } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { clientApi, errorMessage } from "@/lib/client-api";
import { cn } from "@/lib/cn";

interface RouteStop {
  address: string;
  label: string;
  quotationId: string;
  quoteNumber: string;
  time?: string;
}

interface RouteData {
  stops: RouteStop[];
  routeUrl: string | null;
  count: number;
}

export function TodayRouteCard({ className }: { className?: string }) {
  const [data, setData] = useState<RouteData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const d = await clientApi<RouteData>("/api/routes");
        if (cancelled) return;
        setData(d);
        setError(null);
      } catch (e) {
        if (!cancelled) setError(errorMessage(e, "Failed to load route"));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    const onRefresh = () => void load();
    window.addEventListener("pageshow", onRefresh);
    window.addEventListener("focus", onRefresh);
    return () => {
      cancelled = true;
      window.removeEventListener("pageshow", onRefresh);
      window.removeEventListener("focus", onRefresh);
    };
  }, []);

  // Don't show the card when there are no stops
  if (!loading && data && data.count === 0) return null;
  if (error) return null;

  return (
    <Card className={cn("p-4", className)}>
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="flex size-9 items-center justify-center rounded-lg bg-blue-50">
            <MapPin className="size-5 text-blue-600" aria-hidden />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Today&apos;s Route</h3>
            <p className="text-xs text-slate-500">
              {loading ? "Loading..." : data ? `${data.count} stop${data.count !== 1 ? "s" : ""}` : ""}
            </p>
          </div>
        </div>
        {data?.routeUrl ? (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => window.open(data.routeUrl!, "_blank", "noopener,noreferrer")}
          >
            <ExternalLink className="mr-1.5 size-3.5" aria-hidden />
            Open in Maps
          </Button>
        ) : null}
      </div>

      {!loading && data && data.count > 0 ? (
        <div className="mt-3 space-y-2">
          {data.stops.map((stop, i) => (
            <div key={stop.quotationId} className="flex items-start gap-2 text-sm">
              <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-blue-100 text-xs font-semibold text-blue-700">
                {i + 1}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-slate-800">{stop.label}</p>
                <p className="truncate text-xs text-slate-500">{stop.address}</p>
              </div>
              <span className="shrink-0 text-xs text-slate-400">{stop.quoteNumber}</span>
            </div>
          ))}
        </div>
      ) : null}

      {loading ? (
        <div className="mt-3 flex justify-center py-4">
          <Loader2 className="size-5 animate-spin text-slate-400" />
        </div>
      ) : null}
    </Card>
  );
}
