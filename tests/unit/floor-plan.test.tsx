// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

const mockClientApi = vi.fn();
vi.mock("@/lib/client-api", () => ({
  clientApi: (...args: unknown[]) => mockClientApi(...args),
  errorMessage: (e: unknown, fallback = "Error") =>
    e instanceof Error ? e.message : fallback,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
}));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeRoom(overrides: Partial<import("@/components/quote/FloorPlanRoomList").DetectedRoom> = {}) {
  return {
    id: `room-${Math.random().toString(36).slice(2, 8)}`,
    name: "Bedroom 1",
    type: "bedroom",
    areaM2: 12.5,
    perimeterM: 14.2,
    wallAreaM2: 34.0,
    ceilingHeightM: 2.4,
    widthM: 3.5,
    lengthM: 3.6,
    doorCount: 1,
    windowCount: 2,
    windowAreaM2: 2.4,
    confidence: 0.85,
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// FloorPlanRoomList
// ---------------------------------------------------------------------------

import { FloorPlanRoomList } from "@/components/quote/FloorPlanRoomList";

describe("FloorPlanRoomList", () => {
  it("renders empty state when no rooms", () => {
    render(<FloorPlanRoomList rooms={[]} onChange={vi.fn()} />);
    expect(screen.getByText("No rooms detected yet.")).toBeTruthy();
  });

  it("renders room table with correct data", () => {
    const rooms = [
      makeRoom({ name: "Kitchen", type: "kitchen", areaM2: 15.0, doorCount: 1, windowCount: 1 }),
      makeRoom({ id: "r2", name: "Bathroom", type: "bathroom", areaM2: 4.5, doorCount: 1, windowCount: 0 }),
    ];
    render(<FloorPlanRoomList rooms={rooms} onChange={vi.fn()} />);

    expect(screen.getByText("2 rooms detected")).toBeTruthy();
    expect(screen.getByText("19.5 m² total")).toBeTruthy();
    // "Kitchen" appears twice: room type badge + room name
    expect(screen.getAllByText("Kitchen").length).toBe(2);
    expect(screen.getAllByText("Bathroom").length).toBe(2);
  });

  it("calls onChange with room removed when delete clicked", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const rooms = [makeRoom({ id: "r1" }), makeRoom({ id: "r2", name: "Bathroom" })];

    render(<FloorPlanRoomList rooms={rooms} onChange={onChange} />);

    // Hover to reveal delete button
    const row = screen.getByText("Bedroom 1").closest("tr")!;
    fireEvent.mouseEnter(row);

    const deleteButtons = screen.getAllByRole("button").filter(
      (b) => b.querySelector(".lucide-trash-2") !== null,
    );
    await user.click(deleteButtons[0]);

    expect(onChange).toHaveBeenCalledWith([
      expect.objectContaining({ id: "r2", name: "Bathroom" }),
    ]);
  });

  it("shows low confidence warning", () => {
    const rooms = [makeRoom({ confidence: 0.5 })];
    render(<FloorPlanRoomList rooms={rooms} onChange={vi.fn()} />);
    expect(screen.getByText("1 low confidence")).toBeTruthy();
  });

  it("hides action column in readonly mode", () => {
    const rooms = [makeRoom()];
    const { container } = render(<FloorPlanRoomList rooms={rooms} onChange={vi.fn()} readonly />);

    // No edit/delete buttons in readonly
    const buttons = container.querySelectorAll("button");
    expect(buttons.length).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// FloorPlanSummary
// ---------------------------------------------------------------------------

import { FloorPlanSummary } from "@/components/quote/FloorPlanSummary";

describe("FloorPlanSummary", () => {
  it("renders nothing when no rooms", () => {
    const { container } = render(<FloorPlanSummary rooms={[]} calibrated={false} />);
    expect(container.innerHTML).toBe("");
  });

  it("displays correct stats", () => {
    const rooms = [
      makeRoom({ areaM2: 12, wallAreaM2: 30, doorCount: 1, windowCount: 2, confidence: 0.9 }),
      makeRoom({ id: "r2", name: "Kitchen", type: "kitchen", areaM2: 15, wallAreaM2: 40, doorCount: 1, windowCount: 1, confidence: 0.7 }),
    ];
    render(<FloorPlanSummary rooms={rooms} calibrated={false} />);

    expect(screen.getByText("Rooms")).toBeTruthy();
    expect(screen.getByText("2")).toBeTruthy();
    expect(screen.getByText("Total area")).toBeTruthy();
    expect(screen.getByText("27.0 m²")).toBeTruthy();
    expect(screen.getByText("Wall area")).toBeTruthy();
    expect(screen.getByText("70.0 m²")).toBeTruthy();
    expect(screen.getByText("Doors & windows")).toBeTruthy();
    expect(screen.getByText("2 / 3")).toBeTruthy();
  });

  it("shows calibrated badge", () => {
    const rooms = [makeRoom()];
    render(<FloorPlanSummary rooms={rooms} calibrated={true} />);
    expect(screen.getByText("Calibrated")).toBeTruthy();
  });

  it("shows model info", () => {
    const rooms = [makeRoom()];
    render(<FloorPlanSummary rooms={rooms} calibrated={false} model="gpt-4o" />);
    expect(screen.getByText("Model: gpt-4o")).toBeTruthy();
  });

  it("shows low confidence warning", () => {
    const rooms = [
      makeRoom({ confidence: 0.5 }),
      makeRoom({ id: "r2", confidence: 0.9 }),
    ];
    render(<FloorPlanSummary rooms={rooms} calibrated={false} />);
    expect(screen.getByText(/1 low/)).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// FloorPlanPreview
// ---------------------------------------------------------------------------

import { FloorPlanPreview } from "@/components/quote/FloorPlanPreview";

describe("FloorPlanPreview", () => {
  it("renders image with correct src", () => {
    const rooms = [makeRoom({ name: "Kitchen", type: "kitchen", areaM2: 15 })];
    render(
      <FloorPlanPreview
        imageUrl="/api/test/image"
        rooms={rooms}
        filename="plan.jpg"
        calibrated={false}
      />,
    );

    const img = screen.getByAltText("plan.jpg") as HTMLImageElement;
    expect(img.src).toContain("/api/test/image");
  });

  it("shows room count overlay", () => {
    const rooms = [makeRoom(), makeRoom({ id: "r2", name: "Bathroom" })];
    render(
      <FloorPlanPreview
        imageUrl="/api/test"
        rooms={rooms}
        filename="plan.jpg"
        calibrated={false}
      />,
    );

    expect(screen.getByText("2 rooms")).toBeTruthy();
  });

  it("shows room badges", () => {
    const rooms = [makeRoom({ name: "Kitchen", type: "kitchen", areaM2: 15 })];
    render(
      <FloorPlanPreview
        imageUrl="/api/test"
        rooms={rooms}
        filename="plan.jpg"
        calibrated={false}
      />,
    );

    expect(screen.getByText("Kitchen")).toBeTruthy();
    expect(screen.getByText("15m²")).toBeTruthy();
  });

  it("shows calibrated badge when calibrated", () => {
    const rooms = [makeRoom()];
    render(
      <FloorPlanPreview
        imageUrl="/api/test"
        rooms={rooms}
        filename="plan.jpg"
        calibrated={true}
      />,
    );

    expect(screen.getByText("Calibrated")).toBeTruthy();
  });

  it("expand/collapse toggles max-height", async () => {
    const user = userEvent.setup();
    const rooms = [makeRoom()];

    render(
      <FloorPlanPreview
        imageUrl="/api/test"
        rooms={rooms}
        filename="plan.jpg"
        calibrated={false}
      />,
    );

    const expandBtn = screen.getByText("Expand");
    await user.click(expandBtn);

    expect(screen.getByText("Collapse")).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// FloorPlanUpload (basic)
// ---------------------------------------------------------------------------

import { FloorPlanUpload } from "@/components/quote/FloorPlanUpload";

describe("FloorPlanUpload", () => {
  beforeEach(() => {
    mockClientApi.mockReset();
  });

  it("renders drop zone with file and camera buttons", () => {
    render(
      <FloorPlanUpload
        quotationId="q1"
        onUploaded={vi.fn()}
        onError={vi.fn()}
      />,
    );

    expect(screen.getByText("Drop a floor plan here")).toBeTruthy();
    expect(screen.getByText("Choose file")).toBeTruthy();
    expect(screen.getByText("Take photo")).toBeTruthy();
  });

  it("shows file type info", () => {
    render(
      <FloorPlanUpload
        quotationId="q1"
        onUploaded={vi.fn()}
        onError={vi.fn()}
      />,
    );

    expect(screen.getByText(/JPEG, PNG, WebP or PDF/)).toBeTruthy();
    expect(screen.getByText(/up to 20MB/)).toBeTruthy();
  });
});
