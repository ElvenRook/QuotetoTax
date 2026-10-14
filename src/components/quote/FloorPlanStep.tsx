"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Upload, Scan, Wand2, Trash2, Loader2, AlertTriangle,
  FileImage, Ruler, ChevronRight, Download,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/inputs";
import { cn } from "@/lib/cn";
import { clientApi, errorMessage } from "@/lib/client-api";
import { FloorPlanUpload, type FloorPlanData } from "./FloorPlanUpload";
import { FloorPlanRoomList, type DetectedRoom } from "./FloorPlanRoomList";
import { FloorPlanPreview } from "./FloorPlanPreview";
import { FloorPlanSummary } from "./FloorPlanSummary";

interface FloorPlanStepProps {
  quotationId: string;
  onLineItemsGenerated: (items: LineItemInput[]) => void;
}

export interface LineItemInput {
  category: string;
  description: string;
  quantity: number;
  unit: string;
  unitCostPence: number | null;
  labourHours: number | null;
  labourRatePencePerHour: number | null;
  note?: string;
  attributes?: Array<{ label: string; value: string }>;
}

type StepView = "upload" | "calibrate" | "rooms" | "generate";

interface FloorPlanDto {
  id: string;
  status: string;
  originalFilename: string;
  sizeBytes: number;
  mimeType: string;
  calibrationScalePxPerM: number | null;
  rooms: DetectedRoom[];
}

export function FloorPlanStep({ quotationId, onLineItemsGenerated }: FloorPlanStepProps) {
  const [floorPlan, setFloorPlan] = useState<FloorPlanDto | null>(null);
  const [rooms, setRooms] = useState<DetectedRoom[]>([]);
  const [view, setView] = useState<StepView>("upload");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [calibrationScale, setCalibrationScale] = useState<string>("");
  const [calibrationNote, setCalibrationNote] = useState("");
  const [generating, setGenerating] = useState(false);

  // Load existing floor plan on mount
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await clientApi<FloorPlanDto | null>(
          `/api/quotations/${quotationId}/floor-plan`,
          {},
        );
        if (cancelled || !data) return;
        setFloorPlan(data);
        if (data.rooms.length > 0) {
          setRooms(data.rooms);
          setView("rooms");
        } else if (data.status === "UPLOADING") {
          setView("calibrate");
        }
      } catch {
        // No floor plan yet — stay on upload view
      }
    })();
    return () => { cancelled = true; };
  }, [quotationId]);

  const handleUploaded = useCallback((fp: FloorPlanData) => {
    setFloorPlan(fp as FloorPlanDto);
    setView("calibrate");
    setError(null);
  }, []);

  const handleDetect = useCallback(async () => {
    if (!floorPlan) return;
    setLoading(true);
    setError(null);
    try {
      const scale = calibrationScale ? parseFloat(calibrationScale) : undefined;
      const data = await clientApi<{ rooms: DetectedRoom[]; model: string }>(
        `/api/quotations/${quotationId}/floor-plan/detect`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            calibrationScalePxPerM: scale,
            calibrationNote: calibrationNote || undefined,
          }),
        },
      );
      setRooms(data.rooms);
      setView("rooms");
    } catch (e) {
      setError(errorMessage(e, "Failed to detect rooms"));
    } finally {
      setLoading(false);
    }
  }, [floorPlan, quotationId, calibrationScale, calibrationNote]);

  const handleGenerate = useCallback(async () => {
    if (rooms.length === 0) return;
    setGenerating(true);
    setError(null);
    try {
      const data = await clientApi<{ lineItems: LineItemInput[] }>(
        `/api/quotations/${quotationId}/floor-plan/generate`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ rooms }),
        },
      );
      onLineItemsGenerated(data.lineItems);
    } catch (e) {
      setError(errorMessage(e, "Failed to generate line items"));
    } finally {
      setGenerating(false);
    }
  }, [rooms, quotationId, onLineItemsGenerated]);

  const handleDelete = useCallback(async () => {
    if (!floorPlan) return;
    try {
      await clientApi(`/api/quotations/${quotationId}/floor-plan`, { method: "DELETE" });
      setFloorPlan(null);
      setRooms([]);
      setView("upload");
    } catch (e) {
      setError(errorMessage(e, "Failed to delete floor plan"));
    }
  }, [floorPlan, quotationId]);

  const handleRoomsChange = useCallback((updated: DetectedRoom[]) => {
    setRooms(updated);
    // Persist room edits
    if (floorPlan) {
      clientApi(`/api/quotations/${quotationId}/floor-plan/rooms`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rooms: updated }),
      }).catch(() => {});
    }
  }, [floorPlan, quotationId]);

  const handleAddRoom = useCallback(async () => {
    if (!floorPlan) return;
    try {
      const data = await clientApi<{ floorPlan: FloorPlanDto; room: DetectedRoom }>(
        `/api/quotations/${quotationId}/floor-plan/rooms`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        },
      );
      setRooms([...rooms, data.room]);
      // Auto-start editing the new room
    } catch (e) {
      setError(errorMessage(e, "Failed to add room"));
    }
  }, [floorPlan, quotationId, rooms]);

  const handleExportCsv = useCallback(() => {
    if (!floorPlan) return;
    window.open(`/api/quotations/${quotationId}/floor-plan/export`, "_blank", "noopener,noreferrer");
  }, [floorPlan, quotationId]);

  const _totalArea = rooms.reduce((sum, r) => sum + r.areaM2, 0);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h3 className="text-lg font-semibold text-slate-900 dark:text-zinc-100">
          Floor Plan Takeoff
        </h3>
        <p className="mt-1 text-sm text-slate-500 dark:text-zinc-400">
          Upload a floor plan to automatically detect rooms and generate trade line items.
          Optional — you can also add line items manually.
        </p>
      </div>

      {/* Progress steps */}
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        {[
          { key: "upload", label: "Upload", icon: Upload },
          { key: "calibrate", label: "Calibrate", icon: Ruler },
          { key: "rooms", label: "Rooms", icon: FileImage },
          { key: "generate", label: "Generate", icon: Wand2 },
        ].map((step, i) => {
          const Icon = step.icon;
          const isActive = view === step.key;
          const isDone = ["upload", "calibrate", "rooms", "generate"].indexOf(view) > i;
          return (
            <div key={step.key} className="flex items-center gap-1.5">
              {i > 0 && <ChevronRight className="size-3 text-slate-300 dark:text-zinc-600 hidden sm:block" />}
              <div className={cn(
                "flex items-center gap-1 rounded-full px-2 py-1 font-medium transition-colors",
                isActive ? "bg-primary-100 text-primary-700 dark:bg-primary-900/40 dark:text-primary-300" :
                isDone ? "bg-green-100 text-green-700 dark:text-green-400 dark:bg-green-900/40 dark:text-green-300" :
                "bg-slate-100 text-slate-600 dark:bg-zinc-800 dark:text-zinc-400",
              )}>
                <Icon className="size-3" />
                <span className="hidden sm:inline">{step.label}</span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Error */}
      {error && (
        <div className="flex items-center gap-2 rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">
          <AlertTriangle className="size-4 shrink-0" />
          {error}
        </div>
      )}

      {/* Upload view */}
      {view === "upload" && (
        <FloorPlanUpload
          quotationId={quotationId}
          onUploaded={handleUploaded}
          onError={setError}
        />
      )}

      {/* Calibrate view */}
      {view === "calibrate" && (
        <div className="space-y-4 rounded-lg border border-slate-200 p-4 dark:border-zinc-700">
          <div className="flex items-center gap-2">
            <Ruler className="size-5 text-primary-600" />
            <h4 className="font-medium text-slate-900 dark:text-zinc-100">
              Calibrate measurements (optional)
            </h4>
          </div>
          <p className="text-sm text-slate-500 dark:text-zinc-400">
            Mark one known dimension on the floor plan to improve accuracy from ~70% to ~95%.
            Without calibration, AI estimates from visual proportions.
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-zinc-400">
                Pixels per metre
              </label>
              <Input
                type="number"
                step="0.01"
                placeholder="e.g. 50.0"
                value={calibrationScale}
                onChange={(e) => setCalibrationScale(e.target.value)}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-zinc-400">
                Note (optional)
              </label>
              <Input
                placeholder="e.g. 4.0m wall on north side"
                value={calibrationNote}
                onChange={(e) => setCalibrationNote(e.target.value)}
              />
            </div>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <Button
              onClick={handleDetect}
              loading={loading}
              icon={loading ? <Loader2 className="size-4 animate-spin" /> : <Scan className="size-4" />}
              fullWidth
            >
              {loading ? "Detecting rooms..." : "Detect rooms"}
            </Button>
            <Button
              variant="ghost"
              onClick={handleDetect}
              disabled={loading}
            >
              Skip calibration
            </Button>
          </div>
        </div>
      )}

      {/* Rooms view */}
      {view === "rooms" && (
        <div className="space-y-4">
          {/* File info + actions */}
          {floorPlan && (
            <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 p-3 dark:border-zinc-700">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-slate-900 dark:text-zinc-100">
                  {floorPlan.originalFilename}
                </p>
                <p className="text-xs text-slate-500 dark:text-zinc-400">
                  {(floorPlan.sizeBytes / 1024).toFixed(0)} KB
                  {floorPlan.calibrationScalePxPerM && " · Calibrated"}
                  {floorPlan.mimeType === "application/pdf" && " · PDF (first page)"}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleExportCsv}
                  icon={<Download className="size-4" />}
                >
                  Export CSV
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleDelete}
                  icon={<Trash2 className="size-4 text-red-500" />}
                >
                  Remove
                </Button>
              </div>
            </div>
          )}

          {/* Image preview with room badges — works for both images and PDFs */}
          {floorPlan && rooms.length > 0 && (
            <FloorPlanPreview
              imageUrl={`/api/quotations/${quotationId}/floor-plan?image=${floorPlan.id}`}
              rooms={rooms}
              filename={floorPlan.originalFilename}
              calibrated={Boolean(floorPlan.calibrationScalePxPerM)}
            />
          )}

          {/* Summary stats */}
          <FloorPlanSummary
            rooms={rooms}
            calibrated={Boolean(floorPlan?.calibrationScalePxPerM)}
          />

          {/* Room table */}
          <FloorPlanRoomList
            rooms={rooms}
            onChange={handleRoomsChange}
            onAddRoom={handleAddRoom}
          />

          {/* Actions */}
          {rooms.length > 0 && (
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <Button
                onClick={handleGenerate}
                loading={generating}
                icon={generating ? <Loader2 className="size-4 animate-spin" /> : <Wand2 className="size-4" />}
                fullWidth
              >
                {generating ? "Generating line items..." : `Generate ${rooms.length} room${rooms.length !== 1 ? "s" : ""} → line items`}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setView("calibrate")}
              >
                Re-detect rooms
              </Button>
            </div>
          )}
        </div>
      )}

      {/* Summary when items generated */}
      {view === "generate" && (
        <div className="rounded-lg bg-green-50 p-4 text-sm text-green-700 dark:text-green-400 dark:bg-green-950/40 dark:text-green-300">
          Line items generated and added to your quote. Review them in the Line Items step.
        </div>
      )}
    </div>
  );
}

// Re-export DetectedRoom for use by QuoteEditor
export type { DetectedRoom } from "./FloorPlanRoomList";
