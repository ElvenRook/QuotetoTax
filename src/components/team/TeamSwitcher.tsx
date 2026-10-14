"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import { Users, Check, ChevronDown, Loader2, Globe } from "lucide-react";
import { clientApi } from "@/lib/client-api";
import { cn } from "@/lib/cn";
import { useDropdownKeys } from "@/components/ui/use-dropdown-keys";

interface Team {
  id: string;
  name: string;
  memberCount: number;
  createdAt: string;
}

interface TeamsResponse {
  teams: Team[];
  activeTeamId: string | null;
}

export function TeamSwitcher() {
  const router = useRouter();
  const [teams, setTeams] = useState<Team[]>([]);
  const [activeTeamId, setActiveTeamId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [switching, setSwitching] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const { onContainerKeyDown } = useDropdownKeys({
    open,
    setOpen,
    containerRef: ref,
    triggerRef,
  });

  const loadTeams = useCallback(async () => {
    try {
      const data = await clientApi<TeamsResponse>("/api/team/teams");
      setTeams(data.teams);
      setActiveTeamId(data.activeTeamId);
    } catch {
      // silently fail — user may not have any teams
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTeams(); // eslint-disable-line react-hooks/set-state-in-effect
  }, [loadTeams]);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    if (open) {
      document.addEventListener("mousedown", handleClickOutside);
      return () => document.removeEventListener("mousedown", handleClickOutside);
    }
  }, [open]);

  const currentTeam = teams.find((t) => t.id === activeTeamId);

  async function handleSwitch(teamId: string | null) {
    if (teamId === activeTeamId) {
      setOpen(false);
      return;
    }
    setSwitching(teamId ?? "all");
    try {
      const data = await clientApi<{ activeTeamId: string | null }>("/api/team/active", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ teamId }),
      });
      setActiveTeamId(data.activeTeamId);
      setOpen(false);
      router.refresh();
    } catch {
      // silently fail — team switch is non-critical
    } finally {
      setSwitching(null);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center gap-2 px-3 py-2">
        <Loader2 className="size-4 animate-spin text-text-muted" />
        <span className="text-xs text-text-muted">Loading teams…</span>
      </div>
    );
  }

  if (teams.length === 0) return null;

  return (
    <div ref={ref} className="relative" onKeyDown={onContainerKeyDown}>
      {/* Trigger */}
      <button
        type="button"
        ref={triggerRef}
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={cn(
          "flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left transition-colors",
          "hover:bg-slate-100 dark:hover:bg-zinc-800",
          open && "bg-slate-100 dark:bg-zinc-800",
        )}
      >
        <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600 dark:bg-zinc-800 dark:text-zinc-400">
          <Users className="size-4" aria-hidden />
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-slate-900 dark:text-zinc-100">
            {currentTeam?.name ?? "All Teams"}
          </p>
          <p className="truncate text-xs text-text-muted">
            {currentTeam ? `${currentTeam.memberCount} member${currentTeam.memberCount !== 1 ? "s" : ""}` : "Viewing all"}
          </p>
        </div>
        <ChevronDown
          className={cn(
            "size-4 shrink-0 text-text-muted transition-transform dark:text-zinc-400",
            open && "rotate-180",
          )}
          aria-hidden
        />
      </button>

      {/* Dropdown */}
      {open ? (
        <div
          role="listbox" aria-orientation="vertical"
          aria-label="Teams"
          className="absolute left-0 right-0 top-full z-40 mt-1 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg dark:border-zinc-800 dark:bg-zinc-900"
        >
          <div className="max-h-60 overflow-y-auto p-1">
            {/* All Teams option */}
            <button
              type="button"
              role="option"
              aria-selected={activeTeamId === null}
              disabled={switching !== null}
              onClick={() => handleSwitch(null)}
              className={cn(
                "flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm transition-colors",
                activeTeamId === null
                  ? "bg-primary-50 text-primary-800 dark:bg-primary-900/40 dark:text-primary-300"
                  : "text-slate-700 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800",
              )}
            >
              <div className="flex size-7 shrink-0 items-center justify-center rounded-md bg-slate-100 dark:bg-zinc-800">
                <Globe className="size-3.5 text-slate-500 dark:text-zinc-400" aria-hidden />
              </div>
              <span className="min-w-0 flex-1 truncate font-medium">All Teams</span>
              {activeTeamId === null ? (
                <Check className="size-4 shrink-0 text-primary-600 dark:text-primary-400" aria-label="Active" />
              ) : null}
              {switching === "all" ? (
                <Loader2 className="size-4 shrink-0 animate-spin text-text-muted" />
              ) : null}
            </button>

            {teams.map((team) => {
              const isActive = team.id === activeTeamId;
              const isSwitching = switching === team.id;
              return (
                <button
                  key={team.id}
                  type="button"
                  role="option"
                  aria-selected={isActive}
                  disabled={isSwitching}
                  onClick={() => handleSwitch(team.id)}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm transition-colors",
                    isActive
                      ? "bg-primary-50 text-primary-800 dark:bg-primary-900/40 dark:text-primary-300"
                      : "text-slate-700 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800",
                  )}
                >
                  <div className="flex size-7 shrink-0 items-center justify-center rounded-md bg-slate-100 dark:bg-zinc-800">
                    <Users className="size-3.5 text-slate-500 dark:text-zinc-400" aria-hidden />
                  </div>
                  <div className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{team.name}</span>
                    <span className="block text-xs text-text-muted">
                      {team.memberCount} member{team.memberCount !== 1 ? "s" : ""}
                    </span>
                  </div>
                  {isActive ? (
                    <Check className="size-4 shrink-0 text-primary-600 dark:text-primary-400" aria-label="Active" />
                  ) : null}
                  {isSwitching ? (
                    <Loader2 className="size-4 shrink-0 animate-spin text-text-muted" />
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}

/**
 * Compact mobile version — just the team name with a chevron,
 * designed for the top bar.
 */
export function TeamSwitcherMobile() {
  const router = useRouter();
  const [teams, setTeams] = useState<Team[]>([]);
  const [activeTeamId, setActiveTeamId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [switching, setSwitching] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const { onContainerKeyDown } = useDropdownKeys({
    open,
    setOpen,
    containerRef: ref,
    triggerRef,
  });

  const loadTeams = useCallback(async () => {
    try {
      const data = await clientApi<TeamsResponse>("/api/team/teams");
      setTeams(data.teams);
      setActiveTeamId(data.activeTeamId);
    } catch {
      // silently fail
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTeams(); // eslint-disable-line react-hooks/set-state-in-effect
  }, [loadTeams]);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    if (open) {
      document.addEventListener("mousedown", handleClickOutside);
      return () => document.removeEventListener("mousedown", handleClickOutside);
    }
  }, [open]);

  const currentTeam = teams.find((t) => t.id === activeTeamId);

  if (loading || teams.length === 0) return null;

  async function handleSwitch(teamId: string | null) {
    if (teamId === activeTeamId) {
      setOpen(false);
      return;
    }
    setSwitching(teamId ?? "all");
    try {
      const data = await clientApi<{ activeTeamId: string | null }>("/api/team/active", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ teamId }),
      });
      setActiveTeamId(data.activeTeamId);
      setOpen(false);
      router.refresh();
    } catch {
      // silently fail
    } finally {
      setSwitching(null);
    }
  }

  return (
    <div ref={ref} className="relative" onKeyDown={onContainerKeyDown}>
      <button
        type="button"
        ref={triggerRef}
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={cn(
          "flex items-center gap-1 rounded-lg px-2 py-1.5 text-left transition-colors",
          "hover:bg-slate-100 dark:hover:bg-zinc-800",
          open && "bg-slate-100 dark:bg-zinc-800",
        )}
      >
        <Users className="size-4 shrink-0 text-slate-500 dark:text-zinc-400" aria-hidden />
        <span className="max-w-[100px] truncate text-xs font-medium text-slate-700 dark:text-zinc-300">
          {currentTeam?.name ?? "All Teams"}
        </span>
        <ChevronDown
          className={cn(
            "size-3 shrink-0 text-text-muted transition-transform dark:text-zinc-400",
            open && "rotate-180",
          )}
          aria-hidden
        />
      </button>

      {open ? (
        <div
          role="listbox" aria-orientation="vertical"
          aria-label="Teams"
          className="absolute right-0 top-full z-50 mt-1 w-56 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg dark:border-zinc-800 dark:bg-zinc-900"
        >
          <div className="max-h-60 overflow-y-auto p-1">
            {/* All Teams option */}
            <button
              type="button"
              role="option"
              aria-selected={activeTeamId === null}
              disabled={switching !== null}
              onClick={() => handleSwitch(null)}
              className={cn(
                "flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm transition-colors",
                activeTeamId === null
                  ? "bg-primary-50 text-primary-800 dark:bg-primary-900/40 dark:text-primary-300"
                  : "text-slate-700 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800",
              )}
            >
              <Globe className="size-3.5 text-slate-500 dark:text-zinc-400" aria-hidden />
              <span className="min-w-0 flex-1 truncate">All Teams</span>
              {activeTeamId === null ? (
                <Check className="size-4 shrink-0 text-primary-600 dark:text-primary-400" />
              ) : null}
              {switching === "all" ? (
                <Loader2 className="size-4 shrink-0 animate-spin text-text-muted" />
              ) : null}
            </button>

            {teams.map((team) => {
              const isActive = team.id === activeTeamId;
              const isSwitching = switching === team.id;
              return (
                <button
                  key={team.id}
                  type="button"
                  role="option"
                  aria-selected={isActive}
                  disabled={isSwitching}
                  onClick={() => handleSwitch(team.id)}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm transition-colors",
                    isActive
                      ? "bg-primary-50 text-primary-800 dark:bg-primary-900/40 dark:text-primary-300"
                      : "text-slate-700 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800",
                  )}
                >
                  <Users className="size-3.5 text-slate-500 dark:text-zinc-400" aria-hidden />
                  <span className="min-w-0 flex-1 truncate">{team.name}</span>
                  {isActive ? (
                    <Check className="size-4 shrink-0 text-primary-600 dark:text-primary-400" />
                  ) : null}
                  {isSwitching ? (
                    <Loader2 className="size-4 shrink-0 animate-spin text-text-muted" />
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}
