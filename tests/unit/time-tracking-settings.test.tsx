// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { TimeTrackingSettingsComponent } from "@/components/time-tracking/TimeTrackingSettings";

const mocks = vi.hoisted(() => ({ clientApi: vi.fn() }));

vi.mock("@/lib/client-api", () => ({
  clientApi: mocks.clientApi,
  errorMessage: (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback),
}));

const settings = {
  id: "tt1",
  timerMode: "per_job",
  breakTracking: true,
  gpsEnabled: false,
  gpsOnClockIn: false,
  gpsOnClockOut: false,
  gpsOnStatusChange: false,
  offlineEnabled: true,
  defaultLabourRatePence: "4500",
  gdprNoticeShown: true,
  gdprConsentAt: "2026-10-01T10:00:00.000Z",
};

function patchCalls() {
  return mocks.clientApi.mock.calls.filter(([, init]) => (init as { method?: string } | undefined)?.method === "PATCH");
}

describe("TimeTrackingSettingsComponent labour rate", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.clientApi.mockResolvedValue(settings);
  });

  it("shows the saved rate in the money field", async () => {
    render(<TimeTrackingSettingsComponent />);

    expect(await screen.findByLabelText(/rate per hour/i)).toHaveValue("45.00");
  });

  it("PATCHes numeric pence on blur (regression: a string was rejected with 400)", async () => {
    const user = userEvent.setup();
    render(<TimeTrackingSettingsComponent />);

    const input = await screen.findByLabelText(/rate per hour/i);
    await user.clear(input);
    await user.type(input, "60");
    await user.tab();

    await waitFor(() => expect(patchCalls()).toHaveLength(1));
    const body = JSON.parse(String(patchCalls()[0][1].body)) as { defaultLabourRatePence: unknown };
    expect(body).toEqual({ defaultLabourRatePence: 6000 });

    expect(await screen.findByText(/settings saved/i)).toBeInTheDocument();
  });

  it("does not PATCH when the rate field is blurred unchanged", async () => {
    const user = userEvent.setup();
    render(<TimeTrackingSettingsComponent />);

    const input = await screen.findByLabelText(/rate per hour/i);
    await user.click(input);
    await user.tab();

    expect(patchCalls()).toHaveLength(0);
  });

  it("clears the rate with a null patch", async () => {
    const user = userEvent.setup();
    render(<TimeTrackingSettingsComponent />);

    const input = await screen.findByLabelText(/rate per hour/i);
    await user.clear(input);
    await user.tab();

    await waitFor(() => expect(patchCalls()).toHaveLength(1));
    const body = JSON.parse(String(patchCalls()[0][1].body)) as { defaultLabourRatePence: unknown };
    expect(body).toEqual({ defaultLabourRatePence: null });
  });
});
