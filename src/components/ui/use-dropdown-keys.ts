"use client";

import { useEffect, useRef, type KeyboardEvent as ReactKeyboardEvent, type RefObject } from "react";

const ITEM_SELECTOR = '[role="menuitem"], [role="option"]';

function menuItems(container: HTMLElement | null): HTMLButtonElement[] {
  if (!container) return [];
  return Array.from(container.querySelectorAll<HTMLButtonElement>(ITEM_SELECTOR)).filter(
    (el) => !el.disabled,
  );
}

/**
 * Keyboard support for button-triggered dropdowns (menu / listbox):
 * ArrowDown/ArrowUp open the dropdown and roving-focus its items (wrapping),
 * Home/End jump to first/last, Escape closes and restores focus to the
 * trigger, Tab closes without trapping. On open, focus lands on the
 * aria-selected item (listbox) or the first item (menu).
 *
 * Attach `onContainerKeyDown` to the wrapper that contains both the trigger
 * and the dropdown, and give the trigger `triggerRef`.
 */
export function useDropdownKeys({
  open,
  setOpen,
  containerRef,
  triggerRef,
}: {
  open: boolean;
  setOpen: (value: boolean) => void;
  containerRef: RefObject<HTMLDivElement | null>;
  triggerRef: RefObject<HTMLButtonElement | null>;
}) {
  const pendingFocus = useRef<"first" | "last" | null>(null);

  useEffect(() => {
    if (!open) return;
    const want = pendingFocus.current;
    pendingFocus.current = null;
    const items = menuItems(containerRef.current);
    if (items.length === 0) return;
    const selected = items.find((el) => el.getAttribute("aria-selected") === "true");
    const target = want === "last" ? items[items.length - 1] : (selected ?? items[0]);
    target.focus();
  }, [open, containerRef]);

  function onContainerKeyDown(e: ReactKeyboardEvent<HTMLDivElement>) {
    if (e.defaultPrevented) return;

    if (e.key === "Escape" && open) {
      e.preventDefault();
      setOpen(false);
      triggerRef.current?.focus();
      return;
    }

    if (e.key === "Tab") {
      if (open) setOpen(false);
      return;
    }

    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) {
        pendingFocus.current = e.key === "ArrowDown" ? "first" : "last";
        setOpen(true);
        return;
      }
      const items = menuItems(containerRef.current);
      if (items.length === 0) return;
      const idx = items.indexOf(document.activeElement as HTMLButtonElement);
      let next: number;
      if (idx === -1) next = e.key === "ArrowDown" ? 0 : items.length - 1;
      else if (e.key === "ArrowDown") next = (idx + 1) % items.length;
      else next = (idx - 1 + items.length) % items.length;
      items[next].focus();
      return;
    }

    if ((e.key === "Home" || e.key === "End") && open) {
      e.preventDefault();
      const items = menuItems(containerRef.current);
      if (items.length === 0) return;
      (e.key === "Home" ? items[0] : items[items.length - 1]).focus();
    }
  }

  return { onContainerKeyDown };
}
