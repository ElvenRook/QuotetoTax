import { describe, expect, it, vi, afterEach, beforeEach } from "vitest";
import { clientApi, ClientApiError, errorMessage, fieldErrors, logClientError, NETWORK_ERROR_MESSAGE } from "@/lib/client-api";

const originalFetch = globalThis.fetch;

function mockFetch(impl: (url: string, init?: RequestInit) => Promise<Response>) {
  globalThis.fetch = vi.fn(impl) as unknown as typeof fetch;
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", "x-request-id": "req-123" },
  });
}

function caughtError(p: Promise<unknown>): Promise<ClientApiError> {
  return p.then(
    () => Promise.reject(new Error("expected the promise to reject")),
    (e) => e as ClientApiError,
  );
}

afterEach(() => {
  globalThis.fetch = originalFetch;
});

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("clientApi", () => {
  it("returns the unwrapped data from a successful envelope", async () => {
    mockFetch(async () => jsonResponse({ ok: true, data: { id: "1", name: "Alice" } }));
    const result = await clientApi<{ id: string; name: string }>("/api/clients");
    expect(result).toEqual({ id: "1", name: "Alice" });
  });

  it("throws ClientApiError with the server message/status/details on a non-2xx", async () => {
    mockFetch(async () =>
      jsonResponse(
        { ok: false, error: "Invalid input", details: { name: ["Required"] } },
        400,
      ),
    );
    const err = await caughtError(clientApi("/api/clients", { method: "POST", body: "{}" }));
    expect(err).toBeInstanceOf(ClientApiError);
    expect(err.message).toBe("Invalid input");
    expect(err.status).toBe(400);
    expect(err.details).toEqual({ name: ["Required"] });
  });

  it("throws status 0 with a friendly message on network failure", async () => {
    mockFetch(async () => {
      throw new TypeError("Failed to fetch");
    });
    const err = await caughtError(clientApi("/api/clients"));
    expect(err).toBeInstanceOf(ClientApiError);
    expect(err.status).toBe(0);
    expect(err.message).toBe(NETWORK_ERROR_MESSAGE);
  });

  it("throws on a 2xx with a non-JSON body", async () => {
    mockFetch(async () => new Response("<html>oops</html>", { status: 200 }));
    const err = await caughtError(clientApi("/api/clients"));
    expect(err).toBeInstanceOf(ClientApiError);
    expect(err.status).toBe(200);
    expect(err.message).toBe(NETWORK_ERROR_MESSAGE);
  });

  it("throws with a generic message on a 2xx that is not an envelope", async () => {
    mockFetch(async () => jsonResponse({ ok: false }, 200));
    const err = await caughtError(clientApi("/api/clients"));
    expect(err).toBeInstanceOf(ClientApiError);
    expect(err.message).toBe(NETWORK_ERROR_MESSAGE);
  });

  it("captures the x-request-id header", async () => {
    mockFetch(async () => jsonResponse({ ok: false, error: "Nope" }, 404));
    const err = await caughtError(clientApi("/api/clients"));
    expect(err.requestId).toBe("req-123");
  });
});

describe("clientApi content-type (BS-02)", () => {
  it("defaults a JSON string body to application/json", async () => {
    let captured: RequestInit | undefined;
    mockFetch(async (_url, init) => {
      captured = init;
      return jsonResponse({ ok: true, data: 1 });
    });
    await clientApi("/api/clients", { method: "POST", body: JSON.stringify({ name: "A" }) });
    expect(new Headers(captured?.headers).get("content-type")).toBe("application/json");
  });

  it("preserves an explicitly set content-type", async () => {
    let captured: RequestInit | undefined;
    mockFetch(async (_url, init) => {
      captured = init;
      return jsonResponse({ ok: true, data: 1 });
    });
    await clientApi("/api/clients/import", {
      method: "POST",
      body: "name,email\nA,a@b.c",
      headers: { "content-type": "text/csv" },
    });
    expect(new Headers(captured?.headers).get("content-type")).toBe("text/csv");
  });

  it("does not inject a content-type for FormData bodies", async () => {
    let captured: RequestInit | undefined;
    mockFetch(async (_url, init) => {
      captured = init;
      return jsonResponse({ ok: true, data: 1 });
    });
    await clientApi("/api/upload", { method: "POST", body: new FormData() });
    expect(captured?.headers).toBeUndefined();
  });

  it("does not add a content-type when there is no body", async () => {
    let captured: RequestInit | undefined;
    mockFetch(async (_url, init) => {
      captured = init;
      return jsonResponse({ ok: true, data: 1 });
    });
    await clientApi("/api/recurring-invoices/sweep", { method: "POST" });
    expect(captured?.headers).toBeUndefined();
  });
});

describe("errorMessage", () => {
  it("prefers an Error message", () => {
    expect(errorMessage(new Error("boom"), "fallback")).toBe("boom");
  });

  it("uses the fallback for non-Error values", () => {
    expect(errorMessage("boom", "fallback")).toBe("fallback");
    expect(errorMessage(null, "fallback")).toBe("fallback");
  });
});

describe("fieldErrors", () => {
  it("extracts the per-field map from a ClientApiError carrying details", () => {
    const err = new ClientApiError("Invalid input", 400, { name: ["Required"], email: ["Not a valid email", "Too long"] });
    expect(fieldErrors(err)).toEqual({ name: ["Required"], email: ["Not a valid email", "Too long"] });
  });

  it("normalises string details into single-element arrays", () => {
    const err = new ClientApiError("Invalid input", 400, { name: "Required" });
    expect(fieldErrors(err)).toEqual({ name: ["Required"] });
  });

  it("returns null for non-ClientApiError values", () => {
    expect(fieldErrors(new Error("boom"))).toBeNull();
    expect(fieldErrors(null)).toBeNull();
  });

  it("returns null when details are missing or not a field map", () => {
    expect(fieldErrors(new ClientApiError("nope", 400))).toBeNull();
    expect(fieldErrors(new ClientApiError("nope", 400, "just a string"))).toBeNull();
    expect(fieldErrors(new ClientApiError("nope", 400, []))).toBeNull();
    expect(fieldErrors(new ClientApiError("nope", 400, {}))).toBeNull();
  });
});

describe("logClientError", () => {
  it("reports the request context via console.error", () => {
    logClientError(new ClientApiError("boom", 500, undefined, "req-1"), { url: "/api/x", method: "POST", status: 500, requestId: "req-1" });
    expect(console.error).toHaveBeenCalledTimes(1);
    expect(console.error).toHaveBeenCalledWith("[api]", "POST", "/api/x", "status=500", "requestId=req-1", "boom");
  });

  it("never throws even if console.error is unavailable", () => {
    expect(() => logClientError("oops", { url: "/api/x" })).not.toThrow();
  });
});