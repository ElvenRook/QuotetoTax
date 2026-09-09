"use client";

import { useCallback, useRef, useState } from "react";
import { Upload, Camera, FileImage, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/cn";
import { clientApi, errorMessage } from "@/lib/client-api";

interface FloorPlanUploadProps {
  quotationId: string;
  onUploaded: (floorPlan: FloorPlanData) => void;
  onError: (msg: string) => void;
}

export interface FloorPlanData {
  id: string;
  status: string;
  originalFilename: string;
  sizeBytes: number;
  mimeType: string;
}

const ACCEPTED_TYPES = "image/jpeg,image/png,image/webp,application/pdf";
const MAX_SIZE_MB = 20;

export function FloorPlanUpload({ quotationId, onUploaded, onError }: FloorPlanUploadProps) {
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  const handleFile = useCallback(async (file: File) => {
    if (file.size > MAX_SIZE_MB * 1024 * 1024) {
      onError(`File must be under ${MAX_SIZE_MB}MB`);
      return;
    }

    setUploading(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const data = await clientApi<FloorPlanData>(
        `/api/quotations/${quotationId}/floor-plan`,
        { method: "POST", body: form },
      );
      onUploaded(data);
    } catch (e) {
      onError(errorMessage(e, "Upload failed"));
    } finally {
      setUploading(false);
    }
  }, [quotationId, onUploaded, onError]);

  const onDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) handleFile(file);
  }, [handleFile]);

  const onDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragging(true);
  }, []);

  const onDragLeave = useCallback(() => setDragging(false), []);

  const onFileChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) handleFile(file);
    e.target.value = "";
  }, [handleFile]);

  return (
    <div
      onDrop={onDrop}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      className={cn(
        "relative rounded-xl border-2 border-dashed p-8 text-center transition-colors",
        dragging
          ? "border-primary-500 bg-primary-50 dark:bg-primary-950/30"
          : "border-slate-300 hover:border-slate-400 dark:border-zinc-700 dark:hover:border-zinc-600",
        uploading && "pointer-events-none opacity-60",
      )}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept={ACCEPTED_TYPES}
        onChange={onFileChange}
        className="hidden"
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={onFileChange}
        className="hidden"
      />

      {uploading ? (
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="size-8 animate-spin text-primary-600" />
          <p className="text-sm text-slate-600 dark:text-zinc-400">Uploading floor plan...</p>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-4">
          <div className="rounded-full bg-slate-100 p-4 dark:bg-zinc-800">
            <FileImage className="size-8 text-slate-400 dark:text-zinc-500" />
          </div>
          <div>
            <p className="text-base font-medium text-slate-900 dark:text-zinc-100">
              Drop a floor plan here
            </p>
            <p className="mt-1 text-sm text-slate-500 dark:text-zinc-400">
              JPEG, PNG, WebP or PDF — up to {MAX_SIZE_MB}MB
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
              icon={<Upload className="size-4" />}
            >
              Choose file
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => cameraInputRef.current?.click()}
              icon={<Camera className="size-4" />}
            >
              Take photo
            </Button>
          </div>
          <p className="text-xs text-slate-400 dark:text-zinc-500">
            Architect drawings, estate agent plans, hand-drawn sketches, or site photos all work.
          </p>
        </div>
      )}
    </div>
  );
}
