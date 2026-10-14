"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ImagePlus, X, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/display";
import { clientApi, errorMessage } from "@/lib/client-api";

interface AttachmentDto {
  id: string;
  filename: string;
  contentType: string;
  sizeBytes: number;
  createdAt: string;
}

const ACCEPTED = ["image/jpeg", "image/png", "image/webp"];
const MAX_FILE_SIZE = 2 * 1024 * 1024;
const MAX_FILES = 10;

export function AttachmentsPanel({ quoteId, attachments: initial = [], onChange }: {
  quoteId: string;
  attachments?: AttachmentDto[];
  onChange: () => void;
}) {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const inputRef = useRef<HTMLInputElement>(null);

  // Load thumbnail URLs for all attachments
  useEffect(() => {
    if (initial.length === 0) return;
    let cancelled = false;
    const loaded: Record<string, string> = {};

    async function loadThumbnails() {
      for (const att of initial) {
        if (cancelled) return;
        try {
          const res = await fetch(`/api/quotations/${quoteId}/attachments/${att.id}`);
          if (cancelled || !res.ok) continue;
          const blob = await res.blob();
          if (!cancelled) loaded[att.id] = URL.createObjectURL(blob);
        } catch {
          // skip failed thumbnails
        }
      }
      if (!cancelled) setUrls(loaded);
    }

    void loadThumbnails();

    return () => {
      cancelled = true;
      Object.values(loaded).forEach((u) => URL.revokeObjectURL(u));
    };
  }, [quoteId, initial]);

  const upload = useCallback(async (files: FileList | File[]) => {
    setError(null);
    const fileArray = Array.from(files);

    // Validate count
    if (initial.length + fileArray.length > MAX_FILES) {
      setError(`Maximum ${MAX_FILES} photos allowed. You have ${initial.length}.`);
      return;
    }

    // Validate each file
    for (const file of fileArray) {
      if (!ACCEPTED.includes(file.type)) {
        setError(`"${file.name}" is not a supported image type. Use JPEG, PNG or WebP.`);
        return;
      }
      if (file.size > MAX_FILE_SIZE) {
        setError(`"${file.name}" exceeds the 2 MB limit.`);
        return;
      }
    }

    setUploading(true);
    try {
      const form = new FormData();
      for (const file of fileArray) {
        form.append("files", file);
      }
      await clientApi<{ attachments: AttachmentDto[] }>(`/api/quotations/${quoteId}/attachments`, {
        method: "POST",
        body: form,
      });
      onChange();
    } catch (e) {
      setError(errorMessage(e, "Upload failed"));
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }, [quoteId, initial.length, onChange]);

  const remove = useCallback(async (attachmentId: string) => {
    setError(null);
    try {
      await clientApi(`/api/quotations/${quoteId}/attachments`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ attachmentId }),
      });
      // Revoke blob URL
      if (urls[attachmentId]) {
        URL.revokeObjectURL(urls[attachmentId]);
        setUrls((prev) => {
          const next = { ...prev };
          delete next[attachmentId];
          return next;
        });
      }
      onChange();
    } catch (e) {
      setError(errorMessage(e, "Failed to remove photo"));
    }
  }, [quoteId, urls, onChange]);

  return (
    <div>
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        aria-label="Attach site photos"
        className="sr-only"
        onChange={(e) => {
          if (e.target.files?.length) void upload(e.target.files);
        }}
      />

      {/* Thumbnail grid */}
      {initial.length > 0 ? (
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-5">
          {initial.map((att) => (
            <div key={att.id} className="group relative aspect-square overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
              {urls[att.id] ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={urls[att.id]}
                  alt={att.filename}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full items-center justify-center">
                  <Spinner className="size-5 text-slate-300" />
                </div>
              )}
              <button
                type="button"
                onClick={() => void remove(att.id)}
                className="absolute right-1 top-1 flex size-7 items-center justify-center rounded-full bg-black/60 text-white opacity-0 transition-opacity group-hover:opacity-100"
                aria-label={`Remove ${att.filename}`}
              >
                <X className="size-3.5" />
              </button>
            </div>
          ))}
        </div>
      ) : null}

      {/* Add button + count */}
      <div className="mt-3 flex items-center gap-3">
        <Button
          variant="secondary"
          size="md"
          onClick={() => inputRef.current?.click()}
          disabled={uploading || initial.length >= MAX_FILES}
          icon={uploading ? <Loader2 className="size-4 animate-spin" /> : <ImagePlus className="size-4" />}
        >
          {uploading ? "Uploading…" : "Add photos"}
        </Button>
        <span className="text-xs text-slate-500 dark:text-zinc-400">
          {initial.length} / {MAX_FILES} photos
        </span>
      </div>

      <p className="mt-2 text-xs text-slate-500 dark:text-zinc-400">JPEG, PNG or WebP, up to 2 MB each.</p>

      {error ? (
        <p role="alert" className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
      ) : null}
    </div>
  );
}
