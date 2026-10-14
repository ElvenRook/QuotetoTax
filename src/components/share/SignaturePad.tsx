"use client";

import { useRef, useEffect, useCallback, useState } from "react";
import SignaturePadLib from "signature_pad";

interface SignaturePadProps {
  onSignature: (dataUrl: string) => void;
  onClear: () => void;
  disabled?: boolean;
}

export function SignaturePad({ onSignature, onClear, disabled }: SignaturePadProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const padRef = useRef<SignaturePadLib | null>(null);
  const [hasSignature, setHasSignature] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ratio = Math.max(window.devicePixelRatio || 1, 1);
    canvas.width = canvas.offsetWidth * ratio;
    canvas.height = canvas.offsetHeight * ratio;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.scale(ratio, ratio);

    const pad = new SignaturePadLib(canvas, {
      backgroundColor: "rgb(255, 255, 255)",
      penColor: "#1e293b",
    });

    pad.addEventListener("endStroke", () => {
      setHasSignature(true);
      onSignature(pad.toDataURL("image/png"));
    });

    padRef.current = pad;

    return () => {
      pad.off();
    };
  }, [onSignature]);

  const handleClear = useCallback(() => {
    padRef.current?.clear();
    setHasSignature(false);
    onClear();
  }, [onClear]);

  return (
    <div className="space-y-2">
      <div className="relative rounded-lg border border-slate-500 bg-white">
        <canvas
          ref={canvasRef}
          className="h-32 w-full touch-none"
          style={{ touchAction: "none" }}
        />
        {!hasSignature && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <span className="text-sm text-gray-500">Draw your signature above</span>
          </div>
        )}
      </div>
      <div className="flex items-center justify-between">
        <p className="text-xs text-gray-500">
          {hasSignature ? "Signature captured" : "Use your mouse or finger to sign"}
        </p>
        <button
          type="button"
          onClick={handleClear}
          disabled={disabled || !hasSignature}
          className="text-xs font-medium text-gray-500 hover:text-gray-700 disabled:opacity-40"
        >
          Clear
        </button>
      </div>
    </div>
  );
}
