// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { Field } from "@/components/ui/Field";
import { Input } from "@/components/ui/inputs";

/**
 * Regression guard for the Field a11y contract (WCAG 1.3.1 / 3.3.1 / 4.1.2):
 * label ↔ control association, error rendering as a live alert, and
 * aria-describedby wiring. Refactors must not drop any of these.
 */
describe("Field accessibility wiring", () => {
  it("associates the label with the control via htmlFor/id", () => {
    render(
      <Field label="Client name" htmlFor="client-name">
        <Input />
      </Field>,
    );
    const input = screen.getByLabelText("Client name");
    expect(input).toHaveAttribute("id", "client-name");
  });

  it("auto-generates a matching id when htmlFor is omitted", () => {
    render(
      <Field label="Reference">
        <Input />
      </Field>,
    );
    const input = screen.getByLabelText("Reference");
    expect(input).toHaveAttribute("id");
    expect(input.getAttribute("id")).not.toBe("");
  });

  it("renders the error with role=alert and points aria-describedby at it", () => {
    render(
      <Field label="Email" htmlFor="email" error="Email is required">
        <Input />
      </Field>,
    );
    const input = screen.getByLabelText("Email");
    expect(input).toHaveAttribute("aria-invalid", "true");

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Email is required");
    expect(alert).toHaveAttribute("id", "email-error");

    const describedBy = input.getAttribute("aria-describedby") ?? "";
    expect(describedBy.split(" ")).toContain("email-error");
  });

  it("describes the control with the hint when there is no error", () => {
    render(
      <Field label="Postcode" htmlFor="postcode" hint="e.g. SW1A 1AA">
        <Input />
      </Field>,
    );
    const input = screen.getByLabelText("Postcode");
    expect(input).not.toHaveAttribute("aria-invalid");
    expect(input.getAttribute("aria-describedby")).toContain("postcode-hint");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("sets the native required attribute from the Field's required prop", () => {
    render(
      <Field label="Title" required>
        <Input />
      </Field>,
    );
    // The label carries an aria-hidden "*" indicator, so match by prefix.
    const input = screen.getByRole("textbox", { name: /^Title/ });
    expect(input).toBeRequired();
  });

  it("groupLabel mode labels the group rather than a single control", () => {
    render(
      <Field label="Notification options" groupLabel>
        <input aria-label="Email alerts" />
      </Field>,
    );
    expect(screen.getByRole("group", { name: "Notification options" })).toBeInTheDocument();
    expect(screen.getByLabelText("Email alerts")).toBeInTheDocument();
  });
});
