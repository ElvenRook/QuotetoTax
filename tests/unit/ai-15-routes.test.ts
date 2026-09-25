/**
 * §15 AI / LLM security regression guards — route level.
 *
 * AI-01 privacy mode blocks floor-plan detection before any state change,
 * AI-02 guard escalation on AI rate-limit rejects + daily quota 429,
 * AI-04 action-mapped permissions on /api/ai,
 * AI-07 bounded floor-plan inputs.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import type { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  requireOrg: vi.fn(),
  authorizeOrg: vi.fn(),
  writeAudit: vi.fn(),
  guardCheck: vi.fn(),
  guardNote: vi.fn(),
  guardKeyForIp: vi.fn(),
  settingsFindUnique: vi.fn(),
  aiGenerationCount: vi.fn(),
  aiGenerationCreate: vi.fn(),
  aiGenerationUpdateMany: vi.fn(),
  runAiAction: vi.fn(),
  recordAiGeneration: vi.fn(),
  assertAiDailyQuota: vi.fn(),
  getQuoteForOwner: vi.fn(),
  getInvoiceForOwner: vi.fn(),
  getFloorPlan: vi.fn(),
  updateFloorPlanStatus: vi.fn(),
  saveDetectedRooms: vi.fn(),
  updateCalibration: vi.fn(),
  detectRoomsFromFloorPlan: vi.fn(),
  generateTradeItemsFromRooms: vi.fn(),
  isAiConfigured: vi.fn(),
}));

vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-request-id": "test" }),
  cookies: async () => ({ get: () => undefined }),
}));
vi.mock("@/server/org", () => ({ requireOrg: mocks.requireOrg }));
vi.mock("@/server/authorize-org", () => ({ authorizeOrg: mocks.authorizeOrg }));
vi.mock("@/server/audit", () => ({ writeAudit: mocks.writeAudit }));
vi.mock("@/server/security-guard", () => ({
  guardCheck: mocks.guardCheck,
  guardNote: mocks.guardNote,
  guardKeyForIp: mocks.guardKeyForIp,
}));
vi.mock("@/server/db", () => ({
  db: {
    businessSettings: { findUnique: mocks.settingsFindUnique },
    aiGeneration: {
      count: mocks.aiGenerationCount,
      create: mocks.aiGenerationCreate,
      updateMany: mocks.aiGenerationUpdateMany,
    },
  },
}));
vi.mock("@/server/quotations", () => ({ getQuoteForOwner: mocks.getQuoteForOwner }));
vi.mock("@/server/invoices", () => ({ getInvoiceForOwner: mocks.getInvoiceForOwner }));
vi.mock("@/server/floor-plans", () => ({
  getFloorPlan: mocks.getFloorPlan,
  updateFloorPlanStatus: mocks.updateFloorPlanStatus,
  saveDetectedRooms: mocks.saveDetectedRooms,
  updateCalibration: mocks.updateCalibration,
}));
vi.mock("@/server/ai/floor-plan", () => ({
  detectRoomsFromFloorPlan: mocks.detectRoomsFromFloorPlan,
  generateTradeItemsFromRooms: mocks.generateTradeItemsFromRooms,
}));
vi.mock("@/server/ai/service", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/server/ai/service")>();
  return {
    ...actual,
    runAiAction: mocks.runAiAction,
    recordAiGeneration: mocks.recordAiGeneration,
    assertAiDailyQuota: mocks.assertAiDailyQuota,
  };
});
vi.mock("@/lib/env", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/env")>();
  return { ...actual, isAiConfigured: mocks.isAiConfigured };
});

import { POST as aiPost } from "@/app/api/ai/route";
import { POST as detectPost } from "@/app/api/quotations/[id]/floor-plan/detect/route";
import { POST as generatePost } from "@/app/api/quotations/[id]/floor-plan/generate/route";
import { ApiError } from "@/server/errors";

function post(url: string, body: unknown, opts: { ip?: string; raw?: string } = {}): NextRequest {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (opts.ip) headers["x-forwarded-for"] = opts.ip;
  return new Request(url, {
    method: "POST",
    headers,
    body: opts.raw ?? JSON.stringify(body),
  }) as unknown as NextRequest;
}

function orgCtx(userId: string, memberId: string) {
  return {
    session: { user: { id: userId } },
    orgId: "org-1",
    role: "owner",
    memberId,
    businessId: "biz-1",
    business: {},
    customPermissions: [],
    activeTeamId: null,
    uaChanged: false,
  } as unknown as Awaited<ReturnType<typeof import("@/server/org").requireOrg>>;
}

function params(id: string) {
  return { params: Promise.resolve({ id }) };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireOrg.mockResolvedValue(orgCtx("u1", "m1"));
  mocks.authorizeOrg.mockReset();
  mocks.writeAudit.mockResolvedValue(undefined);
  mocks.guardKeyForIp.mockImplementation((ip: string) => `ip:${ip ?? "unknown"}`);
  mocks.guardNote.mockReset();
  mocks.guardCheck.mockReset().mockReturnValue({
    allow: true,
    status: 429,
    level: "observe",
    message: "",
    headers: {},
  });
  mocks.settingsFindUnique.mockResolvedValue({ aiPrivacyMode: false });
  mocks.runAiAction.mockResolvedValue({ output: { title: "Job", description: "Desc", lineItems: [] }, raw: "{}" });
  mocks.recordAiGeneration.mockResolvedValue(undefined);
  mocks.assertAiDailyQuota.mockResolvedValue(undefined);
  mocks.isAiConfigured.mockReset().mockReturnValue(false);
  mocks.getQuoteForOwner.mockReset();
  mocks.getInvoiceForOwner.mockReset();
  mocks.getFloorPlan.mockReset().mockResolvedValue({
    id: "fp-1",
    quotationId: "q1",
    status: "READY",
    rooms: [{ id: "room_1" }],
    storagePath: "floor-plans/x.png",
    mimeType: "image/png",
    calibrationScalePxPerM: null,
  });
  mocks.updateFloorPlanStatus.mockReset().mockResolvedValue(undefined);
  mocks.saveDetectedRooms.mockReset().mockResolvedValue(undefined);
  mocks.updateCalibration.mockReset().mockResolvedValue(undefined);
  mocks.detectRoomsFromFloorPlan.mockReset().mockResolvedValue({
    rooms: [{ id: "room_1", name: "Hall" }],
    model: "vision-ai",
    raw: "{}",
    prompt: "Detect all rooms…",
  });
  mocks.generateTradeItemsFromRooms.mockReset().mockResolvedValue({ lineItems: [] });
});

// ---------------------------------------------------------------------------
// AI-04 — /api/ai permission follows the action
// ---------------------------------------------------------------------------

describe("AI-04 /api/ai action permissions", () => {
  it("requires invoice:read for invoice-flavoured actions", async () => {
    const res = await aiPost(post("http://localhost/api/ai", { action: "draftChaser" }, { ip: "203.0.113.10" }));
    expect(res.status).toBe(200);
    expect(mocks.authorizeOrg).toHaveBeenCalledWith(expect.anything(), "invoice:read");
    expect(mocks.authorizeOrg).not.toHaveBeenCalledWith(expect.anything(), "quotation:create");
  });

  it("requires quotation:create for quotation actions", async () => {
    const res = await aiPost(post("http://localhost/api/ai", { action: "generateQuote" }, { ip: "203.0.113.11" }));
    expect(res.status).toBe(200);
    expect(mocks.authorizeOrg).toHaveBeenCalledWith(expect.anything(), "quotation:create");
  });
});

// ---------------------------------------------------------------------------
// AI-02 — cost abuse controls
// ---------------------------------------------------------------------------

describe("AI-02 cost abuse controls", () => {
  it("429s from the daily quota before any provider call", async () => {
    mocks.isAiConfigured.mockReturnValue(true);
    mocks.assertAiDailyQuota.mockRejectedValue(new ApiError("Daily AI limit reached (200).", 429));

    const res = await aiPost(post("http://localhost/api/ai", { action: "generateQuote" }, { ip: "203.0.113.12" }));

    expect(res.status).toBe(429);
    expect(mocks.runAiAction).not.toHaveBeenCalled();
    expect(mocks.recordAiGeneration).not.toHaveBeenCalled();
  });

  it("weighs AI rate-limit rejects into the behavioural guard as an ai-spike", async () => {
    const ip = "203.0.113.13";
    const body = { action: "generateQuote" };

    for (let i = 0; i < 30; i++) {
      const res = await aiPost(post("http://localhost/api/ai", body, { ip }));
      expect(res.status).toBe(200);
    }

    const blocked = await aiPost(post("http://localhost/api/ai", body, { ip }));
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("Retry-After")).toBeTruthy();
    expect(mocks.guardNote).toHaveBeenCalledWith(`ip:${ip}`, "ai-spike");
  });

  it("blocks a banned address outright (guardCheck) before generation", async () => {
    mocks.guardCheck.mockReturnValue({
      allow: false,
      status: 429,
      level: "ban",
      message: "This address is temporarily blocked.",
      headers: { "retry-after": "300" },
    });

    const res = await aiPost(post("http://localhost/api/ai", { action: "generateQuote" }, { ip: "203.0.113.14" }));

    expect(res.status).toBe(429);
    expect(mocks.authorizeOrg).not.toHaveBeenCalled();
    expect(mocks.runAiAction).not.toHaveBeenCalled();
    expect(mocks.writeAudit).toHaveBeenCalledWith(
      expect.objectContaining({ action: "ai.guard_blocked" }),
    );
  });
});

// ---------------------------------------------------------------------------
// AI-01 — privacy mode blocks vision detection
// ---------------------------------------------------------------------------

describe("AI-01 floor-plan detection privacy mode", () => {
  it("409s before the floor plan is marked DETECTING and never calls vision", async () => {
    mocks.requireOrg.mockResolvedValue(orgCtx("u-priv", "m-priv"));
    mocks.settingsFindUnique.mockResolvedValue({ aiPrivacyMode: true });

    const res = await detectPost(
      post("http://localhost/api/quotations/q1/floor-plan/detect", {}, { ip: "203.0.113.20" }),
      params("q1"),
    );

    expect(res.status).toBe(409);
    expect(mocks.updateFloorPlanStatus).not.toHaveBeenCalled();
    expect(mocks.detectRoomsFromFloorPlan).not.toHaveBeenCalled();
    expect(mocks.assertAiDailyQuota).not.toHaveBeenCalled();
  });

  it("429s a banned address before touching floor-plan state", async () => {
    mocks.requireOrg.mockResolvedValue(orgCtx("u-ban", "m-ban"));
    mocks.guardCheck.mockReturnValue({
      allow: false,
      status: 429,
      level: "throttle",
      message: "Too many requests from this address.",
      headers: { "retry-after": "60" },
    });

    const res = await detectPost(
      post("http://localhost/api/quotations/q1/floor-plan/detect", {}, { ip: "203.0.113.21" }),
      params("q1"),
    );

    expect(res.status).toBe(429);
    expect(mocks.updateFloorPlanStatus).not.toHaveBeenCalled();
    expect(mocks.detectRoomsFromFloorPlan).not.toHaveBeenCalled();
  });

  it("weighs detection rate-limit rejects into the guard as an ai-spike", async () => {
    mocks.requireOrg.mockResolvedValue(orgCtx("u-drl", "m-drl"));
    const ip = "203.0.113.22";

    for (let i = 0; i < 5; i++) {
      const res = await detectPost(
        post("http://localhost/api/quotations/q1/floor-plan/detect", {}, { ip }),
        params("q1"),
      );
      expect(res.status).toBe(200);
    }

    const blocked = await detectPost(
      post("http://localhost/api/quotations/q1/floor-plan/detect", {}, { ip }),
      params("q1"),
    );
    expect(blocked.status).toBe(429);
    expect(mocks.guardNote).toHaveBeenCalledWith(`ip:${ip}`, "ai-spike");
  });

  it("runs the daily quota before detection on the online path", async () => {
    mocks.requireOrg.mockResolvedValue(orgCtx("u-quota", "m-quota"));
    mocks.isAiConfigured.mockReturnValue(true);

    const res = await detectPost(
      post("http://localhost/api/quotations/q1/floor-plan/detect", {}, { ip: "203.0.113.23" }),
      params("q1"),
    );

    expect(res.status).toBe(200);
    expect(mocks.assertAiDailyQuota).toHaveBeenCalledWith("biz-1", expect.objectContaining({ userId: "u-quota" }));
    expect(mocks.recordAiGeneration).toHaveBeenCalledWith(
      expect.objectContaining({ type: "DETECT_FLOOR_PLAN", status: "SUCCESS" }),
    );
  });

  it("429s from the quota without flipping the plan into DETECTING", async () => {
    mocks.requireOrg.mockResolvedValue(orgCtx("u-quota2", "m-quota2"));
    mocks.isAiConfigured.mockReturnValue(true);
    mocks.assertAiDailyQuota.mockRejectedValue(new ApiError("Daily AI limit reached (200).", 429));

    const res = await detectPost(
      post("http://localhost/api/quotations/q1/floor-plan/detect", {}, { ip: "203.0.113.24" }),
      params("q1"),
    );

    expect(res.status).toBe(429);
    expect(mocks.updateFloorPlanStatus).not.toHaveBeenCalled();
    expect(mocks.detectRoomsFromFloorPlan).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// AI-07 — bounded floor-plan inputs
// ---------------------------------------------------------------------------

describe("AI-07 floor-plan input bounds", () => {
  it("rejects a non-finite calibration scale (JSON 1e999 parses as Infinity)", async () => {
    mocks.requireOrg.mockResolvedValue(orgCtx("u-b1", "m-b1"));

    const res = await detectPost(
      post(
        "http://localhost/api/quotations/q1/floor-plan/detect",
        {},
        { ip: "203.0.113.30", raw: '{"calibrationScalePxPerM":1e999}' },
      ),
      params("q1"),
    );

    expect(res.status).toBe(422);
    expect(mocks.detectRoomsFromFloorPlan).not.toHaveBeenCalled();
  });

  it("rejects an over-long calibration note", async () => {
    mocks.requireOrg.mockResolvedValue(orgCtx("u-b2", "m-b2"));

    const res = await detectPost(
      post("http://localhost/api/quotations/q1/floor-plan/detect", {
        calibrationScalePxPerM: 10,
        calibrationNote: "x".repeat(501),
      }, { ip: "203.0.113.31" }),
      params("q1"),
    );

    expect(res.status).toBe(422);
    expect(mocks.detectRoomsFromFloorPlan).not.toHaveBeenCalled();
  });

  it("rejects non-finite room geometry so NaN can't poison generator maths", async () => {
    mocks.requireOrg.mockResolvedValue(orgCtx("u-b3", "m-b3"));

    const res = await generatePost(
      post(
        "http://localhost/api/quotations/q1/floor-plan/generate",
        {},
        {
          ip: "203.0.113.32",
          raw: JSON.stringify({
            rooms: [{
              id: "room_1", name: "Hall", type: "hallway",
              areaM2: 1e999, perimeterM: 12, wallAreaM2: 30, ceilingHeightM: 2.4,
              widthM: 3, lengthM: 4, doorCount: 1, windowCount: 1,
              windowAreaM2: 1.2, confidence: 0.9,
            }],
          }),
        },
      ),
      params("q1"),
    );

    expect(res.status).toBe(422);
    expect(mocks.generateTradeItemsFromRooms).not.toHaveBeenCalled();
  });

  it("still accepts a realistic room payload", async () => {
    mocks.requireOrg.mockResolvedValue(orgCtx("u-b4", "m-b4"));

    const res = await generatePost(
      post("http://localhost/api/quotations/q1/floor-plan/generate", {
        rooms: [{
          id: "room_1", name: "Hall", type: "hallway",
          areaM2: 12, perimeterM: 14, wallAreaM2: 34, ceilingHeightM: 2.4,
          widthM: 3, lengthM: 4, doorCount: 1, windowCount: 2,
          windowAreaM2: 1.2, confidence: 0.9,
        }],
      }, { ip: "203.0.113.33" }),
      params("q1"),
    );

    expect(res.status).toBe(200);
    expect(mocks.generateTradeItemsFromRooms).toHaveBeenCalledOnce();
  });
});
