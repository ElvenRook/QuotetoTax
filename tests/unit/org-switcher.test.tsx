// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { OrgSwitcher } from "@/components/org/OrgSwitcher";

const mockUseSession = vi.fn();
const mockList = vi.fn();
const mockSetActive = vi.fn();
const mockRefresh = vi.fn();
const mockPush = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mockRefresh, push: mockPush }),
}));

vi.mock("@/lib/auth-client", () => ({
  authClient: {
    useSession: () => mockUseSession(),
    organization: {
      list: (...args: unknown[]) => mockList(...args),
      setActive: (...args: unknown[]) => mockSetActive(...args),
    },
  },
}));

const ORGS = [
  { id: "org-1", name: "ACME Electrical", slug: "acme", role: "owner" },
  { id: "org-2", name: "Spark Solutions", slug: "spark", role: "admin" },
  { id: "org-3", name: "Wired Ltd", slug: "wired", role: "member" },
];

function setupSession(activeOrgId: string | null = "org-1") {
  mockUseSession.mockReturnValue({
    data: {
      user: { id: "user-1", name: "Test User", email: "test@example.com" },
      session: { activeOrganizationId: activeOrgId },
    },
    isPending: false,
  });
}

function setupLoadingSession() {
  mockUseSession.mockReturnValue({ data: null, isPending: true });
}

beforeEach(() => {
  vi.clearAllMocks();
  mockList.mockResolvedValue({ data: ORGS, error: null });
  mockSetActive.mockResolvedValue({ data: {}, error: null });
});

describe("OrgSwitcher", () => {
  describe("loading state", () => {
    it("shows loading text while session is pending", () => {
      setupLoadingSession();
      mockList.mockReturnValue(new Promise(() => {}));
      render(<OrgSwitcher />);
      expect(screen.getByText("Loading orgs…")).toBeTruthy();
    });

    it("shows loading text while orgs are loading", () => {
      setupSession();
      mockList.mockReturnValue(new Promise(() => {}));
      render(<OrgSwitcher />);
      expect(screen.getByText("Loading orgs…")).toBeTruthy();
    });
  });

  describe("returns null when", () => {
    it("session is null", async () => {
      mockUseSession.mockReturnValue({ data: null, isPending: false });
      render(<OrgSwitcher />);
      await waitFor(() => expect(mockList).toHaveBeenCalled());
      expect(screen.queryByText("ACME Electrical")).toBeNull();
    });

    it("user has no orgs", async () => {
      setupSession();
      mockList.mockResolvedValue({ data: [], error: null });
      render(<OrgSwitcher />);
      await waitFor(() => expect(mockList).toHaveBeenCalled());
      expect(screen.queryByRole("button", { name: /ACME/ })).toBeNull();
    });
  });

  describe("rendering", () => {
    it("shows current org name", async () => {
      setupSession("org-1");
      render(<OrgSwitcher />);
      expect(await screen.findByText("ACME Electrical")).toBeTruthy();
    });

    it("shows current org role", async () => {
      setupSession("org-1");
      render(<OrgSwitcher />);
      expect(await screen.findByText("owner")).toBeTruthy();
    });

    it("shows 'Select organization' when no active org", async () => {
      setupSession(null);
      render(<OrgSwitcher />);
      expect(await screen.findByText("Select organization")).toBeTruthy();
    });
  });

  describe("dropdown", () => {
    it("opens dropdown on click", async () => {
      const user = userEvent.setup();
      setupSession("org-1");
      render(<OrgSwitcher />);
      await screen.findByText("ACME Electrical");

      await user.click(screen.getByRole("button", { name: /ACME Electrical/ }));
      expect(screen.getByRole("listbox", { name: "Organizations" })).toBeTruthy();
    });

    it("shows all orgs in dropdown", async () => {
      const user = userEvent.setup();
      setupSession("org-1");
      render(<OrgSwitcher />);
      await screen.findByText("ACME Electrical");

      await user.click(screen.getByRole("button", { name: /ACME Electrical/ }));
      expect(screen.getByRole("option", { name: /ACME Electrical/ })).toBeTruthy();
      expect(screen.getByRole("option", { name: /Spark Solutions/ })).toBeTruthy();
      expect(screen.getByRole("option", { name: /Wired Ltd/ })).toBeTruthy();
    });

    it("shows checkmark on active org", async () => {
      const user = userEvent.setup();
      setupSession("org-1");
      render(<OrgSwitcher />);
      await screen.findByText("ACME Electrical");

      await user.click(screen.getByRole("button", { name: /ACME Electrical/ }));
      const activeOption = screen.getByRole("option", { name: /ACME Electrical/ });
      expect(activeOption.querySelector("[aria-label='Active']")).toBeTruthy();
    });

    it("shows 'Create organization' link in dropdown", async () => {
      const user = userEvent.setup();
      setupSession("org-1");
      render(<OrgSwitcher />);
      await screen.findByText("ACME Electrical");

      await user.click(screen.getByRole("button", { name: /ACME Electrical/ }));
      expect(screen.getByText("Create organization")).toBeTruthy();
    });

    it("clicking 'Create organization' navigates to onboarding", async () => {
      const user = userEvent.setup();
      setupSession("org-1");
      render(<OrgSwitcher />);
      await screen.findByText("ACME Electrical");

      await user.click(screen.getByRole("button", { name: /ACME Electrical/ }));
      await user.click(screen.getByText("Create organization"));
      expect(mockPush).toHaveBeenCalledWith("/onboarding");
    });
  });

  describe("switching", () => {
    it("calls setActive and refreshes when switching org", async () => {
      const user = userEvent.setup();
      setupSession("org-1");
      render(<OrgSwitcher />);
      await screen.findByText("ACME Electrical");

      await user.click(screen.getByRole("button", { name: /ACME Electrical/ }));
      await user.click(screen.getByRole("option", { name: /Spark Solutions/ }));

      await waitFor(() => {
        expect(mockSetActive).toHaveBeenCalledWith({ organizationId: "org-2" });
      });
      expect(mockRefresh).toHaveBeenCalled();
    });

    it("closes dropdown after switching", async () => {
      const user = userEvent.setup();
      setupSession("org-1");
      render(<OrgSwitcher />);
      await screen.findByText("ACME Electrical");

      await user.click(screen.getByRole("button", { name: /ACME Electrical/ }));
      await user.click(screen.getByRole("option", { name: /Spark Solutions/ }));

      await waitFor(() => {
        expect(screen.queryByRole("listbox")).toBeNull();
      });
    });

    it("does not call setActive when clicking the already-active org", async () => {
      const user = userEvent.setup();
      setupSession("org-1");
      render(<OrgSwitcher />);
      await screen.findByText("ACME Electrical");

      await user.click(screen.getByRole("button", { name: /ACME Electrical/ }));
      await user.click(screen.getByRole("option", { name: /ACME Electrical/ }));

      expect(mockSetActive).not.toHaveBeenCalled();
    });
  });
});
