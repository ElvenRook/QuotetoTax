// @vitest-environment jsdom
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NotificationBell } from "@/components/notifications/NotificationBell";

const mockClientApi = vi.fn();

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

vi.mock("@/components/ui/useRealtimeSync", () => ({ useRealtimeSync: vi.fn() }));
vi.mock("@/components/ui/useRefreshOnFocus", () => ({ useRefreshOnFocus: vi.fn() }));

const FEED = {
  unreadCount: 1,
  items: [
    {
      id: "n1",
      type: "quotation.assigned",
      title: "Quote QT-001 assigned to you",
      body: "Kitchen refit",
      resourceType: "quotation",
      resourceId: "q1",
      readAt: null,
      createdAt: new Date().toISOString(),
      actor: { id: "u2", name: "Bob Builder" },
    },
    {
      id: "n2",
      type: "invoice.sent",
      title: "Invoice INV-001 sent",
      body: null,
      resourceType: "invoice",
      resourceId: "i1",
      readAt: "2026-10-20T10:00:00.000Z",
      createdAt: "2026-10-20T10:00:00.000Z",
      actor: null,
    },
  ],
};

function setupApi() {
  mockClientApi.mockImplementation((url: string, init?: RequestInit) => {
    if (init?.method === "PATCH") return Promise.resolve({ ok: true });
    return Promise.resolve(FEED);
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  setupApi();
});

describe("NotificationBell", () => {
  it("shows the unread count badge on the trigger", async () => {
    render(<NotificationBell variant="sidebar" />);
    const trigger = await screen.findByRole("button", { name: /Notifications \(1 unread\)/ });
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(trigger.getAttribute("aria-haspopup")).toBe("menu");
  });

  it("opens the menu on click with notification rows", async () => {
    const user = userEvent.setup();
    render(<NotificationBell variant="sidebar" />);
    const trigger = await screen.findByRole("button", { name: /Notifications \(1 unread\)/ });

    await user.click(trigger);
    const menu = screen.getByRole("menu", { name: "Notifications" });
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(within(menu).getByRole("menuitem", { name: /Quote QT-001 assigned to you/ })).toBeTruthy();
    expect(within(menu).getByRole("menuitem", { name: /Invoice INV-001 sent/ })).toBeTruthy();
  });

  it("closes on Escape and restores focus to the trigger", async () => {
    const user = userEvent.setup();
    render(<NotificationBell variant="sidebar" />);
    const trigger = await screen.findByRole("button", { name: /Notifications \(1 unread\)/ });

    await user.click(trigger);
    expect(screen.getByRole("menu")).toBeTruthy();

    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    expect(trigger).toHaveFocus();
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
  });

  it("marks a notification read when its row is activated", async () => {
    const user = userEvent.setup();
    render(<NotificationBell variant="sidebar" />);
    await user.click(await screen.findByRole("button", { name: /Notifications \(1 unread\)/ }));

    await user.click(await screen.findByRole("menuitem", { name: /Quote QT-001 assigned to you/ }));

    await waitFor(() =>
      expect(mockClientApi).toHaveBeenCalledWith("/api/notifications", expect.objectContaining({
        method: "PATCH",
        body: JSON.stringify({ ids: ["n1"] }),
      })),
    );
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
  });

  it("marks everything read from the menu footer", async () => {
    const user = userEvent.setup();
    render(<NotificationBell variant="sidebar" />);
    await user.click(await screen.findByRole("button", { name: /Notifications \(1 unread\)/ }));

    await user.click(screen.getByRole("menuitem", { name: "Mark all read" }));

    await waitFor(() =>
      expect(mockClientApi).toHaveBeenCalledWith("/api/notifications", expect.objectContaining({
        method: "PATCH",
        body: JSON.stringify({ all: true }),
      })),
    );
  });

  it("opens the notification centre modal from 'View all'", async () => {
    const user = userEvent.setup();
    render(<NotificationBell variant="sidebar" />);
    await user.click(await screen.findByRole("button", { name: /Notifications \(1 unread\)/ }));

    await user.click(screen.getByRole("menuitem", { name: "View all" }));

    const dialog = await screen.findByRole("dialog", { name: "Notifications" });
    expect(within(dialog).getByText("Quote QT-001 assigned to you")).toBeTruthy();
    await waitFor(() =>
      expect(mockClientApi).toHaveBeenCalledWith("/api/notifications?limit=100", expect.anything()),
    );
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("filters to unread in the modal", async () => {
    const user = userEvent.setup();
    render(<NotificationBell variant="topbar" />);
    await user.click(await screen.findByRole("button", { name: /Notifications \(1 unread\)/ }));
    await user.click(screen.getByRole("menuitem", { name: "View all" }));

    const dialog = await screen.findByRole("dialog", { name: "Notifications" });
    await user.click(within(dialog).getByRole("button", { name: /^Unread/ }));

    await waitFor(() =>
      expect(mockClientApi).toHaveBeenCalledWith("/api/notifications?limit=100&unread=1", expect.anything()),
    );
    expect(within(dialog).getByRole("button", { name: /^Unread/ }).getAttribute("aria-pressed")).toBe("true");
  });

  it("closes the modal on Escape", async () => {
    const user = userEvent.setup();
    render(<NotificationBell variant="topbar" />);
    await user.click(await screen.findByRole("button", { name: /Notifications \(1 unread\)/ }));
    await user.click(screen.getByRole("menuitem", { name: "View all" }));
    await screen.findByRole("dialog", { name: "Notifications" });

    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("opens downward for the topbar variant and upward for the sidebar variant", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<NotificationBell variant="topbar" />);
    await user.click(await screen.findByRole("button", { name: /Notifications/ }));
    expect(screen.getByRole("menu").className).toContain("top-full");
    unmount();

    render(<NotificationBell variant="sidebar" />);
    await user.click(await screen.findByRole("button", { name: /Notifications/ }));
    expect(screen.getByRole("menu").className).toContain("bottom-full");
  });
});
