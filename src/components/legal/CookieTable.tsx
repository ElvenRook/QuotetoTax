import type { ReactNode } from "react";

/**
 * One row of the Cookie & Storage Policy inventory.
 * `duration` is human text ("Browser session", "30 days", "Until cleared").
 */
export interface StorageRow {
  /** Cookie / storage key exactly as written in code. */
  name: string;
  purpose: string;
  /** "First party" or the third-party provider name. */
  party: "First party" | string;
  kind: "Cookie" | "localStorage" | "sessionStorage";
  duration: string;
}

/**
 * Semantic data table for the /cookies inventory. Real `<table>` markup is
 * correct here (it IS tabular data), so this file is whitelisted in
 * tests/unit/mobile-compat.test.tsx LEGACY_TABLES — the scroll wrapper keeps
 * it from overflowing small screens.
 */
export function CookieTable({
  caption,
  rows,
}: {
  caption: string;
  rows: StorageRow[];
}): ReactNode {
  return (
    <div
      className="-mx-1 overflow-x-auto px-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
      tabIndex={0}
    >
      <table className="w-full min-w-[36rem] border-collapse text-left text-xs">
        <caption className="mb-2 text-left text-xs font-medium text-slate-500 dark:text-zinc-400">
          {caption}
        </caption>
        <thead>
          <tr className="border-b border-slate-200 dark:border-zinc-700">
            <th scope="col" className="py-2 pr-3 font-semibold text-slate-700 dark:text-zinc-300">
              Name
            </th>
            <th scope="col" className="py-2 pr-3 font-semibold text-slate-700 dark:text-zinc-300">
              Purpose
            </th>
            <th scope="col" className="py-2 pr-3 font-semibold text-slate-700 dark:text-zinc-300">
              Set by
            </th>
            <th scope="col" className="py-2 pr-3 font-semibold text-slate-700 dark:text-zinc-300">
              Type
            </th>
            <th scope="col" className="py-2 font-semibold text-slate-700 dark:text-zinc-300">
              Duration
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row.name}
              className="border-b border-slate-100 align-top last:border-0 dark:border-zinc-800"
            >
              <td className="py-2 pr-3 font-mono text-[11px] text-slate-800 dark:text-zinc-200">
                {row.name}
              </td>
              <td className="py-2 pr-3 text-slate-600 dark:text-zinc-400">{row.purpose}</td>
              <td className="py-2 pr-3 text-slate-600 dark:text-zinc-400">{row.party}</td>
              <td className="py-2 pr-3 text-slate-600 dark:text-zinc-400">{row.kind}</td>
              <td className="py-2 text-slate-600 dark:text-zinc-400">{row.duration}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
