"use client";
import { useSyncExternalStore } from "react";

const QUERY = "(max-width: 639px)";
const watch = (on: () => void) => {
  const q = window.matchMedia(QUERY);
  q.addEventListener("change", on);
  return () => q.removeEventListener("change", on);
};

/** Below 640 px (phones, and a laptop zoomed far in) the workspace shows one side at a time. */
export const useNarrow = (): boolean => useSyncExternalStore(watch, () => window.matchMedia(QUERY).matches, () => false);
