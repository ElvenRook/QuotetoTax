// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { TeamSwitcher, TeamSwitcherMobile } from "@/components/team/TeamSwitcher";

const mockRefresh = vi.fn();
const mockClientApi = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mockRefresh, push: vi.fn() }),
}));

vi.mock("@/lib/client-api", () => ({
  clientApi: (...args: unknown[]) => mockClientApi(...args),
}));

const TEAMS = [
  { id: "team-1", name: "Electrical", memberCount: 5, createdAt: "2026-01-01" },
  { id: "team-2", name: "Plumbing", memberCount: 3, createdAt: "2026-02-01" },
  { id: "team-3", name: "Gas", memberCount: 2, createdAt: "2026-03-01" },
];

function setupTeams(activeTeamId: string | null = null) {
  mockClientApi.mockImplementation((url: string) => {
    if (url === "/api/team/teams") {
      return Promise.resolve({ teams: TEAMS, activeTeamId });
    }
    if (url === "/api/team/active") {
      return Promise.resolve({ activeTeamId: null });
    }
    return Promise.reject(new Error("Unknown URL"));
  });
}

function setupLoading() {
  mockClientApi.mockReturnValue(new Promise(() => {}));
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("TeamSwitcher", () => {
  describe("loading state", () => {
    it("shows loading text while teams are loading", () => {
      setupLoading();
      render(<TeamSwitcher />);
      expect(screen.getByText("Loading teams…")).toBeTruthy();
    });
  });

  describe("returns null when", () => {
    it("user has no teams", async () => {
      mockClientApi.mockResolvedValue({ teams: [], activeTeamId: null });
      const { container } = render(<TeamSwitcher />);
      await waitFor(() => expect(mockClientApi).toHaveBeenCalled());
      expect(container.innerHTML).toBe("");
    });
  });

  describe("rendering", () => {
    it("shows 'All Teams' when no active team", async () => {
      setupTeams(null);
      render(<TeamSwitcher />);
      expect(await screen.findByText("All Teams")).toBeTruthy();
    });

    it("shows current team name when active", async () => {
      setupTeams("team-1");
      render(<TeamSwitcher />);
      expect(await screen.findByText("Electrical")).toBeTruthy();
    });

    it("shows member count for active team", async () => {
      setupTeams("team-1");
      render(<TeamSwitcher />);
      expect(await screen.findByText("5 members")).toBeTruthy();
    });

    it("shows 'Viewing all' when no active team", async () => {
      setupTeams(null);
      render(<TeamSwitcher />);
      expect(await screen.findByText("Viewing all")).toBeTruthy();
    });
  });

  describe("dropdown", () => {
    it("opens dropdown on click", async () => {
      const user = userEvent.setup();
      setupTeams(null);
      render(<TeamSwitcher />);
      await screen.findByText("All Teams");

      await user.click(screen.getByRole("button", { name: /All Teams/ }));
      expect(screen.getByRole("listbox", { name: "Teams" })).toBeTruthy();
    });

    it("shows all teams plus 'All Teams' in dropdown", async () => {
      const user = userEvent.setup();
      setupTeams(null);
      render(<TeamSwitcher />);
      await screen.findByText("All Teams");

      await user.click(screen.getByRole("button", { name: /All Teams/ }));
      expect(screen.getByRole("option", { name: /All Teams/ })).toBeTruthy();
      expect(screen.getByRole("option", { name: /Electrical/ })).toBeTruthy();
      expect(screen.getByRole("option", { name: /Plumbing/ })).toBeTruthy();
      expect(screen.getByRole("option", { name: /Gas/ })).toBeTruthy();
    });

    it("shows checkmark on active team", async () => {
      const user = userEvent.setup();
      setupTeams("team-1");
      render(<TeamSwitcher />);
      await screen.findByText("Electrical");

      await user.click(screen.getByRole("button", { name: /Electrical/ }));
      const activeOption = screen.getByRole("option", { name: /Electrical/ });
      expect(activeOption.querySelector("[aria-label='Active']")).toBeTruthy();
    });
  });

  describe("switching", () => {
    it("calls API and refreshes when switching team", async () => {
      const user = userEvent.setup();
      setupTeams(null);
      mockClientApi.mockImplementation((url: string) => {
        if (url === "/api/team/teams") {
          return Promise.resolve({ teams: TEAMS, activeTeamId: null });
        }
        if (url === "/api/team/active") {
          return Promise.resolve({ activeTeamId: "team-2" });
        }
        return Promise.reject(new Error("Unknown URL"));
      });

      render(<TeamSwitcher />);
      await screen.findByText("All Teams");

      await user.click(screen.getByRole("button", { name: /All Teams/ }));
      await user.click(screen.getByRole("option", { name: /Plumbing/ }));

      await waitFor(() => {
        expect(mockClientApi).toHaveBeenCalledWith("/api/team/active", expect.objectContaining({
          method: "POST",
          body: JSON.stringify({ teamId: "team-2" }),
        }));
      });
      expect(mockRefresh).toHaveBeenCalled();
    });

    it("closes dropdown after switching", async () => {
      const user = userEvent.setup();
      setupTeams(null);
      render(<TeamSwitcher />);
      await screen.findByText("All Teams");

      await user.click(screen.getByRole("button", { name: /All Teams/ }));
      await user.click(screen.getByRole("option", { name: /Electrical/ }));

      await waitFor(() => {
        expect(screen.queryByRole("listbox")).toBeNull();
      });
    });

    it("does not call API when clicking the already-active team", async () => {
      const user = userEvent.setup();
      setupTeams("team-1");
      render(<TeamSwitcher />);
      await screen.findByText("Electrical");

      await user.click(screen.getByRole("button", { name: /Electrical/ }));
      await user.click(screen.getByRole("option", { name: /Electrical/ }));

      // Should not call the active API for the same team
      const activeCalls = mockClientApi.mock.calls.filter(
        (call: unknown[]) => call[0] === "/api/team/active",
      );
      expect(activeCalls).toHaveLength(0);
    });

    it("switching to 'All Teams' sends null teamId", async () => {
      const user = userEvent.setup();
      setupTeams("team-1");
      render(<TeamSwitcher />);
      await screen.findByText("Electrical");

      await user.click(screen.getByRole("button", { name: /Electrical/ }));
      await user.click(screen.getByRole("option", { name: /All Teams/ }));

      await waitFor(() => {
        expect(mockClientApi).toHaveBeenCalledWith("/api/team/active", expect.objectContaining({
          body: JSON.stringify({ teamId: null }),
        }));
      });
    });
  });
});

describe("TeamSwitcherMobile", () => {
  it("returns null when no teams", async () => {
    mockClientApi.mockResolvedValue({ teams: [], activeTeamId: null });
    const { container } = render(<TeamSwitcherMobile />);
    await waitFor(() => expect(mockClientApi).toHaveBeenCalled());
    expect(container.innerHTML).toBe("");
  });

  it("shows team name when active", async () => {
    setupTeams("team-1");
    render(<TeamSwitcherMobile />);
    expect(await screen.findByText("Electrical")).toBeTruthy();
  });

  it("shows 'All Teams' when no active team", async () => {
    setupTeams(null);
    render(<TeamSwitcherMobile />);
    expect(await screen.findByText("All Teams")).toBeTruthy();
  });

  it("opens dropdown on click", async () => {
    const user = userEvent.setup();
    setupTeams(null);
    render(<TeamSwitcherMobile />);
    await screen.findByText("All Teams");

    await user.click(screen.getByRole("button", { name: /All Teams/ }));
    expect(screen.getByRole("listbox", { name: "Teams" })).toBeTruthy();
  });
});
