"use client";

import Image from "next/image";
import { useState } from "react";

export function AppBrandMark({ className }: { className?: string }) {
  const [imageFailed, setImageFailed] = useState(false);

  if (imageFailed) {
    return (
      <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden>
        <path
          d="M6 3h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z"
          stroke="currentColor"
          strokeWidth="1.8"
        />
        <path d="m9 14 2 2 4-5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }

  return (
    <Image
      src="/api/app-branding/logo"
      alt=""
      aria-hidden
      width={64}
      height={64}
      unoptimized
      className={`h-full w-full object-contain ${className ?? ""}`}
      onError={() => setImageFailed(true)}
    />
  );
}