"use client";

import { useEffect, useRef } from "react";

declare global {
  interface Window {
    turnstile?: {
      render: (
        el: HTMLElement,
        opts: {
          sitekey: string;
          callback?: (token: string) => void;
          "expired-callback"?: () => void;
          "error-callback"?: () => void;
          theme?: "light" | "dark" | "auto";
        },
      ) => string;
      remove: (el: HTMLElement) => void;
    };
  }
}

const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;

/**
 * Cloudflare Turnstile widget. Renders nothing when NEXT_PUBLIC_TURNSTILE_SITE_KEY
 * is unset, so auth screens behave exactly as before until bot protection is
 * configured. The token is reported via onTokenChange (null when expired).
 */
export function TurnstileWidget({
  onTokenChange,
  className,
}: {
  onTokenChange: (token: string | null) => void;
  className?: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!SITE_KEY || !containerRef.current) return;
    const container = containerRef.current;
    const siteKey: string = SITE_KEY;

    let cancelled = false;
    function renderWidget() {
      if (cancelled || !window.turnstile) return;
      window.turnstile.render(container, {
        sitekey: siteKey,
        callback: (token) => onTokenChange(token),
        "expired-callback": () => onTokenChange(null),
        "error-callback": () => onTokenChange(null),
        theme: "light",
      });
    }

    if (window.turnstile) {
      renderWidget();
      return;
    }

    const script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.async = true;
    script.defer = true;
    script.onload = renderWidget;
    document.head.appendChild(script);

    return () => {
      cancelled = true;
      if (window.turnstile) window.turnstile.remove(container);
    };
  }, [onTokenChange]);

  if (!SITE_KEY) return null;
  return <div ref={containerRef} className={className} aria-label="Security check" />;
}