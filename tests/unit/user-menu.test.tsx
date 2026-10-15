// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { UserMenu } from "@/components/layout/UserMenu";

const mockUseSession = vi.fn();
const mockSignOut = vi.fn();
const mockChangePassword = vi.fn();
const mockPush = vi.fn();
const mockRefresh = vi.fn();
const mockToastSuccess = vi.fn();
const mockHardNavigate = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush, refresh: mockRefresh }),
}));

vi.mock("@/lib/navigation", () => ({
  hardNavigate: (...args: unknown[]) => mockHardNavigate(...args),
}));

vi.mock("@/lib/auth-client", () => ({
  authClient: {
    useSession: () => mockUseSession(),
  },
  signOut: (...args: unknown[]) => mockSignOut(...args),
  changePassword: (...args: unknown[]) => mockChangePassword(...args),
}));

vi.mock("@/lib/use-toast", () => ({
  useToast: () => ({ success: (...args: unknown[]) => mockToastSuccess(...args) }),
}));

function setupSession() {
  mockUseSession.mockReturnValue({
    data: {
      user: {
        id: "cmf0user1234567890",
        name: "Ada Lovelace",
        email: "ada@example.com",
      },
      session: { activeOrganizationId: "org-1" },
    },
    isPending: false,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  setupSession();
  mockSignOut.mockResolvedValue(undefined);
  mockChangePassword.mockResolvedValue({ data: { user: {} }, error: null });
});

describe("UserMenu", () => {
  describe("trigger", () => {
    it("renders an account menu trigger in the sidebar variant", () => {
      render(<UserMenu variant="sidebar" role="owner" businessName="ACME Ltd" />);
      expect(screen.getByRole("button", { name: /Account menu/ })).toBeTruthy();
    });

    it("renders an account menu trigger in the topbar variant", () => {
      render(<UserMenu variant="topbar" role="owner" businessName="ACME Ltd" />);
      expect(screen.getByRole("button", { name: /Account menu/ })).toBeTruthy();
    });
  });

  describe("dropdown content", () => {
    it("shows name, email, and account id when opened", async () => {
      const user = userEvent.setup();
      render(<UserMenu variant="sidebar" role="owner" businessName="ACME Ltd" />);

      await user.click(screen.getByRole("button", { name: /Account menu/ }));

      expect(screen.getByRole("menu", { name: "Account" })).toBeTruthy();
      expect(screen.getByText("Ada Lovelace")).toBeTruthy();
      expect(screen.getByText("ada@example.com")).toBeTruthy();
      expect(screen.getByText("cmf0user1234567890")).toBeTruthy();
    });

    it("shows role and business from org setup", async () => {
      const user = userEvent.setup();
      render(<UserMenu variant="sidebar" role="owner" businessName="ACME Ltd" />);

      await user.click(screen.getByRole("button", { name: /Account menu/ }));

      expect(screen.getByText("Role")).toBeTruthy();
      expect(screen.getByText("Owner")).toBeTruthy();
      expect(screen.getByText("Business")).toBeTruthy();
      expect(screen.getByText("ACME Ltd")).toBeTruthy();
    });

    it("shows change-password and sign-out items", async () => {
      const user = userEvent.setup();
      render(<UserMenu variant="sidebar" role="owner" businessName="ACME Ltd" />);

      await user.click(screen.getByRole("button", { name: /Account menu/ }));

      expect(screen.getByRole("menuitem", { name: /Change password/ })).toBeTruthy();
      expect(screen.getByRole("menuitem", { name: "Sign out" })).toBeTruthy();
    });

    it("falls back to email when name is empty", async () => {
      mockUseSession.mockReturnValue({
        data: {
          user: { id: "user-x", name: "", email: "only@example.com" },
          session: {},
        },
        isPending: false,
      });
      const user = userEvent.setup();
      render(<UserMenu variant="topbar" />);

      await user.click(screen.getByRole("button", { name: /Account menu/ }));
      expect(screen.getByText("only@example.com")).toBeTruthy();
    });
  });

  describe("change password", () => {
    it("opens the change-password dialog from the menu", async () => {
      const user = userEvent.setup();
      render(<UserMenu variant="sidebar" role="owner" businessName="ACME Ltd" />);

      await user.click(screen.getByRole("button", { name: /Account menu/ }));
      await user.click(screen.getByRole("menuitem", { name: /Change password/ }));

      expect(screen.getByRole("dialog", { name: /Change your password/ })).toBeTruthy();
      expect(screen.getByLabelText("Current password")).toBeTruthy();
      expect(screen.getByLabelText("New password")).toBeTruthy();
      expect(screen.getByLabelText("Confirm new password")).toBeTruthy();
    });
  });

  describe("sign out", () => {
    it("signs out and hard-navigates to the sign-in page with the signedOut flag", async () => {
      const user = userEvent.setup();
      render(<UserMenu variant="sidebar" role="owner" businessName="ACME Ltd" />);

      await user.click(screen.getByRole("button", { name: /Account menu/ }));
      await user.click(screen.getByRole("menuitem", { name: "Sign out" }));

      await waitFor(() => {
        expect(mockSignOut).toHaveBeenCalled();
        // Full document navigation (not router.push) — no SPA/bfcache state
        // survives; signedOut=1 makes the form clear autofilled credentials.
        expect(mockHardNavigate).toHaveBeenCalledWith("/auth/signin?signedOut=1");
        expect(mockPush).not.toHaveBeenCalled();
      });
    });
  });
});
