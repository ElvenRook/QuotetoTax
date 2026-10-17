"use client";

import { useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { MapPin, Search } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/inputs";
import { clientApi, errorMessage } from "@/lib/client-api";
import { cn } from "@/lib/cn";
import type { AddressCandidate } from "@/server/address-lookup";

export type { AddressCandidate };

/**
 * UK address search for form autofill. Type the first line of an address
 * (e.g. "12 High Street") or a full postcode, pick a candidate, and the
 * caller receives the mapped address parts — nothing is saved automatically.
 *
 * Backed by free keyless APIs (OpenStreetMap Nominatim / Postcodes.io);
 * manual typing always remains available when lookup finds nothing.
 */
export function AddressLookup({
  onSelect,
  className,
}: {
  onSelect: (candidate: AddressCandidate) => void;
  className?: string;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<AddressCandidate[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  function resultButtons(): HTMLButtonElement[] {
    return Array.from(listRef.current?.querySelectorAll<HTMLButtonElement>("button") ?? []).filter(
      (el) => !el.disabled,
    );
  }

  async function search() {
    const q = query.trim();
    if (q.length < 2) {
      setStatus("Enter at least 2 characters — e.g. a street or postcode.");
      setOpen(false);
      setResults([]);
      setSearched(false);
      return;
    }
    setLoading(true);
    setStatus(null);
    try {
      const data = await clientApi<{ results: AddressCandidate[] }>(
        `/api/address-search?q=${encodeURIComponent(q)}`,
      );
      setResults(data.results ?? []);
      setSearched(true);
      setOpen(true);
      setStatus(
        (data.results ?? []).length === 0
          ? "No matches — keep typing the address manually."
          : null,
      );
    } catch (e) {
      setResults([]);
      setSearched(true);
      setOpen(true);
      setStatus(
        `${errorMessage(e, "Address search failed.")} You can keep typing the address manually.`,
      );
    } finally {
      setLoading(false);
    }
  }

  function pick(candidate: AddressCandidate) {
    onSelect(candidate);
    setOpen(false);
    setResults([]);
    setQuery("");
    setSearched(false);
    setStatus("Address filled in — check the fields below.");
    inputRef.current?.focus();
  }

  function onInputKeyDown(e: ReactKeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") {
      // Inside a form — never submit while searching.
      e.preventDefault();
      if (!open && results.length > 0) {
        pick(results[0]!);
        return;
      }
      void search();
      return;
    }
    if (e.key === "Escape" && open) {
      e.preventDefault();
      setOpen(false);
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!open && searched) setOpen(true);
      // Focus lands via the open effect inside result buttons below.
      queueMicrotask(() => resultButtons()[0]?.focus());
    }
  }

  function onListKeyDown(e: ReactKeyboardEvent<HTMLDivElement>) {
    const items = resultButtons();
    if (items.length === 0) return;
    const idx = items.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === "ArrowDown") {
      e.preventDefault();
      items[(idx + 1) % items.length]?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (idx <= 0) {
        inputRef.current?.focus();
      } else {
        items[idx - 1]?.focus();
      }
    } else if (e.key === "Home") {
      e.preventDefault();
      items[0]?.focus();
    } else if (e.key === "End") {
      e.preventDefault();
      items[items.length - 1]?.focus();
    } else if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
      inputRef.current?.focus();
    }
  }

  return (
    <div className={cn("space-y-2", className)}>
      <div className="flex items-center gap-2">
        <Input
          ref={inputRef}
          id="c-address-search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onInputKeyDown}
          placeholder="12 High Street or BS1 4DJ"
          autoComplete="off"
          aria-label="Search address or postcode"
          className="flex-1"
        />
        <Button
          type="button"
          variant="secondary"
          size="md"
          onClick={() => void search()}
          loading={loading}
          loadingLabel="Searching…"
          icon={<Search className="size-4" aria-hidden />}
        >
          Find address
        </Button>
      </div>

      {open && results.length > 0 ? (
        <div
          ref={listRef}
          role="group"
          aria-label="Address search results"
          onKeyDown={onListKeyDown}
          className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm dark:border-zinc-700 dark:bg-zinc-900"
        >
          {results.map((candidate, i) => (
            <button
              key={`${candidate.label}-${i}`}
              type="button"
              onClick={() => pick(candidate)}
              className="flex min-h-11 w-full items-start gap-2 border-b border-slate-100 px-3 py-2.5 text-left text-sm text-slate-800 last:border-b-0 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary-600 dark:border-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-800"
            >
              <MapPin className="mt-0.5 size-4 shrink-0 text-slate-400 dark:text-zinc-500" aria-hidden />
              <span className="min-w-0 flex-1 break-words">{candidate.label}</span>
            </button>
          ))}
        </div>
      ) : null}

      {/* OSM attribution — required by Nominatim usage policy whenever results are shown. */}
      <p className="text-xs text-slate-400 dark:text-zinc-500">
        <a
          href="https://www.openstreetmap.org/copyright"
          target="_blank"
          rel="noopener noreferrer"
          className="underline underline-offset-2 hover:text-slate-600 dark:hover:text-zinc-300"
        >
          © OpenStreetMap contributors
        </a>
        {" · "}
        Postcodes.io
      </p>

      {/* Live status: empty/error message doubles as the announcement. */}
      {status && !loading ? (
        <p role="status" className="text-xs text-slate-500 dark:text-zinc-400">
          {status}
        </p>
      ) : null}
      {loading ? (
        <p role="status" className="text-xs text-slate-500 dark:text-zinc-400">
          Searching addresses…
        </p>
      ) : null}
    </div>
  );
}
