"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ImagePlus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/display";
import { cn } from "@/lib/cn";
import { clientApi, errorMessage } from "@/lib/client-api";

const ACCEPTED = ["image/png", "image/jpeg", "image/webp"];
const MAX_BYTES = 2 * 1024 * 1024;

export function LogoUploader() {
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const cancelledRef = useRef(false);

  const refresh = useCallback(async (bust = "") => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/business/logo${bust}`);
      if (cancelledRef.current) return;
      if (res.status === 404) {
        setUrl(null);
        return;
      }
      if (!res.ok) throw new Error("Could not load logo");
      const blob = await res.blob();
      if (cancelledRef.current) return;
      setUrl(URL.createObjectURL(blob));
    } catch (e) {
      if (cancelledRef.current) return;
      setUrl(null);
      setError(e instanceof Error ? e.message : "Could not load logo");
    } finally {
      if (cancelledRef.current) return;
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    cancelledRef.current = false;
    async function run() {
      await refresh();
    }
    void run();
    return () => {
      cancelledRef.current = true;
      setUrl((u) => {
        if (u) URL.revokeObjectURL(u);
        return u;
      });
    };
  }, [refresh]);

  async function upload(file: File) {
    if (!ACCEPTED.includes(file.type)) {
      setError("Logo must be a PNG, JPEG or WebP image.");
      return;
    }
    if (file.size > MAX_BYTES) {
      setError("Logo must be smaller than 2 MB.");
      return;
    }
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const form = new FormData();
      form.append("logo", file);
      await clientApi("/api/business/logo", { method: "POST", body: form });
      setMessage("Logo updated.");
      void refresh(`?t=${Date.now()}`);
    } catch (e) {
      setError(errorMessage(e, "Could not upload logo"));
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  async function remove() {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await clientApi("/api/business/logo", { method: "DELETE" });
      setUrl(null);
      setMessage("Logo removed.");
    } catch (e) {
      setError(errorMessage(e, "Could not remove logo"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="sm:col-span-2">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <div
          className={cn(
            "flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-white",
            url ? "bg-slate-50" : "bg-slate-50",
          )}
        >
          {loading ? (
            <Spinner />
          ) : url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={url} alt="Company logo preview" className="h-full w-full object-contain" />
          ) : (
            <ImagePlus className="size-7 text-slate-300" aria-hidden />
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={inputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="sr-only"
            id="logo-file"
            aria-label="Company logo image file"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void upload(file);
            }}
          />
          <Button
            type="button"
            variant="secondary"
            size="md"
            onClick={() => inputRef.current?.click()}
            disabled={busy}
            icon={<ImagePlus className="size-4" aria-hidden />}
          >
            {url ? "Replace logo" : "Upload logo"}
          </Button>
          {url ? (
            <Button
              type="button"
              variant="ghost"
              size="md"
              onClick={() => void remove()}
              disabled={busy}
              icon={<Trash2 className="size-4" aria-hidden />}
            >
              Remove
            </Button>
          ) : null}
        </div>
      </div>
      <p className="mt-2 text-xs text-slate-500 dark:text-zinc-400">PNG, JPEG or WebP, up to 2 MB. Shown on your quotation and invoice PDFs.</p>
      {error ? (
        <p role="alert" className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      ) : null}
      {message ? (
        <p role="status" className="mt-2 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-700">
          {message}
        </p>
      ) : null}
    </div>
  );
}