// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AuthCard } from "@/components/auth/AuthCard";

describe("AuthCard", () => {
  it("renders eyebrow, title, subtitle, children and footer", () => {
    render(
      <AuthCard
        eyebrow="Welcome back"
        title="Sign in"
        subtitle="Sign in to create quotations for your business."
        footer={<p>Protected with two-factor authentication</p>}
      >
        <form aria-label="Sign-in form">
          <input aria-label="Email" />
        </form>
      </AuthCard>,
    );

    expect(screen.getByText("Welcome back")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Sign in", level: 1 })).toBeTruthy();
    expect(screen.getByText("Sign in to create quotations for your business.")).toBeTruthy();
    expect(screen.getByRole("form", { name: "Sign-in form" })).toBeTruthy();
    expect(screen.getByText("Protected with two-factor authentication")).toBeTruthy();
  });

  it("omits optional sections when not provided", () => {
    render(
      <AuthCard title="Loading">
        <p>content</p>
      </AuthCard>,
    );

    expect(screen.getByRole("heading", { name: "Loading", level: 1 })).toBeTruthy();
    expect(screen.queryByText(/Welcome back/)).toBeNull();
    expect(screen.queryByRole("paragraph", { name: /Protected/ })).toBeNull();
  });
});