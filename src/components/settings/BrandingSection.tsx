"use client";

import { Input } from "@/components/ui/inputs";
import { Field } from "@/components/ui/Field";

const PRESET_COLORS = [
  { label: "Blue", value: "#1d70b8" },
  { label: "Green", value: "#00703c" },
  { label: "Red", value: "#d4351c" },
  { label: "Yellow", value: "#ffdd00" },
  { label: "Purple", value: "#505a9a" },
  { label: "Teal", value: "#00707c" },
  { label: "Orange", value: "#f47738" },
  { label: "Black", value: "#0b0c0c" },
];

interface BrandingSectionProps {
  settings: Record<string, string | number | boolean | null>;
  setS: (k: string, v: string | number | boolean | null) => void;
}

export function BrandingSection({ settings, setS }: BrandingSectionProps) {
  const currentColor = String(settings.brandColor ?? "");

  return (
    <div className="space-y-4">
      <Field label="Brand color" htmlFor="brandColor" hint="Applied to the header accent bar and section titles on your PDFs">
        <div className="flex flex-wrap gap-2">
          {PRESET_COLORS.map((preset) => (
            <button
              key={preset.value}
              type="button"
              title={preset.label}
              onClick={() => setS("brandColor", preset.value)}
              className="size-10 rounded-lg border-2 transition-all"
              style={{
                backgroundColor: preset.value,
                borderColor: currentColor === preset.value ? "#0b0c0c" : "transparent",
                boxShadow: currentColor === preset.value ? "0 0 0 2px #fff, 0 0 0 4px #0b0c0c" : "none",
              }}
              aria-label={preset.label}
              aria-pressed={currentColor === preset.value}
            />
          ))}
        </div>
      </Field>
      <Field label="Custom hex color" htmlFor="brandColorHex" hint="Enter a hex code (e.g. #1d70b8) or leave blank to use no accent">
        <div className="flex items-center gap-3">
          <input
            type="color"
            id="brandColorPicker"
            value={currentColor || "#1d70b8"}
            onChange={(e) => setS("brandColor", e.target.value)}
            className="size-10 cursor-pointer rounded border border-slate-300 p-0.5"
            aria-label="Pick a color"
          />
          <Input
            id="brandColorHex"
            value={currentColor}
            onChange={(e) => {
              const v = e.target.value;
              if (v === "" || /^#[0-9a-fA-F]{0,6}$/.test(v)) setS("brandColor", v || null);
            }}
            placeholder="#1d70b8"
            className="max-w-[8rem]"
          />
        </div>
      </Field>
      {currentColor ? (
        <div className="flex items-center gap-3 rounded-lg border border-slate-200 p-3">
          <div className="h-3 w-full max-w-[200px] rounded" style={{ backgroundColor: currentColor }} />
          <span className="text-sm text-slate-600">Preview</span>
        </div>
      ) : null}
    </div>
  );
}
