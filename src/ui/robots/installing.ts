"use client";
/**
 * The one install that can run on this page, and how it went. It lives here and not in the panel that started it, so
 * closing Devices or leaving the guide's step loses neither the progress nor the result.
 */
import { useEffect } from "react";
import { create } from "zustand";
import type { PendingInstall } from "@/devices/types";
import type { VersionReport } from "@/devices/usb";
import type { Board, InstallResult } from "@/firmware/install";
import type { FlashError } from "@/flash/flasher";
import { useDevices } from "@/stores/devices";

/** Where an install was started: a design's guide, a robot's card, or the retry in Devices. */
export type RunKey = `guide:${string}` | `card:${string}` | "retry";
export type InstallState = {
  phase: "idle" | "running" | "done" | "error";
  board: Board | null;
  result: InstallResult | null;
  error: FlashError | null;
  /** What the bot said after its restart. "waiting" while it is being asked. */
  report: VersionReport | "waiting" | null;
  /** The design wants voice or speech, and the bot has no key for the site. */
  needsKey: boolean;
  /** Nothing was written, because the robot plugged in has another design: its MAC. Installing on it needs a yes. */
  otherMac: string | null;
  /** Nothing was written, because the settings on the robot couldn't be read: its MAC, or "" when that is unknown too. The next try goes on without them. */
  unread: string | null;
};
export const START: InstallState = { phase: "idle", board: null, result: null, error: null, report: null, needsKey: false, otherMac: null, unread: null };
export type Run = InstallState & {
  key: RunKey;
  /** The design's name. */
  name: string;
  /** Its result was on screen. */
  seen: boolean;
};

export type Installing = {
  on: boolean;
  /** From the first write to the end: the bot is left half-written if it stops now. */
  writing: boolean;
  pct: number;
  /** The install that runs, or the last one until it is put away. */
  run: Run | null;
  /** The guide's install step that is on screen now: it shows its own run. */
  watched: RunKey | null;
  /** Devices is open. */
  dialog: boolean;
};
export const IDLE = { on: false, writing: false, pct: 0 };
export const useInstalling = create<Installing>()(() => ({ ...IDLE, run: null, watched: null, dialog: false }));

export const patchRun = (p: Partial<Run>) => useInstalling.setState((s) => (s.run ? { run: { ...s.run, ...p } } : s));
const ended = (r: Run | null): r is Run => !!r && r.phase !== "running";
/** The result was on screen: no other screen has to bring it up again. */
export const markSeen = () => useInstalling.setState((s) => (ended(s.run) && !s.run.seen ? { run: { ...s.run, seen: true } } : s));
/** Puts a finished run away. */
export const clearRun = (key: RunKey) => useInstalling.setState((s) => (ended(s.run) && s.run.key === key ? { run: null } : s));
/** Something to show: it runs, or it ended and nobody saw how. */
export const isNews = (r: Run | null): r is Run => !!r && (r.phase === "running" || !r.seen);

/** Opens Devices, or closes it. What it showed has been seen then. */
export function setRobotsOpen(open: boolean) {
  useInstalling.setState({ dialog: open });
  if (!open) markSeen();
}

/** For a screen that shows the run of `key` for as long as it is mounted. */
export function useWatches(key: RunKey) {
  const news = useInstalling((s) => ended(s.run) && s.run.key === key && !s.run.seen);
  useEffect(() => {
    useInstalling.setState({ watched: key });
    return () => useInstalling.setState((s) => (s.watched === key ? { watched: null } : s));
  }, [key]);
  useEffect(() => {
    if (news) markSeen();
  }, [news]);
}

/** The install that did not finish, or null. One that is still running has not failed to finish. */
export function useUnfinished(): PendingInstall | null {
  const pending = useDevices((s) => s.data.pending);
  const busy = useInstalling((s) => s.on);
  return busy ? null : pending;
}
