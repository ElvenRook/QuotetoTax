import "server-only";

import { invalidateDash } from "@/server/dashboard-cache";

/**
 * In-memory SSE connection manager for real-time cross-device sync.
 *
 * Each business gets its own set of connections. When a mutation happens,
 * broadcast() sends an event to all connected clients for that business.
 *
 * This is single-instance only — fine for SQLite deployments.
 * For multi-instance, swap the Map for Redis pub/sub.
 *
 * NOTE: We store state on globalThis so it survives Turbopack HMR module
 * re-evaluation. Without this, each hot-reloaded route would get a fresh
 * Map and lose all registered clients.
 */

type RealtimeEvent = {
  type: string;
  domain: string;
  id?: string;
};

/** A registered connection: controller + optional auth re-validation. */
type Connection = {
  controller: ReadableStreamDefaultController;
  /** Return false to drop the connection (session revoked, ownership lost, …). */
  validate?: () => Promise<boolean>;
};

declare global {
  var __sseConnections: Map<string, Set<Connection>> | undefined;
}

const connections: Map<string, Set<Connection>> =
  globalThis.__sseConnections ?? (globalThis.__sseConnections = new Map());
const HEARTBEAT_MS = 30_000;

function encoder() {
  return new TextEncoder();
}

function formatSSE(event: RealtimeEvent): string {
  return `data: ${JSON.stringify(event)}\n\n`;
}

/** Register a new SSE client for a business. Returns a cleanup function. */
export function addClient(
  businessId: string,
  controller: ReadableStreamDefaultController,
  validate?: () => Promise<boolean>,
): () => void {
  if (!connections.has(businessId)) {
    connections.set(businessId, new Set());
  }
  const conn: Connection = { controller, validate };
  connections.get(businessId)!.add(conn);

  console.log(`[sse] client added for business ${businessId} — total connections: ${connections.get(businessId)!.size}`);

  return () => {
    const set = connections.get(businessId);
    if (set) {
      set.delete(conn);
      if (set.size === 0) connections.delete(businessId);
    }

    console.log(`[sse] client removed for business ${businessId}`);
  };
}

/** Send a real-time event to all connected clients for a business. */
export function broadcast(businessId: string, event: RealtimeEvent): void {
  // A mutation just happened for this business — drop cached dashboard reads
  // (before the no-connections early return) so the SSE-triggered refetch
  // sees fresh counts instead of waiting out the TTL (perf plan Phase 3).
  invalidateDash(businessId);

  const set = connections.get(businessId);

  console.log(`[sse] broadcast to business ${businessId}: ${JSON.stringify(event)} — ${set ? set.size : 0} connections`);
  if (!set || set.size === 0) return;

  const data = formatSSE(event);
  const encoded = encoder().encode(data);

  for (const conn of set) {
    try {
      conn.controller.enqueue(encoded);
    } catch (e) {
      // Controller was closed (client disconnected) — will be cleaned up

      console.log(`[sse] enqueue failed, removing dead connection:`, e);
      set.delete(conn);
    }
  }
}

function drop(set: Set<Connection>, conn: Connection, reason: string): void {
  set.delete(conn);
  try {
    conn.controller.close();
  } catch {
    // already closed
  }
  console.log(`[sse] dropped connection (${reason})`);
}

/**
 * Create a heartbeat interval that keeps SSE connections alive and
 * re-validates each connection's auth (R-10). Returns cleanup fn.
 */
export function startHeartbeat(): () => void {
  const interval = setInterval(() => {
    void (async () => {
      const ping = encoder().encode(": heartbeat\n\n");
      for (const [, set] of connections) {
        for (const conn of [...set]) {
          try {
            if (conn.validate && !(await conn.validate())) {
              drop(set, conn, "validation failed");
              continue;
            }
            conn.controller.enqueue(ping);
          } catch {
            set.delete(conn);
          }
        }
      }
      // prune empty business buckets
      for (const [key, set] of connections) {
        if (set.size === 0) connections.delete(key);
      }
    })();
  }, HEARTBEAT_MS);

  return () => clearInterval(interval);
}
