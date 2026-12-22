"use client";
/** The one install that can run on this page. Every panel that installs shows it, and leaving the page asks first. */
import { useEffect } from "react";
import { create } from "zustand";

export type Installing = {
  on: boolean;
  /** From the first write to the end: the bot is left half-written if it stops now. */
  writing: boolean;
  pct: number;
};
export const IDLE: Installing = { on: false, writing: false, pct: 0 };
export const useInstalling = create<Installing>()(() => IDLE);

/** Mounted once in Studio: the browser asks before the page is left while the bot is being written. */
export function InstallGuard() {
  const writing = useInstalling((s) => s.writing);
  useEffect(() => {
    if (!writing) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [writing]);
  return null;
}
