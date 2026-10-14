"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { ImagePlus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { AppBrandMark } from "@/components/branding/AppBrandMark";
import { Spinner } from "@/components/ui/display";
import { clientApi, errorMessage } from "@/lib/client-api";

const ACCEPTED_TYPES = ["image/png", "image/jpeg", "image/webp"];
const MAX_LOGO_BYTES = 2 * 1024 * 1024;

export function AppBrandingManager() {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const objectUrlRef = useRef<string | null>(null);

  const loadLogo = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/app-branding/logo", { cache: "no-store" });
      if (response.status === 404) {
        if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
        setPreviewUrl(null);
        return;
      }
      if (!response.ok) throw new Error("Could not load app logo");

      const blob = await response.blob();
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = URL.createObjectURL(blob);
      setPreviewUrl(objectUrlRef.current);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load app logo");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    async function run() {
      await loadLogo();
    }
    void run();
    return () => {
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    };
  }, [loadLogo]);

  async function upload(file: File) {
    if (!ACCEPTED_TYPES.includes(file.type)) {
      setError("Choose a PNG, JPEG or WebP image.");
      return;
    }
    if (file.size === 0 || file.size > MAX_LOGO_BYTES) {
      setError("The image must be larger than 0 bytes and no larger than 2 MB.");
      return;
    }

    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const form = new FormData();
      form.append("logo", file);
      await clientApi("/api/app-branding/logo", { method: "POST", body: form });
      await loadLogo();
      setMessage("App logo updated.");
    } catch (cause) {
      setError(errorMessage(cause, "Could not upload app logo"));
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
      await clientApi("/api/app-branding/logo", { method: "DELETE" });
      await loadLogo();
      setMessage("App logo removed.");
    } catch (cause) {
      setError(errorMessage(cause, "Could not remove app logo"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="max-w-xl">
      <h1 className="text-xl font-semibold text-slate-900 dark:text-zinc-100">QuotetoTax app logo</h1>
      <p className="mt-1 text-sm text-slate-600 dark:text-zinc-400">
        This global logo appears in the sign-in screen, app navigation and browser tab. It does not change business logos on PDFs.
      </p>

      <div className="mt-6 flex flex-col gap-4 sm:flex-row sm:items-center">
        <div className="flex size-24 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-white p-2 dark:border-zinc-700 dark:bg-zinc-900">
          {loading ? (
            <Spinner />
          ) : previewUrl ? (
            <Image src={previewUrl} alt="QuotetoTax app logo preview" width={88} height={88} unoptimized className="h-full w-full object-contain" />
          ) : (
            <AppBrandMark className="size-10 text-primary-700 dark:text-primary-400" />
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={inputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="sr-only"
            id="app-brand-logo-file"
            aria-label="App icon image file"
            onChange={(event) => {
              const file = event.target.files?.[0];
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
            {previewUrl ? "Replace logo" : "Upload logo"}
          </Button>
          {previewUrl ? (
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

      <p className="mt-3 text-xs text-text-muted">PNG, JPEG or WebP, up to 2 MB.</p>
      {error ? <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p> : null}
      {message ? <p role="status" className="mt-3 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-700">{message}</p> : null}
    </div>
  );
}