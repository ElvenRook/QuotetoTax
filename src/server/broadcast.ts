import "server-only";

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

// eslint-disable-next-line no-var
declare global {
  // eslint-disable-next-line no-var
  var __sseConnections: Map<string, Set<ReadableStreamDefaultController>> | undefined;
}

const connections: Map<string, Set<ReadableStreamDefaultController>> =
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
): () => void {
  if (!connections.has(businessId)) {
    connections.set(businessId, new Set());
  }
  connections.get(businessId)!.add(controller);
  // eslint-disable-next-line no-console
  console.log(`[sse] client added for business ${businessId} — total connections: ${connections.get(businessId)!.size}`);

  return () => {
    const set = connections.get(businessId);
    if (set) {
      set.delete(controller);
      if (set.size === 0) connections.delete(businessId);
    }
    // eslint-disable-next-line no-console
    console.log(`[sse] client removed for business ${businessId}`);
  };
}

/** Send a real-time event to all connected clients for a business. */
export function broadcast(businessId: string, event: RealtimeEvent): void {
  const set = connections.get(businessId);
  // eslint-disable-next-line no-console
  console.log(`[sse] broadcast to business ${businessId}: ${JSON.stringify(event)} — ${set ? set.size : 0} connections`);
  if (!set || set.size === 0) return;

  const data = formatSSE(event);
  const encoded = encoder().encode(data);

  for (const controller of set) {
    try {
      controller.enqueue(encoded);
    } catch (e) {
      // Controller was closed (client disconnected) — will be cleaned up
      // eslint-disable-next-line no-console
      console.log(`[sse] enqueue failed, removing dead connection:`, e);
      set.delete(controller);
    }
  }
}

/** Create a heartbeat interval that keeps SSE connections alive. Returns cleanup fn. */
export function startHeartbeat(): () => void {
  const interval = setInterval(() => {
    const ping = encoder().encode(": heartbeat\n\n");
    for (const [, set] of connections) {
      for (const controller of set) {
        try {
          controller.enqueue(ping);
        } catch {
          set.delete(controller);
        }
      }
    }
  }, HEARTBEAT_MS);

  return () => clearInterval(interval);
}
