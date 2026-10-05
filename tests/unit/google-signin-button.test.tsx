// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/lib/auth-client", () => ({
  signIn: { social: vi.fn() },
}));

const originalFlag = process.env.NEXT_PUBLIC_GOOGLE_AUTH_ENABLED;

async function setFlag(value: string | undefined) {
  // The module reads the flag at import time — reset modules so each case
  // evaluates the flag fresh (mirrors a real rebuild with a new env var).
  vi.resetModules();
  if (value === undefined) delete process.env.NEXT_PUBLIC_GOOGLE_AUTH_ENABLED;
  else process.env.NEXT_PUBLIC_GOOGLE_AUTH_ENABLED = value;
  return import("@/components/auth/GoogleSignInButton");
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
  if (originalFlag === undefined) delete process.env.NEXT_PUBLIC_GOOGLE_AUTH_ENABLED;
  else process.env.NEXT_PUBLIC_GOOGLE_AUTH_ENABLED = originalFlag;
  vi.resetModules();
});

describe("GoogleSignInButton flag gating", () => {
  it("renders the button when the flag is exactly 'true'", async () => {
    const mod = await setFlag("true");
    render(<mod.GoogleSignInButton next="/dashboard" />);
    expect(screen.getByRole("button", { name: /continue with google/i })).toBeTruthy();
  });

  it("renders nothing when the flag is unset", async () => {
    const mod = await setFlag(undefined);
    const { container } = render(<mod.GoogleSignInButton next="/dashboard" />);
    expect(container.innerHTML).toBe("");
  });

  it('renders nothing when the flag is the string "false" (Boolean("false") trap)', async () => {
    const mod = await setFlag("false");
    const { container } = render(<mod.GoogleSignInButton next="/dashboard" />);
    expect(container.innerHTML).toBe("");
  });

  it("renders nothing for any other truthy-looking value", async () => {
    for (const value of ["1", "yes", "", "TRUE"]) {
      const mod = await setFlag(value);
      const { container } = render(<mod.GoogleSignInButton next="/dashboard" />);
      expect(container.innerHTML).toBe("");
      cleanup();
    }
  });
});

describe("GoogleSignInButton interaction", () => {
  it("calls signIn.social with the provider and the social-return callbackURL", async () => {
    const { signIn } = await import("@/lib/auth-client");
    const mod = await setFlag("true");
    vi.mocked(signIn.social).mockResolvedValue({ data: null, error: null } as never);

    render(<mod.GoogleSignInButton next="/quotations" />);
    await userEvent.click(screen.getByRole("button", { name: /continue with google/i }));

    // Round-trips through /api/auth/social-return so the Google session cookie
    // is re-issued without Max-Age (browser-session cookie, like email sign-in).
    expect(signIn.social).toHaveBeenCalledWith({
      provider: "google",
      callbackURL: "/api/auth/social-return?next=%2Fquotations",
    });
  });

  it("shows a fallback error when the provider rejects the sign-in", async () => {
    const { signIn } = await import("@/lib/auth-client");
    const mod = await setFlag("true");
    vi.mocked(signIn.social).mockResolvedValue({ data: null, error: { message: "provider not configured" } } as never);

    render(<mod.GoogleSignInButton next="/dashboard" />);
    await userEvent.click(screen.getByRole("button", { name: /continue with google/i }));

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toMatch(/google sign-in isn't available/i);
  });
});
