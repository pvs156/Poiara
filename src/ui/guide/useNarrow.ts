"use client";
import { useSyncExternalStore } from "react";

const QUERY = "(max-width: 639px)";
const query = () => (typeof window !== "undefined" && typeof window.matchMedia === "function" ? window.matchMedia(QUERY) : null);
const subscribe = (fn: () => void) => {
  const q = query();
  q?.addEventListener("change", fn);
  return () => q?.removeEventListener("change", fn);
};

/** Below 640 px (phones) the guide is one column and shows one thing to do at a time. */
export function useNarrow(): boolean {
  return useSyncExternalStore(subscribe, () => query()?.matches ?? false, () => false);
}
