// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { TeamSettings } from "@/components/settings/TeamSettings";

const mockListMembers = vi.fn();
const mockUpdateMemberRole = vi.fn();
const mockRemoveMember = vi.fn();
const mockUseSession = vi.fn();
const mockClientApi = vi.fn();

vi.mock("@/lib/auth-client", () => ({
  authClient: {
    useSession: () => mockUseSession(),
    organization: {
      listMembers: (...args: unknown[]) => mockListMembers(...args),
      updateMemberRole: (...args: unknown[]) => mockUpdateMemberRole(...args),
      removeMember: (...args: unknown[]) => mockRemoveMember(...args),
    },
  },
}));

vi.mock("@/lib/client-api", () => ({
  clientApi: (...args: unknown[]) => mockClientApi(...args),
}));

vi.mock("next/link", () => ({
  default: ({ children, href, ...rest }: { children: React.ReactNode; href: string }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const OWNER_ID = "user-owner-1";
const ADMIN_ID = "user-admin-1";
const MEMBER_ID = "user-member-1";

const OWNER_SESSION = {
  user: { id: OWNER_ID, name: "Alice Owner", email: "alice@example.com" },
  session: { activeOrganizationId: "org-1" },
};

const ADMIN_SESSION = {
  user: { id: ADMIN_ID, name: "Bob Admin", email: "bob@example.com" },
  session: { activeOrganizationId: "org-1" },
};

const MEMBER_SESSION = {
  user: { id: MEMBER_ID, name: "Charlie Member", email: "charlie@example.com" },
  session: { activeOrganizationId: "org-1" },
};

const MEMBERS = [
  {
    id: "mem-1",
    organizationId: "org-1",
    userId: OWNER_ID,
    role: "owner",
    createdAt: "2024-01-01T00:00:00.000Z",
    user: { id: OWNER_ID, name: "Alice Owner", email: "alice@example.com" },
  },
  {
    id: "mem-2",
    organizationId: "org-1",
    userId: ADMIN_ID,
    role: "admin",
    createdAt: "2024-02-15T00:00:00.000Z",
    user: { id: ADMIN_ID, name: "Bob Admin", email: "bob@example.com" },
  },
  {
    id: "mem-3",
    organizationId: "org-1",
    userId: MEMBER_ID,
    role: "member",
    createdAt: "2024-03-10T00:00:00.000Z",
    user: { id: MEMBER_ID, name: "Charlie Member", email: "charlie@example.com" },
  },
];

function setupSession(session: typeof OWNER_SESSION) {
  mockUseSession.mockReturnValue({ data: session, isPending: false });
}

function setupLoadingSession() {
  mockUseSession.mockReturnValue({ data: null, isPending: true });
}

beforeEach(() => {
  vi.clearAllMocks();
  mockListMembers.mockResolvedValue({ data: { members: MEMBERS }, error: null });
  mockUpdateMemberRole.mockResolvedValue({ data: {}, error: null });
  mockRemoveMember.mockResolvedValue({ data: {}, error: null });
  mockClientApi.mockResolvedValue({ acceptUrl: "https://invite.example.com/abc123" });
});

describe("TeamSettings", () => {
  describe("loading state", () => {
    it("shows spinner while session is pending", () => {
      setupLoadingSession();
      render(<TeamSettings />);
      expect(screen.getByRole("status", { name: "Loading" })).toBeTruthy();
    });

    it("shows spinner while members are loading", () => {
      setupSession(OWNER_SESSION);
      mockListMembers.mockReturnValue(new Promise(() => {}));
      render(<TeamSettings />);
      expect(screen.getByRole("status", { name: "Loading" })).toBeTruthy();
    });
  });

  describe("error state", () => {
    it("shows error message when listMembers fails", async () => {
      setupSession(OWNER_SESSION);
      mockListMembers.mockResolvedValue({
        data: null,
        error: { message: "Permission denied" },
      });
      render(<TeamSettings />);
      expect(await screen.findByRole("alert")).toBeTruthy();
      expect(screen.getByRole("alert").textContent).toContain("Permission denied");
    });

    it("shows error message when listMembers throws", async () => {
      setupSession(OWNER_SESSION);
      mockListMembers.mockRejectedValue(new Error("Network error"));
      render(<TeamSettings />);
      expect(await screen.findByRole("alert")).toBeTruthy();
      expect(screen.getByRole("alert").textContent).toContain("Failed to load team members");
    });
  });

  describe("owner view", () => {
    beforeEach(() => setupSession(OWNER_SESSION));

    it("renders member list with all members", async () => {
      render(<TeamSettings />);
      expect(await screen.findByText("Alice Owner")).toBeTruthy();
      expect(screen.getByText("Bob Admin")).toBeTruthy();
      expect(screen.getByText("Charlie Member")).toBeTruthy();
    });

    it("shows correct member count", async () => {
      render(<TeamSettings />);
      expect(await screen.findByText("3 members")).toBeTruthy();
    });

    it("shows owner badge for owner", async () => {
      render(<TeamSettings />);
      await screen.findByText("Alice Owner");
      expect(screen.getByText("owner")).toBeTruthy();
    });

    it("shows admin badge for admin", async () => {
      render(<TeamSettings />);
      await screen.findByText("Bob Admin");
      expect(screen.getByText("admin")).toBeTruthy();
    });

    it("shows member badge for member", async () => {
      render(<TeamSettings />);
      await screen.findByText("Charlie Member");
      expect(screen.getByText("member")).toBeTruthy();
    });

    it("marks current user with (you) label", async () => {
      render(<TeamSettings />);
      await screen.findByText("Alice Owner");
      expect(screen.getByText("(you)")).toBeTruthy();
    });

    it("shows invite member form", async () => {
      render(<TeamSettings />);
      await screen.findByText("Invite a team member");
      expect(screen.getByLabelText("Email address")).toBeTruthy();
      expect(screen.getByLabelText("Role")).toBeTruthy();
      expect(screen.getByRole("button", { name: "Send invite" })).toBeTruthy();
    });

    it("shows member and admin options in invite role selector", async () => {
      render(<TeamSettings />);
      await screen.findByLabelText("Role");
      const select = screen.getByLabelText("Role");
      const options = Array.from(select.querySelectorAll("option")).map((o) => o.textContent);
      expect(options).toContain("Member");
      expect(options).toContain("Admin");
      expect(options).not.toContain("Owner");
    });

    it("shows role change dropdown for non-owner members", async () => {
      render(<TeamSettings />);
      await screen.findByText("Alice Owner");

      const roleDropdowns = screen.getAllByRole("combobox");
      expect(roleDropdowns.length).toBeGreaterThanOrEqual(2);

      const bobRow = screen.getByText("Bob Admin").closest("li")!;
      expect(bobRow.querySelector("select")).toBeTruthy();

      const charlieRow = screen.getByText("Charlie Member").closest("li")!;
      expect(charlieRow.querySelector("select")).toBeTruthy();
    });

    it("does not show role change dropdown for owner", async () => {
      render(<TeamSettings />);
      await screen.findByText("Alice Owner");

      const ownerRow = screen.getByText("Alice Owner").closest("li")!;
      expect(ownerRow.querySelector("select")).toBeNull();
    });

    it("shows remove button for each non-owner member", async () => {
      render(<TeamSettings />);
      await screen.findByText("Alice Owner");

      const bobRow = screen.getByText("Bob Admin").closest("li")!;
      expect(bobRow.querySelector("[aria-label='Remove Bob Admin']")).toBeTruthy();

      const charlieRow = screen.getByText("Charlie Member").closest("li")!;
      expect(charlieRow.querySelector("[aria-label='Remove Charlie Member']")).toBeTruthy();
    });

    it("does not show remove button for owner", async () => {
      render(<TeamSettings />);
      await screen.findByText("Alice Owner");

      const ownerRow = screen.getByText("Alice Owner").closest("li")!;
      expect(ownerRow.querySelector("[aria-label='Remove Alice Owner']")).toBeNull();
    });

    it("can send an invite", async () => {
      const user = userEvent.setup();
      render(<TeamSettings />);
      await screen.findByText("Invite a team member");

      await user.type(screen.getByLabelText("Email address"), "new@example.com");
      await user.click(screen.getByRole("button", { name: "Send invite" }));

      await waitFor(() => {
        expect(mockClientApi).toHaveBeenCalledWith(
          "/api/team/invite",
          expect.objectContaining({
            method: "POST",
            body: JSON.stringify({ email: "new@example.com", role: "member" }),
          }),
        );
      });
    });

    it("shows success message after inviting", async () => {
      const user = userEvent.setup();
      render(<TeamSettings />);
      await screen.findByText("Invite a team member");

      await user.type(screen.getByLabelText("Email address"), "new@example.com");
      await user.click(screen.getByRole("button", { name: "Send invite" }));

      expect(await screen.findByText("Invite sent to new@example.com")).toBeTruthy();
    });

    it("can change member role", async () => {
      const user = userEvent.setup();
      render(<TeamSettings />);
      await screen.findByText("Alice Owner");

      const charlieRow = screen.getByText("Charlie Member").closest("li")!;
      const roleSelect = charlieRow.querySelector("select")!;
      await user.selectOptions(roleSelect, "admin");

      await waitFor(() => {
        expect(mockUpdateMemberRole).toHaveBeenCalledWith({
          memberId: "mem-3",
          role: "admin",
        });
      });
    });

    it("shows error when invite fails", async () => {
      const user = userEvent.setup();
      mockClientApi.mockRejectedValue(new Error("Invalid email"));
      render(<TeamSettings />);
      await screen.findByText("Invite a team member");

      await user.type(screen.getByLabelText("Email address"), "bad@example.com");
      await user.click(screen.getByRole("button", { name: "Send invite" }));

      expect(await screen.findByRole("alert")).toBeTruthy();
      expect(screen.getByRole("alert").textContent).toContain("Invalid email");
    });

    it("shows error when role update fails", async () => {
      const user = userEvent.setup();
      mockUpdateMemberRole.mockResolvedValue({ data: null, error: { message: "Cannot change role" } });
      render(<TeamSettings />);
      await screen.findByText("Alice Owner");

      const charlieRow = screen.getByText("Charlie Member").closest("li")!;
      const roleSelect = charlieRow.querySelector("select")!;
      await user.selectOptions(roleSelect, "admin");

      expect(await screen.findByRole("alert")).toBeTruthy();
      expect(screen.getByRole("alert").textContent).toContain("Cannot change role");
    });
  });

  describe("admin view", () => {
    beforeEach(() => setupSession(ADMIN_SESSION));

    it("renders member list", async () => {
      render(<TeamSettings />);
      expect(await screen.findByText("Alice Owner")).toBeTruthy();
      expect(screen.getByText("Bob Admin")).toBeTruthy();
      expect(screen.getByText("Charlie Member")).toBeTruthy();
    });

    it("marks current user with (you) label", async () => {
      render(<TeamSettings />);
      await screen.findByText("Bob Admin");
      const bobRow = screen.getByText("Bob Admin").closest("li")!;
      expect(bobRow.textContent).toContain("(you)");
    });

    it("shows invite member form", async () => {
      render(<TeamSettings />);
      expect(await screen.findByText("Invite a team member")).toBeTruthy();
      expect(screen.getByLabelText("Email address")).toBeTruthy();
    });

    it("does not show owner option in invite role selector", async () => {
      render(<TeamSettings />);
      await screen.findByLabelText("Role");
      const select = screen.getByLabelText("Role");
      const options = Array.from(select.querySelectorAll("option")).map((o) => o.textContent);
      expect(options).toContain("Member");
      expect(options).toContain("Admin");
      expect(options).not.toContain("Owner");
    });

    it("does not show remove button for anyone (removal is owner-only, R-01/R-02)", async () => {
      render(<TeamSettings />);
      await screen.findByText("Alice Owner");

      const ownerRow = screen.getByText("Alice Owner").closest("li")!;
      expect(ownerRow.querySelector("[aria-label='Remove Alice Owner']")).toBeNull();

      const charlieRow = screen.getByText("Charlie Member").closest("li")!;
      expect(charlieRow.querySelector("[aria-label='Remove Charlie Member']")).toBeNull();
    });

    it("cannot change their own role", async () => {
      render(<TeamSettings />);
      await screen.findByText("Bob Admin");

      const bobRow = screen.getByText("Bob Admin").closest("li")!;
      expect(bobRow.querySelector("select")).toBeNull();
    });

    it("cannot change owner role", async () => {
      render(<TeamSettings />);
      await screen.findByText("Alice Owner");

      const ownerRow = screen.getByText("Alice Owner").closest("li")!;
      expect(ownerRow.querySelector("select")).toBeNull();
    });

    it("does NOT show role change dropdown (only owners can change roles)", async () => {
      render(<TeamSettings />);
      await screen.findByText("Charlie Member");

      const charlieRow = screen.getByText("Charlie Member").closest("li")!;
      expect(charlieRow.querySelector("select")).toBeNull();
    });
  });

  describe("member view", () => {
    beforeEach(() => setupSession(MEMBER_SESSION));

    it("renders member list", async () => {
      render(<TeamSettings />);
      expect(await screen.findByText("Alice Owner")).toBeTruthy();
      expect(screen.getByText("Bob Admin")).toBeTruthy();
      expect(screen.getByText("Charlie Member")).toBeTruthy();
    });

    it("does NOT show invite member form", async () => {
      render(<TeamSettings />);
      await screen.findByText("Alice Owner");
      expect(screen.queryByText("Invite a team member")).toBeNull();
      expect(screen.queryByLabelText("Email address")).toBeNull();
    });

    it("does NOT show role change dropdowns", async () => {
      render(<TeamSettings />);
      await screen.findByText("Alice Owner");
      const selects = screen.queryAllByRole("combobox");
      expect(selects.length).toBe(0);
    });

    it("does NOT show remove buttons", async () => {
      render(<TeamSettings />);
      await screen.findByText("Alice Owner");
      expect(screen.queryByLabelText(/Remove/)).toBeNull();
    });

    it("only shows role badges, no management UI", async () => {
      render(<TeamSettings />);
      await screen.findByText("Alice Owner");
      expect(screen.getByText("owner")).toBeTruthy();
      expect(screen.getByText("admin")).toBeTruthy();
      expect(screen.getByText("member")).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Send invite" })).toBeNull();
    });

    it("marks current user with (you) label", async () => {
      render(<TeamSettings />);
      await screen.findByText("Charlie Member");
      const charlieRow = screen.getByText("Charlie Member").closest("li")!;
      expect(charlieRow.textContent).toContain("(you)");
    });
  });
});
