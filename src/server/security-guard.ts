import "server-only";

import { log } from "@/lib/log";

/**
 * Behavioural security guard — adaptive escalation ladder.
 *
 * Per-address (IP/fingerprint) in-memory state that escalates from
 * observation → throttle (429 + Retry-After) → temporary ban (5 min → 30 min
 * → 2 h → 24 h, doubling per strike) based on BEHAVIOUR signals, not just
 * volume. Signal weights: repeated auth failures and AI-cost spikes weigh far
 * more than plain request volume, and a successful sign-in earns a small
 * reward.
 *
 * In-memory only: state resets on redeploy and does not span instances —
 * acceptable for a single-instance deployment; the same rules port to a
 * Cloudflare Worker/KV when the app goes live behind the edge.
 */

type Level = "observe" | "throttle" | "ban";
type Signal = "auth-fail" | "auth-success" | "ai-spike" | "scan" | "generic";

interface Entry {
  hits: number;
  windowStart: number;
  level: Level;
  banUntil: number;
  strikes: number;
  lastSeen: number;
}

const WINDOW_MS = 60_000;
const IDLE_EXPIRE_MS = 10 * 60_000;
const STRIKE_RESET_MS = 24 * 60 * 60_000;
const MAX_ENTRIES = 10_000;

const THROTTLE_HITS = 40;
const BAN_HITS = 80;
const BAN_DURATIONS_MS = [5, 30, 120, 1440].map((m) => m * 60_000); // per strike

const SIGNAL_WEIGHT: Record<Signal, number> = {
  "auth-fail": 6,
  "ai-spike": 5,
  scan: 3,
  generic: 1,
  "auth-success": 0,
};

const store = new Map<string, Entry>();

export function guardKeyForIp(ip: string | null): string {
  return `ip:${(ip ?? "unknown").slice(0, 64)}`;
}

export function guardCheck(
  key: string,
  opts: { route?: string } = {},
): { allow: boolean; status: 429; level: Level; message: string; headers: Record<string, string> } {
  void opts;
  sweep();
  const now = Date.now();
  const entry = store.get(key);
  if (!entry) return { allow: true, status: 429, level: "observe", message: "", headers: {} };

  if (entry.level === "ban" && entry.banUntil > now) {
    const retryAfter = Math.max(1, Math.ceil((entry.banUntil - now) / 1000));
    return {
      allow: false,
      status: 429,
      level: "ban",
      message: "This address is temporarily blocked. Please try again later.",
      headers: { "retry-after": String(retryAfter) },
    };
  }

  if (entry.level === "throttle" && now - entry.windowStart < WINDOW_MS) {
    const retryAfter = Math.max(1, Math.ceil((entry.windowStart + WINDOW_MS - now) / 1000));
    return {
      allow: false,
      status: 429,
      level: "throttle",
      message: "Too many requests from this address. Please slow down.",
      headers: { "retry-after": String(retryAfter) },
    };
  }

  return { allow: true, status: 429, level: "observe", message: "", headers: {} };
}

export function guardNote(key: string, signal: Signal): void {
  sweep();
  const now = Date.now();
  const prev = store.get(key);
  const entry: Entry = prev ?? {
    hits: 0,
    windowStart: now,
    level: "observe",
    banUntil: 0,
    strikes: 0,
    lastSeen: now,
  };

  // Skip accounting while banned — the ban itself is the mitigation.
  if (entry.level === "ban" && entry.banUntil > now) return;

  // Fresh window?
  if (now - entry.windowStart >= WINDOW_MS) {
    entry.hits = 0;
    entry.windowStart = now;
  }

  // Reward window for good behaviour: a clean 24h resets strike history.
  if (now - entry.lastSeen >= STRIKE_RESET_MS) entry.strikes = 0;

  entry.hits = Math.max(0, entry.hits + SIGNAL_WEIGHT[signal]);
  entry.lastSeen = now;

  const prevLevel = entry.level;
  const prevBanUntil = entry.banUntil;
  const hitsBefore = entry.hits;

  if (entry.hits >= BAN_HITS) {
    entry.strikes += 1;
    const duration = BAN_DURATIONS_MS[Math.min(entry.strikes - 1, BAN_DURATIONS_MS.length - 1)];
    entry.level = "ban";
    entry.banUntil = now + duration;
    entry.hits = 0;
  } else if (entry.hits >= THROTTLE_HITS) {
    entry.level = "throttle";
  }

  store.set(key, entry);

  const LEVEL_RANK: Record<Level, number> = { observe: 0, throttle: 1, ban: 2 };
  const escalated =
    LEVEL_RANK[entry.level] > LEVEL_RANK[prevLevel] ||
    (entry.level === "ban" && entry.banUntil !== prevBanUntil);
  if (escalated) {
    log("warn", "guard.escalate", {
      key,
      prevLevel,
      level: entry.level,
      hits: hitsBefore,
      strikes: entry.strikes,
      bans: guardStats().bans,
      ...(entry.level === "ban" ? { banMinutes: Math.round((entry.banUntil - now) / 60_000) } : {}),
    });
  }
}

export function guardStats(): { entries: number; bans: number } {
  let bans = 0;
  for (const e of store.values()) if (e.level === "ban" && e.banUntil > Date.now()) bans += 1;
  return { entries: store.size, bans };
}

function sweep(): void {
  // Only sweep under memory pressure (store full). This preserves strike
  // history across ban periods — the escalation ladder depends on entries
  // persisting until STRIKE_RESET_MS (24h) elapses.
  if (store.size < MAX_ENTRIES) return;
  const now = Date.now();
  for (const [key, entry] of store) {
    if (now - entry.lastSeen > IDLE_EXPIRE_MS) store.delete(key);
  }
}

/** Test hook — clear all guard state. */
export function guardReset(): void {
  store.clear();
}