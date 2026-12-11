// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import VerifyEmailForm from "@/components/auth/VerifyEmailForm";
import SignUpForm from "@/components/auth/SignUpForm";

const nav = vi.hoisted(() => ({
  search: "email=jamie%40example.com",
  push: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(nav.search),
  useRouter: () => ({ push: nav.push, refresh: nav.refresh }),
}));

const signUpEmail = vi.hoisted(() => vi.fn());

vi.mock("@/lib/auth-client", () => ({
  signUp: { email: signUpEmail },
}));

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  nav.search = "email=jamie%40example.com";
  nav.push.mockClear();
  nav.refresh.mockClear();
  signUpEmail.mockReset();
  fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({ status: true }) }));
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("VerifyEmailForm copy", () => {
  it("keeps the check-your-inbox flow without claiming a specific email was sent", () => {
    render(<VerifyEmailForm emailConfigured />);

    expect(screen.getByRole("heading", { name: "Check your inbox" })).toBeTruthy();
    expect(
      screen.getByText("We'll email jamie@example.com next steps if it needs verification or account help."),
    ).toBeTruthy();
    expect(screen.getByText(/Check your inbox and spam folder/)).toBeTruthy();

    // Old false claims — must never come back.
    expect(screen.queryByText(/We've sent a verification link/)).toBeNull();
    expect(screen.queryByText(/We've emailed you/)).toBeNull();
    expect(screen.queryByText(/Click the link in the email/)).toBeNull();
    expect(screen.queryByText(/Verification link resent/)).toBeNull();
  });

  it("hedges the resend confirmation — a generic 200 does not prove a send", async () => {
    const user = userEvent.setup();
    render(<VerifyEmailForm emailConfigured />);

    await user.click(screen.getByRole("button", { name: "Resend verification email" }));

    expect(await screen.findByRole("button", { name: "Verification email requested" })).toBeTruthy();
    expect(screen.getByRole("status")).toHaveTextContent(/it's on its way/);
    expect(screen.queryByText(/Verification link resent/)).toBeNull();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/auth/send-verification-email",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("refuses to resend when email is not configured instead of faking success", async () => {
    const user = userEvent.setup();
    render(<VerifyEmailForm emailConfigured={false} />);

    await user.click(screen.getByRole("button", { name: "Resend verification email" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/not configured on this server/);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Resend verification email" })).toBeTruthy();
  });

  it("surfaces a failed resend as an error, not a confirmation", async () => {
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 500,
      json: async () => ({ message: "boom" }),
    });
    const user = userEvent.setup();
    render(<VerifyEmailForm emailConfigured />);

    await user.click(screen.getByRole("button", { name: "Resend verification email" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/Could not send the verification email/);
    expect(screen.queryByRole("button", { name: "Verification email requested" })).toBeNull();
  });
});

describe("SignUpForm copy", () => {
  it("makes no email-send claim of its own", () => {
    render(<SignUpForm emailConfigured emailVerificationRequired />);

    expect(screen.getByRole("heading", { name: "Create your account" })).toBeTruthy();
    expect(screen.queryByText(/check your inbox/i)).toBeNull();
    expect(screen.queryByText(/we'?ve sent/i)).toBeNull();
    expect(screen.queryByText(/we'?ve emailed/i)).toBeNull();
    expect(screen.queryByText(/verification link/i)).toBeNull();
  });

  it("blocks sign-up loudly when email is not configured", async () => {
    const user = userEvent.setup();
    render(<SignUpForm emailConfigured={false} emailVerificationRequired />);

    expect(screen.getByText(/Email verification is not configured/)).toBeTruthy();

    await user.type(screen.getByLabelText("Your name"), "Jamie Example");
    await user.type(screen.getByLabelText("Email"), "jamie@example.com");
    await user.type(screen.getByLabelText("Password"), "SecureP@ssw0rd123");
    await user.type(screen.getByLabelText("Confirm password"), "SecureP@ssw0rd123");
    await user.click(screen.getByRole("button", { name: "Create account" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/not configured on this server/);
    expect(signUpEmail).not.toHaveBeenCalled();
    expect(nav.push).not.toHaveBeenCalled();
  });

  it("shows the exact complexity message client-side for a weak password", async () => {
    const user = userEvent.setup();
    render(<SignUpForm emailConfigured emailVerificationRequired />);

    await user.type(screen.getByLabelText("Your name"), "Jamie Example");
    await user.type(screen.getByLabelText("Email"), "jamie@example.com");
    // 16 chars (passes length) but only lowercase → 1 of 4 classes.
    await user.type(screen.getByLabelText("Password"), "abcdefghijklmnop");
    await user.type(screen.getByLabelText("Confirm password"), "abcdefghijklmnop");
    await user.click(screen.getByRole("button", { name: "Create account" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      "Password must contain at least 3 of: uppercase letters, lowercase letters, numbers, and special characters.",
    );
    // Blocked before any network round-trip.
    expect(signUpEmail).not.toHaveBeenCalled();
    expect(nav.push).not.toHaveBeenCalled();
  });

  it("skips verification on an installer-managed desktop install and lands on the dashboard", async () => {
    signUpEmail.mockResolvedValue({ error: null });
    const user = userEvent.setup();
    render(<SignUpForm emailConfigured={false} emailVerificationRequired={false} />);

    // No banner and no block: there is no mail server to configure.
    expect(screen.queryByText(/Email verification is not configured/)).toBeNull();

    await user.type(screen.getByLabelText("Your name"), "Jamie Example");
    await user.type(screen.getByLabelText("Email"), "jamie@example.com");
    await user.type(screen.getByLabelText("Password"), "SecureP@ssw0rd123");
    await user.type(screen.getByLabelText("Confirm password"), "SecureP@ssw0rd123");
    await user.click(screen.getByRole("button", { name: "Create account" }));

    await vi.waitFor(() => expect(nav.push).toHaveBeenCalledWith("/dashboard"));
    expect(signUpEmail).toHaveBeenCalledTimes(1);
    expect(nav.push).not.toHaveBeenCalledWith(expect.stringContaining("/auth/verify-email"));
  });
});
