/**
 * Playing a timeline. Virtual time follows real time, once or sixty times as fast, or jumps. What takes a moment on a
 * real bot (a nod, a smile, a spoken line) takes that long here too, at any speed: it runs on real time. Pure: the
 * caller passes the real time in.
 */
import { DAY_MS, nodDeg, viewAt } from "./engine";
import type { ScreenView, SimEntry, Timeline } from "./types";

/** The longest a simulation runs. */
export const MAX_RUN_MS = 14 * DAY_MS;
export type Speed = 1 | 60;

export type Run = {
  /** Virtual milliseconds from the start of the script. */
  pos: number;
  /** What happened up to here has been handed over. -1 before the first moment, so what happens at 0 is not missed. */
  seen: number;
  playing: boolean;
  speed: Speed;
  /** Real milliseconds, as last passed in. */
  real: number;
  /** When, in real time, the last nod, smile and spoken line began. */
  nodAt: number | null;
  smileAt: number | null;
  said: { text: string; at: number } | null;
};
/** Before anything has happened: the script's first events, at 0, are still to come. */
export const FRESH: Run = { pos: 0, seen: -1, playing: false, speed: 1, real: 0, nodAt: null, smileAt: null, said: null };

const NOD_MS = 1120;
const SMILE_MS = 1400;
const SAID_MS = 8000;

const within = (at: number | null, real: number, ms: number) => at !== null && real - at < ms;
/** Whether something on the stage still moves, so it needs drawing even while paused. */
export const isMoving = (r: Run): boolean => r.playing || within(r.nodAt, r.real, NOD_MS) || within(r.smileAt, r.real, SMILE_MS);

/** Goes to `to`, and gives back what happened on the way there. */
export function moveTo(t: Timeline, run: Run, to: number, real: number): { run: Run; passed: SimEntry[] } {
  const pos = Math.min(MAX_RUN_MS, Math.max(run.pos, to));
  const passed = t.entries.filter((e) => e.ms > run.seen && e.ms <= pos);
  const next: Run = { ...run, pos, seen: Math.max(run.seen, pos), real, playing: run.playing && pos < MAX_RUN_MS };
  for (const e of passed) {
    if (e.fx === "nod") next.nodAt = real;
    if (e.fx === "smile") next.smileAt = real;
    if (e.speech) next.said = { text: e.speech, at: real };
  }
  return { run: next, passed };
}

/** The real time is now `real`. */
export function tick(t: Timeline, run: Run, real: number): { run: Run; passed: SimEntry[] } {
  return moveTo(t, run, run.playing ? run.pos + Math.max(0, real - run.real) * run.speed : run.pos, real);
}

/** The moment of the next thing that happens, or null. */
export const nextAt = (t: Timeline, pos: number): number | null => t.entries.find((e) => e.ms > pos)?.ms ?? null;
export const visibleEntries = (t: Timeline, pos: number): SimEntry[] => t.entries.filter((e) => e.ms <= pos);

/** How far the head is turned, in degrees. */
export const headAt = (t: Timeline, r: Run): number => (t.kit.nod && within(r.nodAt, r.real, NOD_MS) ? nodDeg(t.kit.nod, r.real - r.nodAt!) : 0);

export function screenAt(t: Timeline, r: Run): ScreenView {
  const view = viewAt(t, r.pos);
  const smiling = within(r.smileAt, r.real, SMILE_MS);
  if (view.kind === "home") return !smiling ? (view.happy ? { ...view, happy: false } : view) : view.face ? { ...view, happy: true } : { kind: "smile" };
  // A smile that virtual time still shows, but that has had its moment.
  return view.kind === "smile" && !smiling ? viewAt(t, r.pos + SMILE_MS) : view;
}

/** What the bot would be saying, for the caption. */
export const sayingAt = (r: Run): string | null => (r.said && r.real - r.said.at < SAID_MS ? r.said.text : null);
