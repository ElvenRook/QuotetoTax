// @vitest-environment jsdom
/**
 * Mobile device compatibility suite.
 *
 * Policy: every PR that touches the main app — features, updates, security,
 * audit — runs this suite automatically, because it lives in `tests/unit/`
 * and therefore in the required `lint · typecheck · test · audit` CI gate,
 * which executes in parallel with `e2e · cross-browser`. The e2e job adds the
 * layout-level checks jsdom cannot compute (44px tap targets, horizontal
 * overflow on pixel-7 / galaxy-s8 / iphone-15); this suite covers the
 * conventions that must hold structurally on every change:
 *
 *  1. viewport meta (device-width, viewportFit cover — safe-area geometry
 *     depends on it),
 *  2. app-shell mobile chrome (safe-area insets, bottom tab bar behaviour,
 *     content clearance, dynamic viewport height, ≥44px icon targets),
 *  3. mobile keyboards on numeric/phone inputs (inputMode / type=tel),
 *  4. the no-HTML-tables convention for component markup.
 *
 * jsdom has no layout engine: it cannot measure pixels, evaluate env(), or
 * apply Tailwind breakpoints — so breakpoint/safe-area rules are asserted on
 * the exact class names that implement them, and will fail loudly if a
 * refactor drops them.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { ComponentPropsWithoutRef } from "react";
import fs from "node:fs";
import path from "node:path";

// AppShell pulls in session-bound chrome (org/team switchers, notifications,
// user menu, theme). None of it is under test — the shell's layout is.
vi.mock("next/navigation", () => ({ usePathname: () => "/dashboard" }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: ComponentPropsWithoutRef<"a">) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/components/ui/ThemeToggle", () => ({ ThemeToggle: () => null }));
vi.mock("@/components/org/OrgSwitcher", () => ({
  OrgSwitcher: () => null,
  OrgSwitcherMobile: () => null,
}));
vi.mock("@/components/team/TeamSwitcher", () => ({
  TeamSwitcher: () => null,
  TeamSwitcherMobile: () => null,
}));
vi.mock("@/components/notifications/NotificationBell", () => ({ NotificationBell: () => null }));
vi.mock("@/components/layout/SessionWarningBanner", () => ({ SessionWarningBanner: () => null }));
vi.mock("@/components/layout/UserMenu", () => ({ UserMenu: () => null }));

import { AppShell } from "@/components/layout/AppShell";
import { MoneyInput, PercentInput } from "@/components/ui/inputs";

const read = (...p: string[]) => fs.readFileSync(path.join(process.cwd(), ...p), "utf8");

function renderShell() {
  return render(
    <AppShell businessName="Acme Ltd" role="owner">
      <div data-testid="page-content">page</div>
    </AppShell>,
  );
}

describe("viewport meta configuration", () => {
  it("serves device-width with viewportFit cover so safe-area insets resolve", () => {
    const layout = read("src", "app", "layout.tsx");
    expect(layout).toContain('width: "device-width"');
    expect(layout).toContain("initialScale: 1");
    // Dropping viewportFit: "cover" zeroes env(safe-area-inset-*) on iOS.
    expect(layout).toContain('viewportFit: "cover"');
  });
});

describe("app shell — mobile chrome", () => {
  it("mobile top bar: safe-area padding, 56px min height, hidden at lg", () => {
    const { container } = renderShell();
    const header = container.querySelector("header");
    expect(header).not.toBeNull();
    const cls = header!.className;
    expect(cls).toContain("pt-[env(safe-area-inset-top)]");
    expect(cls).toContain("min-h-14");
    expect(cls).toContain("lg:hidden");
  });

  it("bottom tab bar: fixed, desktop-hidden, home-indicator safe area, full tab set", () => {
    renderShell();
    const bottomNav = screen.getByRole("navigation", { name: "Quick navigation" });
    const cls = bottomNav.className;
    expect(cls).toContain("fixed");
    expect(cls).toContain("bottom-0");
    expect(cls).toContain("lg:hidden");
    const safeArea = bottomNav.firstElementChild;
    expect(safeArea?.className).toContain("pb-[env(safe-area-inset-bottom)]");
    // MOBILE_NAV (10 tabs for the owner role) + the centre "New quotation" FAB.
    expect(safeArea!.querySelectorAll("a").length).toBeGreaterThanOrEqual(10);
  });

  it("content clears the bottom tab bar on mobile and reclaims space at lg", () => {
    renderShell();
    const content = screen.getByTestId("page-content").parentElement!;
    expect(content.className).toContain("pb-24");
    expect(content.className).toContain("lg:pb-10");
  });

  it("desktop sidebar is hidden below the lg breakpoint", () => {
    const { container } = renderShell();
    const aside = container.querySelector("aside");
    expect(aside).not.toBeNull();
    expect(aside!.className).toMatch(/\bhidden\b/);
    expect(aside!.className).toContain("lg:flex");
  });

  it("shell grows to the dynamic viewport height (mobile browser chrome)", () => {
    const { container } = renderShell();
    const root = container.firstElementChild as HTMLElement;
    expect(root.className).toContain("min-h-dvh");
  });

  it("icon-only chrome actions meet the 44px minimum touch target", () => {
    const { container } = renderShell();
    const help = container.querySelector('header a[aria-label="Help"]');
    expect(help?.className).toContain("size-11");
    const fab = container.querySelector(
      'nav[aria-label="Quick navigation"] a[aria-label="New quotation"]',
    );
    expect(fab?.className).toContain("size-14");
  });
});

describe("mobile keyboards on data-entry inputs", () => {
  it("MoneyInput opens the decimal keypad", () => {
    render(<MoneyInput valuePence={2000} onChange={() => {}} aria-label="money" />);
    const input = screen.getByLabelText("money");
    expect(input).toHaveAttribute("inputmode", "decimal");
    // type="text" keeps mobile browsers from showing the number-spinner UI;
    // inputMode is what selects the keypad.
    expect(input).toHaveAttribute("type", "text");
  });

  it("PercentInput opens the decimal keypad", () => {
    render(<PercentInput valueBp={500} onChange={() => {}} aria-label="percent" />);
    expect(screen.getByLabelText("percent")).toHaveAttribute("inputmode", "decimal");
  });

  it("phone fields use type=tel so mobiles open the dialer keypad", () => {
    expect(read("src", "components", "clients", "ClientForm.tsx")).toContain('type="tel"');
  });
});

describe("no HTML tables in component markup", () => {
  // Pre-existing exceptions (data grids in scroll wrappers) — see AGENTS.md
  // "No HTML tables on page". New components must use flex/truncate lists.
  // A whitelist entry that no longer contains a table must be pruned (asserted
  // below) so the list cannot rot into a silent blessing.
  const LEGACY_TABLES = ["CsvImportModal.tsx", "FloorPlanRoomList.tsx", "CookieTable.tsx", "LegalMarkdown.tsx"];

  function tsxFiles(dir: string): string[] {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) return tsxFiles(full);
      return entry.name.endsWith(".tsx") ? [full] : [];
    });
  }

  it("stays table-free outside the documented legacy exceptions", () => {
    const offenders = tsxFiles(path.join(process.cwd(), "src", "components"))
      .filter((file) => /<table(\s|>)/.test(fs.readFileSync(file, "utf8")))
      .map((file) => path.basename(file))
      .filter((name) => !LEGACY_TABLES.includes(name));
    expect(offenders).toEqual([]);
  });

  it("legacy exception list only names files that still contain a table", () => {
    const files = tsxFiles(path.join(process.cwd(), "src", "components"));
    for (const name of LEGACY_TABLES) {
      const file = files.find((f) => path.basename(f) === name);
      expect(file, `${name} not found — prune it from LEGACY_TABLES`).toBeTruthy();
      expect(
        /<table(\s|>)/.test(fs.readFileSync(file!, "utf8")),
        `${name} no longer contains a table — prune it from LEGACY_TABLES`,
      ).toBe(true);
    }
  });
});
