"use client";

import { useState } from "react";
import { Maximize2, Minimize2, Info, FileText } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/cn";
import type { DetectedRoom } from "./FloorPlanRoomList";

interface FloorPlanPreviewProps {
  imageUrl: string;
  rooms: DetectedRoom[];
  filename: string;
  calibrated: boolean;
  mimeType?: string;
}

const ROOM_BADGE_COLORS: Record<string, string> = {
  bedroom: "bg-blue-500",
  bathroom: "bg-cyan-500",
  kitchen: "bg-orange-500",
  living_room: "bg-green-500",
  dining_room: "bg-yellow-500",
  hallway: "bg-slate-500",
  utility: "bg-purple-500",
  garage: "bg-zinc-500",
  office: "bg-indigo-500",
  loft: "bg-amber-500",
  conservatory: "bg-lime-500",
  other: "bg-gray-500",
};

export function FloorPlanPreview({ imageUrl, rooms, filename, calibrated, mimeType }: FloorPlanPreviewProps) {
  const [expanded, setExpanded] = useState(false);
  const [hoveredRoom, setHoveredRoom] = useState<string | null>(null);

  const isPdf = mimeType === "application/pdf" || filename.toLowerCase().endsWith(".pdf");

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <h4 className="text-sm font-medium text-slate-900 dark:text-zinc-100">
          Floor Plan Preview
        </h4>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setExpanded(!expanded)}
          icon={expanded ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
        >
          {expanded ? "Collapse" : "Expand"}
        </Button>
      </div>

      <div
        className={cn(
          "relative overflow-hidden rounded-lg border border-slate-200 bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900",
          expanded ? "max-h-[80vh]" : "max-h-64",
          "transition-all duration-300",
        )}
      >
        {/* Image or PDF placeholder */}
        {isPdf ? (
          <div className="flex flex-col items-center justify-center h-48 gap-2">
            <FileText className="size-12 text-slate-300 dark:text-zinc-600" />
            <p className="text-sm text-slate-500 dark:text-zinc-400">
              PDF floor plan — {rooms.length} room{rooms.length !== 1 ? "s" : ""} detected
            </p>
            <a
              href={imageUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs text-primary-600 hover:text-primary-700 dark:text-primary-400"
            >
              Open PDF in new tab
            </a>
          </div>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element -- dynamic blob URL from server
          <img
            src={imageUrl}
            alt={filename}
            className="h-full w-full object-contain"
            loading="lazy"
          />
        )}

        {/* Room badges overlay — bottom-left */}
        {rooms.length > 0 && (
          <div className="absolute bottom-2 left-2 flex flex-wrap gap-1">
            {rooms.map((room) => (
              <span
                key={room.id}
                className={cn(
                  "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium text-white shadow-sm transition-opacity",
                  ROOM_BADGE_COLORS[room.type] ?? ROOM_BADGE_COLORS.other,
                  hoveredRoom && hoveredRoom !== room.id && "opacity-40",
                )}
                onMouseEnter={() => setHoveredRoom(room.id)}
                onMouseLeave={() => setHoveredRoom(null)}
              >
                {room.name}
                <span className="opacity-70">{room.areaM2.toFixed(0)}m²</span>
              </span>
            ))}
          </div>
        )}

        {/* Calibrated badge — top-right */}
        {calibrated && (
          <span className="absolute top-2 right-2 inline-flex items-center gap-1 rounded-full bg-green-500 px-2 py-0.5 text-[10px] font-medium text-white shadow-sm">
            <svg className="size-2.5" viewBox="0 0 10 10" fill="currentColor">
              <circle cx="5" cy="5" r="5" />
            </svg>
            Calibrated
          </span>
        )}

        {/* Room count — top-left */}
        <div className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-medium text-white backdrop-blur-sm">
          <Info className="size-2.5" />
          {rooms.length} room{rooms.length !== 1 ? "s" : ""}
        </div>
      </div>
    </div>
  );
}
