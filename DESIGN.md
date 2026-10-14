---
name: QuotetoTax
description: Manage the work. Manage the money. Keep the paperwork under control.
colors:
  primary-50: "#eff6ff"
  primary-100: "#dbeafe"
  primary-200: "#bfdbfe"
  primary-500: "#3b82f6"
  primary-600: "#2563eb"
  primary-700: "#1d4ed8"
  primary-800: "#1e40af"
  primary-900: "#1e3a8a"
  background: "#ffffff"
  foreground: "#0f172a"
  surface: "#ffffff"
  surface-muted: "#f8fafc"
  border-muted: "#e2e8f0"
  text-muted: "#64748b"
  text-faint: "#94a3b8"
  success: "#16a34a"
  warning: "#d97706"
  danger: "#dc2626"
typography:
  display:
    fontFamily: "Geist, ui-sans-serif, system-ui, -apple-system, sans-serif"
    fontSize: "30px"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "-0.02em"
  headline:
    fontFamily: "Geist, ui-sans-serif, system-ui, -apple-system, sans-serif"
    fontSize: "24px"
    fontWeight: 600
    lineHeight: 1.3
  title:
    fontFamily: "Geist, ui-sans-serif, system-ui, -apple-system, sans-serif"
    fontSize: "16px"
    fontWeight: 600
    lineHeight: 1.4
  body:
    fontFamily: "Geist, ui-sans-serif, system-ui, -apple-system, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Geist, ui-sans-serif, system-ui, -apple-system, sans-serif"
    fontSize: "14px"
    fontWeight: 500
    lineHeight: 1.4
  mono:
    fontFamily: "Geist Mono, ui-monospace, monospace"
    fontSize: "11px"
    fontWeight: 400
    lineHeight: 1
rounded:
  sm: "4px"
  md: "6px"
  lg: "8px"
  xl: "12px"
  2xl: "16px"
  full: "9999px"
spacing:
  "1": "4px"
  "2": "8px"
  "2.5": "10px"
  "3": "12px"
  "4": "16px"
  "5": "20px"
  "6": "24px"
  "8": "32px"
components:
  button-primary:
    backgroundColor: "{colors.primary-700}"
    textColor: "#ffffff"
    typography: "{typography.label}"
    rounded: "{rounded.lg}"
    height: "44px"
    padding: "0 16px"
  button-primary-hover:
    backgroundColor: "{colors.primary-800}"
    textColor: "#ffffff"
    rounded: "{rounded.lg}"
    height: "44px"
    padding: "0 16px"
  button-primary-active:
    backgroundColor: "{colors.primary-900}"
    textColor: "#ffffff"
    rounded: "{rounded.lg}"
    height: "44px"
    padding: "0 16px"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "#334155"
    typography: "{typography.label}"
    rounded: "{rounded.lg}"
    height: "44px"
    padding: "0 16px"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "#475569"
    typography: "{typography.label}"
    rounded: "{rounded.lg}"
    height: "44px"
    padding: "0 16px"
  button-danger:
    backgroundColor: "{colors.danger}"
    textColor: "#ffffff"
    typography: "{typography.label}"
    rounded: "{rounded.lg}"
    height: "44px"
    padding: "0 16px"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.foreground}"
    typography: "{typography.body}"
    rounded: "{rounded.lg}"
    height: "44px"
    padding: "10px 12px"
  card:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.xl}"
---

# Design System: QuotetoTax

## Overview

**Creative North Star: "The Site Office"**

QuotetoTax looks like the organised working office of a trade business: the clipboard, the job sheet, the day book — everything where a busy owner expects to find it, readable at a glance in a van, usable one-handed on a stair. The system is warm and plain-spoken in the way a good tool is: no jargon in the chrome, no ceremony in the controls, nothing that makes someone feel they need training before they can send an invoice. Warmth here comes from language and familiarity, not decoration — the interface stays quiet so the money, the dates and the next action can be loud.

Density is practical rather than tight: generous touch targets (44px minimum), hairline-bordered surfaces sitting on a soft slate canvas, one utility blue that only ever means action, and a single type family (Geist) doing all the work through weight and size. The light theme is canonical because owners send this work to customers — quotes, invoices and prints are part of what the brand looks like from the outside; dark mode exists for the owner working late, not as the identity.

Confirmed rejections: accountant-speak and accounting-software conventions (PRODUCT.md's binding anti-position) and corporate banking coldness. Never both stiff and clever. The look earns trust by being legible, predictable and honest about numbers.

**Key Characteristics:**
- Warm, plain-spoken chrome; sentence-case copy throughout
- Trust Blue reserved for action and focus — never decoration
- Grounded surfaces: hairline borders at rest, elevation only on state
- Touch-first geometry: 44px minimum targets, 8px interactive radius, 12px card radius
- Light, send-ready output; dark mode as a working alternative, not the identity
- One family (Geist) + one mono (Geist Mono) — hierarchy by weight and size, not by typeface shopping

## Colors

A quiet slate-neutral field carrying one decisive utility blue, with a small semantic trio for status; light and dark are full parallel scales, light is canonical.

### Primary

- **Trust Blue — tint wash** (`primary-50`, `primary-100`): page-header icon tiles, active nav item wash (`bg-primary-50 text-primary-800`), soft informational fills. Never a page background.
- **Trust Blue — disabled wash** (`primary-200`): disabled primary buttons at rest. The blue visibly "switches off" rather than greying out.
- **Trust Blue — live accent** (`primary-500`): the dark-theme primary and the light-theme hover accents; secondary focus treatments.
- **Trust Blue — focus & commitment** (`primary-600`): the global focus ring, links, focus borders on inputs. The most-repeated blue on the site.
- **Trust Blue — action rest** (`primary-700`): primary buttons at rest, the app logo mark, the sidebar "New quotation" CTA, active nav text in dark mode.
- **Trust Blue — action hover/active** (`primary-800`, `primary-900`): button hover and press states, active nav text in light mode.

### Tertiary

- **Job Green** (`success`): paid, accepted, delivered, healthy states — the "money arrived / work accepted" signal.
- **Caution Amber** (`warning`): expiring, attention-soon states.
- **Stop Red** (`danger`): overdue invoices (solid, inverted), validation errors, danger buttons, destructive confirms.

### Neutral

- **Paper White** (`background`, `surface`): the canvas body and every card/input face — white surfaces on a tinted field.
- **Slate Field** (`surface-muted`): the app canvas behind cards (slate-50), disabled input fills, kbd faces.
- **Hairline Slate** (`border-muted`): every resting border — cards, inputs, dividers, the sidebar edge (slate-200).
- **Working Grey** (`text-muted`, `text-faint`): descriptions, placeholders, timestamps, hints (slate-500 / slate-400).
- **Ink** (`foreground`): headings and body copy (slate-900).

The dark theme (`.dark`, class-based via next-themes) swaps to a zinc-neutral field with lifted blue steps; it is a full parallel scale, not an inversion.

### Named Rules

**The Blue-Is-Action Rule.** On interactive elements, Trust Blue means "this is live": clickable, focused, or the primary commit of the screen. Blue never appears as decoration on a control that isn't interactive, and a screen commits to at most one solid-blue primary action.

**The Light-Is-For-Sending Rule.** Anything a customer or HMRC will see — PDFs, emails, printed pages — renders in the light theme, always. Dark mode is an owner's-night feature; the brand's outward face is white paper.

## Typography

**Display Font:** Geist Sans (with `ui-sans-serif, system-ui, -apple-system, sans-serif` fallback)
**Body Font:** Geist Sans (same stack — one family across the whole product)
**Label/Mono Font:** Geist Mono (for `kbd` shortcut chips, tokens and code-ish values)

**Character:** One friendly-precise grotesque doing everything through weight and size. Geist reads modern without reading startup-cute: digits are clear for money, the voice stays plain at 14px, and the single mono cut makes shortcuts feel like hardware keys rather than code.

### Hierarchy

- **Display** (700, 30px, line-height 1.2, tracking -0.02em): dashboard money figures (`text-3xl font-bold tracking-tight`) — the numbers the owner came to see.
- **Headline** (600, 24px desktop / 20px base, line-height 1.3): page titles in `PageHeader`; legal/help titles may step to 30px.
- **Title** (600, 16px, line-height 1.4): card and section headings, dialog titles.
- **Body** (400, 16px, line-height 1.5): content, form values, table-free lists. Secondary descriptions step down to 14px in Working Grey.
- **Label** (500, 14px): buttons, nav items, field labels, tabs. Badges and chips step to 12px medium.
- **Mono** (400, 11px): `kbd` chips (`Ctrl K`), inline technical values.

### Named Rules

**The Sentence-Case Rule.** All UI copy is sentence case ("New quotation", "Part paid"). Full caps is reserved for alarm — the `OVERDUE` badge earns it; nothing else may shout.

## Layout

The app shell flips at **1024px (`lg`)** and is built from a tinted canvas with white content surfaces.

- **Desktop (≥1024px):** fixed 240px sidebar (white, hairline right border) + content offset `lg:pl-60`. Content sits in a centred `max-w-6xl` (1152px) container, `px-4 → sm:px-6`, `py-6` page rhythm (`lg:pt-8`, `lg:pb-10`).
- **Mobile (<1024px):** sticky top bar (min-height 56px, `pt-[env(safe-area-inset-top)]`) + fixed bottom tab bar (`pb-[env(safe-area-inset-bottom)]`), single-column content with `pb-24` so the last row clears the tabs. FAB/primary action lives above the tabs.
- **Spacing rhythm:** 4px base grid. Page padding 16/24px; control gaps 8/12/16px; card interiors 16–32px depending on density. Nothing sits closer than 8px to a sibling it isn't paired with.
- **Forms:** one column at base, expanding to multi-column at `sm`/`md`/`lg`. Inputs are full-width in their cell.
- **Lists:** flex layouts with `truncate`/`min-w-0` — no HTML tables on page. Rows ≥44px.
- **Touch:** every interactive target ≥44×44px; icon-only actions get `size-11` hit areas even when the glyph is 20–24px.

### Named Rules

**The Shell-Flip Rule.** 1024px is the only structural breakpoint: below it, top bar + bottom tabs; above it, sidebar + centred container. Components don't invent their own navigation breakpoints.

## Elevation & Depth

The system is **grounded, and lifts only on state**. Every surface rests on a hairline border (slate/zinc 200-level) with a barely-there `shadow-sm` — depth is carried mostly by the border, with the shadow as a soft seat. Elevation is information: a card that lifts is responding to you (hover → `shadow-md`), and true elevation (`shadow-lg`/`shadow-xl`) is reserved for things that float above the page — dialogs, dropdowns, command palette, toasts. Dark mode leans harder on borders since shadows barely read on near-black.

### Shadow Vocabulary

- **Seat** (`box-shadow: 0 1px 2px 0 rgb(0 0 0 / 0.05)` — Tailwind `shadow-sm`): resting state for cards, inputs, primary buttons.
- **Response** (`box-shadow: 0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1)` — `shadow-md`): hover-lift on hoverable cards and secondary buttons.
- **Float** (`box-shadow: 0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1)` — `shadow-lg`): dropdown menus, popovers.
- **Overworld** (`box-shadow: 0 20px 25px -5px rgb(0 0 0 / 0.1), 0 8px 10px -6px rgb(0 0 0 / 0.1)` — `shadow-xl`): modal dialogs (over a slate-900/50 scrim), command palette.

### Named Rules

**The Grounded-by-Default Rule.** Surfaces are flat at rest — border first, faint seat shadow second. Shadow appears meaningfully only as a response to state or as overlay elevation; there are no permanently floating cards, no stacked-paper effects, no glow.

## Shapes

Friendly-utilitarian corners at three deliberate steps, always on hairline borders: **interactive elements are gently curved (8px — `rounded-lg`)**, **containers are softer (12px — `rounded-xl`)**, and **anything that is a tag, pill or status becomes fully round (9999px)**. Small utility bits (kbd chips, password toggle, tiny menus) take 6px (`rounded-md`); rare large panels take 16px (`rounded-2xl`). Page-header icon tiles are 12px-radius squares sized 36–44px. Borders are always 1px; there is no double-border nesting and no sharp 0-radius control anywhere. Focus is drawn as a 2px Trust Blue outline with 2px offset (radius 2px), globally.

## Components

### Buttons

Sturdy, square-feeling blocks that fill their height — the primary action is always the heaviest object on the row.

- **Shape:** gently curved (8px radius); heights 36px (`sm`) / 44px (`md`, default) / 48px (`lg`); horizontal padding 12–24px by size; medium weight, 14px labels.
- **Primary:** Trust Blue action-rest fill with white text; hover deepens one step (plus a faint seat shadow), press deepens again and drops the shadow; disabled washes to the palest blue with `not-allowed` cursor.
- **Secondary:** white face, hairline slate border, slate-700 text; hover tints to slate-50.
- **Ghost:** transparent, slate-600 text; hover fills slate-100 and inks darker. Used for row-level and toolbar actions.
- **Danger:** solid Stop Red with white text, same state ladder as primary.
- **Focus:** global 2px blue outline, 2px offset — never removed.
- **Loading:** icon swaps to a spinning loader and the label becomes "Please wait…" (`aria-busy`); the button disables itself.

### Inputs / Fields

- **Style:** gently curved (8px), white face, hairline slate-300 stroke, 44px minimum height, 16px text (never smaller — mobile browsers zoom), faint seat shadow, `shadow-sm`.
- **Focus:** stroke shifts to Trust Blue focus + a 20%-opacity blue ring; outline suppressed on the field itself (the ring is the signal).
- **Error:** stroke and ring switch to Stop Red (`aria-invalid`), message below in red at 14px.
- **Disabled:** slate-50 fill, faint text, `not-allowed`.
- **Money (signature):** `£` prefix sits inside the left edge in Working Grey; accepts loose UK input and normalises on blur to two decimals. **Percent (signature):** `%` suffix inside the right edge; stores basis points, normalises on blur. Both use `inputMode="decimal"`.

### Cards / Containers

- **Corner Style:** soft (12px radius).
- **Background:** Paper White on the Slate Field canvas; dark mode zinc-900 on zinc-950.
- **Border:** hairline slate-200 at rest; hoverable cards deepen the stroke one step.
- **Shadow Strategy:** seat shadow at rest; `hoverable` cards lift to `shadow-md` on hover.
- **Internal Padding:** context-set, 16–32px (page sections 24px; dense lists 16px).

### Status Badges

- **Style:** fully-round pill, 12px medium, generous whitespace (`px-2.5 py-0.5`), nowrap.
- **Assignment:** tinted wash + matching border + deep text of the same hue (50-fill / 700-text pattern) for neutral states — Draft slate, Sent blue, Accepted green, Rejected/expiring red/amber.
- **Alarm exception:** OVERDUE inverts — solid Stop Red, white text, red-700 border. The only badge allowed to shout.

### Navigation

- **Sidebar items:** 44px tall, 8px radius, 12px horizontal padding, 14px medium, 20px icon leading. Active = `primary-50` wash with `primary-800` text (`aria-current="page"`); rest = slate-600, hover fills slate-100.
- **Sidebar CTA:** full-width 44px primary-blue "New quotation" block at the top — the only solid-blue object in the sidebar.
- **Mobile:** sticky top bar (brand mark + help) over fixed bottom tabs; tabs are icon+label, icon-only below the smallest breakpoint; safe-area insets respected both ends.
- **Command palette:** `Ctrl K` kbd chip lives in the sidebar footer; palette floats as an `Overworld` elevation panel.

### App Mark

A Trust Blue action-rest rounded square (8–12px radius, 36px) with a white glyph, repeated at smaller size (32px) in the mobile bar. Until a custom logo is uploaded, the brand endpoints serve the fallback SVG — keep the mark's geometry when a real logo lands.

## Do's and Don'ts

### Do:
- **Do** keep every interactive target ≥44×44px — bump icon actions to `size-11` hit areas even when the glyph is smaller.
- **Do** rest surfaces on a hairline border + seat shadow, and reserve bigger shadows for hover and overlays only.
- **Do** use sentence case in all UI copy; let the blue do the emphasis work instead of caps.
- **Do** commit each screen to exactly one solid Trust Blue primary action; everything else steps down to secondary/ghost.
- **Do** render anything customer- or HMRC-facing (PDF, email, print) in the light theme.
- **Do** route money and percent entry through `MoneyInput`/`PercentInput` so display and normalisation stay consistent.
- **Do** respect the safe-area insets in the mobile top bar and bottom tabs, and clear the tab bar with `pb-24` on content.

### Don't:
- **Don't** use Trust Blue decoratively on non-interactive elements — if it's blue, it's live.
- **Don't** stack permanently floating cards, add ambient glows, or nest bordered boxes inside bordered boxes.
- **Don't** set body or input text below 16px, or labels below 12px; don't use a second display typeface.
- **Don't** put HTML tables on page — lists stay flex-based with truncation.
- **Don't** show raw pence or un-normalised numbers to the user; format through the money layer.
- **Don't** write accountant-speak — plain, warm, trades-native language only (binding, from PRODUCT.md).
- **Don't** invent a new structural breakpoint or a second navigation pattern outside the shell flip.
