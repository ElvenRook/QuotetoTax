"use client";

import { useTheme } from "next-themes";
import { useEffect, useState } from "react";
import { Sun, Moon, Monitor } from "lucide-react";
import { cn } from "@/lib/cn";

const themes = ["light", "dark", "system"] as const;
const icons = { light: Sun, dark: Moon, system: Monitor };
const labels = { light: "Light mode", dark: "Dark mode", system: "System theme" };

export function ThemeToggle({ className }: { className?: string }) {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []); // eslint-disable-line react-hooks/set-state-in-effect

  if (!mounted) {
    return <div className={cn("size-11 lg:size-9", className)} />;
  }

  const current = (theme ?? "system") as keyof typeof icons;
  const Icon = icons[current];

  function cycle() {
    const idx = themes.indexOf(current);
    setTheme(themes[(idx + 1) % themes.length]);
  }

  return (
    <button
      type="button"
      onClick={cycle}
      aria-label={labels[current]}
      title={labels[current]}
      className={cn(
        // size-11 (44px) on touch/mobile viewports for WCAG 2.5.5; dense
        // 36px on lg+ desktop where the top bar is pointer-driven.
        "flex size-11 lg:size-9 items-center justify-center rounded-lg text-slate-500 dark:text-zinc-400 transition-colors hover:bg-slate-100 hover:text-slate-900",
        "dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100",
        className,
      )}
    >
      <Icon className="size-5" aria-hidden />
    </button>
  );
}
