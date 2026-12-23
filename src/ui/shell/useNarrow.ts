"use client";
import { useSyncExternalStore } from "react";

/** Below this the robot is above the chat, and a panel covers both. make.css has the same number. */
export const NARROW = "(max-width: 820px)";
const watch = (on: () => void) => {
  const q = window.matchMedia(NARROW);
  q.addEventListener("change", on);
  return () => q.removeEventListener("change", on);
};

export const useNarrow = (): boolean => useSyncExternalStore(watch, () => window.matchMedia(NARROW).matches, () => false);
