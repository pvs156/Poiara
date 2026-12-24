"use client";
import { useEffect, useRef } from "react";

/** Gives the focus back to what had it before this opened, once it has closed. Put it before whatever takes the focus. */
export function useOpener(): void {
  const opener = useRef<Element | null>(null);
  useEffect(() => {
    opener.current ??= document.activeElement;
    return () => {
      // What closes is taken out of the page, and then the browser gives the focus to nothing. Somebody who went on meanwhile stays there.
      const at = document.activeElement;
      if (!at || at === document.body || !at.isConnected || at.closest("dialog, .adjust")) (opener.current as HTMLElement | null)?.focus();
    };
  }, []);
}
