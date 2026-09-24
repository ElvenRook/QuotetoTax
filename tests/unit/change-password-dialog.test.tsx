// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { ChangePasswordDialog } from "@/components/layout/ChangePasswordDialog";

const mockChangePassword = vi.fn();
const mockToastSuccess = vi.fn();
const mockOnClose = vi.fn();

vi.mock("@/lib/auth-client", () => ({
  changePassword: (...args: unknown[]) => mockChangePassword(...args),
}));

vi.mock("@/lib/use-toast", () => ({
  useToast: () => ({ success: (...args: unknown[]) => mockToastSuccess(...args) }),
}));

const VALID_CURRENT = "OldP@ssword123";
const VALID_NEW = "NewP@ssword456";

async function fillAndSubmit(
  user: ReturnType<typeof userEvent.setup>,
  current: string,
  next: string,
  confirm: string,
) {
  await user.type(screen.getByLabelText("Current password"), current);
  await user.type(screen.getByLabelText("New password"), next);
  await user.type(screen.getByLabelText("Confirm new password"), confirm);
  await user.click(screen.getByRole("button", { name: "Update password" }));
}

beforeEach(() => {
  vi.clearAllMocks();
  mockChangePassword.mockResolvedValue({ data: { user: {} }, error: null });
});

describe("ChangePasswordDialog", () => {
  it("renders nothing when closed", () => {
    render(<ChangePasswordDialog open={false} onClose={mockOnClose} />);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("renders the three password fields when open", () => {
    render(<ChangePasswordDialog open onClose={mockOnClose} />);
    expect(screen.getByRole("dialog", { name: /Change your password/ })).toBeTruthy();
    expect(screen.getByLabelText("Current password")).toBeTruthy();
    expect(screen.getByLabelText("New password")).toBeTruthy();
    expect(screen.getByLabelText("Confirm new password")).toBeTruthy();
  });

  it("defaults to signing out other devices", () => {
    render(<ChangePasswordDialog open onClose={mockOnClose} />);
    const checkbox = screen.getByRole("checkbox", { name: /Sign out all other devices/ }) as HTMLInputElement;
    expect(checkbox.checked).toBe(true);
  });

  it("requires the current password", async () => {
    const user = userEvent.setup();
    render(<ChangePasswordDialog open onClose={mockOnClose} />);

    await user.type(screen.getByLabelText("New password"), VALID_NEW);
    await user.type(screen.getByLabelText("Confirm new password"), VALID_NEW);
    await user.click(screen.getByRole("button", { name: "Update password" }));

    expect(screen.getByRole("alert").textContent).toMatch(/current password/i);
    expect(mockChangePassword).not.toHaveBeenCalled();
  });

  it("rejects a new password shorter than 12 characters", async () => {
    const user = userEvent.setup();
    render(<ChangePasswordDialog open onClose={mockOnClose} />);

    await fillAndSubmit(user, VALID_CURRENT, "Sh0rt!aaaa", "Sh0rt!aaaa");

    expect(screen.getByRole("alert").textContent).toMatch(/at least 12 characters/i);
    expect(mockChangePassword).not.toHaveBeenCalled();
  });

  it("rejects a password that fails the complexity policy", async () => {
    const user = userEvent.setup();
    render(<ChangePasswordDialog open onClose={mockOnClose} />);

    // 12+ chars but only lowercase + digits (2 of 4 classes)
    await fillAndSubmit(user, VALID_CURRENT, "abcdefghij12", "abcdefghij12");

    expect(screen.getByRole("alert").textContent).toMatch(/3 of/i);
    expect(mockChangePassword).not.toHaveBeenCalled();
  });

  it("rejects mismatched confirmation", async () => {
    const user = userEvent.setup();
    render(<ChangePasswordDialog open onClose={mockOnClose} />);

    await fillAndSubmit(user, VALID_CURRENT, VALID_NEW, "DifferentP@ss1");

    expect(screen.getByRole("alert").textContent).toMatch(/do not match/i);
    expect(mockChangePassword).not.toHaveBeenCalled();
  });

  it("rejects reusing the current password", async () => {
    const user = userEvent.setup();
    render(<ChangePasswordDialog open onClose={mockOnClose} />);

    await fillAndSubmit(user, VALID_CURRENT, VALID_CURRENT, VALID_CURRENT);

    expect(screen.getByRole("alert").textContent).toMatch(/different from your current/i);
    expect(mockChangePassword).not.toHaveBeenCalled();
  });

  it("submits valid credentials with revokeOtherSessions enabled and closes", async () => {
    const user = userEvent.setup();
    render(<ChangePasswordDialog open onClose={mockOnClose} />);

    await fillAndSubmit(user, VALID_CURRENT, VALID_NEW, VALID_NEW);

    await waitFor(() => {
      expect(mockChangePassword).toHaveBeenCalledWith({
        currentPassword: VALID_CURRENT,
        newPassword: VALID_NEW,
        revokeOtherSessions: true,
      });
    });
    expect(mockToastSuccess).toHaveBeenCalledWith("Password changed.");
    expect(mockOnClose).toHaveBeenCalled();
  });

  it("omits revokeOtherSessions when the checkbox is unchecked", async () => {
    const user = userEvent.setup();
    render(<ChangePasswordDialog open onClose={mockOnClose} />);

    await user.click(screen.getByRole("checkbox", { name: /Sign out all other devices/ }));
    await fillAndSubmit(user, VALID_CURRENT, VALID_NEW, VALID_NEW);

    await waitFor(() => {
      expect(mockChangePassword).toHaveBeenCalledWith({
        currentPassword: VALID_CURRENT,
        newPassword: VALID_NEW,
        revokeOtherSessions: false,
      });
    });
  });

  it("shows a friendly error when the current password is wrong", async () => {
    const user = userEvent.setup();
    mockChangePassword.mockResolvedValue({
      data: null,
      error: { code: "INVALID_PASSWORD", status: 400 },
    });
    render(<ChangePasswordDialog open onClose={mockOnClose} />);

    await fillAndSubmit(user, "WrongP@ssword1", VALID_NEW, VALID_NEW);

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toMatch(/current password isn't right/i);
    });
    expect(mockOnClose).not.toHaveBeenCalled();
  });

  it("shows a rate-limit error on 429", async () => {
    const user = userEvent.setup();
    mockChangePassword.mockResolvedValue({
      data: null,
      error: { status: 429 },
    });
    render(<ChangePasswordDialog open onClose={mockOnClose} />);

    await fillAndSubmit(user, VALID_CURRENT, VALID_NEW, VALID_NEW);

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toMatch(/too many attempts/i);
    });
  });

  it("closes when Cancel is clicked", async () => {
    const user = userEvent.setup();
    render(<ChangePasswordDialog open onClose={mockOnClose} />);

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(mockOnClose).toHaveBeenCalled();
  });
});
