"use client";
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";

const ITEMS = 'button:not(:disabled), a[href], [role="tab"]';
const STEP: Record<string, number> = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 };

/**
 * A button that opens a list of ordinary buttons. Opening moves the focus into the list (to the selected item, or the
 * first), the arrow keys, Home and End move inside it, Escape closes it and gives the focus back, and a press or Tab
 * outside closes it.
 */
export function useMenu() {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  /** `focus`: back to the button. Also before a dialog opens, so that the dialog gives the focus back to it. */
  const close = useCallback((focus = true) => {
    setOpen(false);
    if (focus) button.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    const items = list.current;
    (items?.querySelector<HTMLElement>('[aria-selected="true"]') ?? items?.querySelector<HTMLElement>(ITEMS))?.focus();
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    const outside = (e: Event) => {
      if (!box.current?.contains(e.target as Node)) close(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
    };
  }, [open, close]);

  const onKeyDown = (e: KeyboardEvent) => {
    // A dialog opened from an item is a React child of the list, but not inside it: its keys are its own.
    if (!open || !list.current?.contains(e.target as Node)) return;
    const items = [...list.current.querySelectorAll<HTMLElement>(ITEMS)];
    const at = items.indexOf(document.activeElement as HTMLElement);
    const to = e.key === "Home" ? 0 : e.key === "End" ? items.length - 1 : e.key in STEP ? (at + STEP[e.key] + items.length) % items.length : -1;
    if (to < 0 || !items[to]) return;
    e.preventDefault();
    items[to].focus();
  };
  return { open, setOpen, close, box, button, list, onKeyDown };
}
