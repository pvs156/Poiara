/**
 * Where a design stands, as five separate answers. The Check report, the Export page, the install panel, the preview
 * and the build pack all read this one function, so they can't disagree. Pure: it reads only the checks and the design.
 * Whether the firmware files can be downloaded this minute is not a fact about the design, so it is not in here.
 */
import type { Check, CheckGroup } from "@/feasibility/types";
import type { ProjectDoc } from "@/model/project";
import { listOf, upper } from "./words";

export type StatusId = "request" | "firmware" | "electrical" | "print" | "build";
/** "unknown" is also the answer when something could not be looked at. */
export type StatusState = "ok" | "problem" | "unknown" | "left-out";
export type StatusLine = { id: StatusId; /** "Power and wiring" */ label: string; state: StatusState; /** One sentence. */ text: string };
export type DesignStatus = { /** Always these five, in this order: request, firmware, electrical, print, build. */ lines: StatusLine[]; /** How many things stop the export: the Export page lists the same ones. */ blockers: number };

export const STATE_WORD: Record<StatusState, string> = { ok: "OK", problem: "Problem", unknown: "Unknown", "left-out": "Left out" };
const LABEL: Record<StatusId, string> = { request: "What you asked for", firmware: "Firmware features", electrical: "Power and wiring", print: "Print fit", build: "Real build" };
const ORDER = Object.keys(LABEL) as StatusId[];

const LINE: Record<CheckGroup, StatusId> = {
  requirements: "request",
  budget: "request",
  behavior: "firmware",
  power: "electrical",
  wiring: "electrical",
  fit: "print",
  motion: "print",
  printer: "print",
  parts: "build",
  purchases: "build",
  soldering: "build",
  online: "build",
  measurements: "build",
};
/** The rows a line can't be right without. One that is missing was not looked at. */
const NEEDS: Partial<Record<StatusId, string[]>> = { electrical: ["f.power", "f.hub", "f.pins", "f.pin-assignment", "f.wiring"], print: ["f.fit", "e.bed"] };

/** The answer this check belongs to, or null: a budget nobody set is no part of the request. */
export function lineOf(c: Check, doc: ProjectDoc): StatusId | null {
  if (c.group === "budget" && typeof doc.intake?.budgetUsd !== "number") return null;
  return LINE[c.group] ?? "build";
}

/** Asked for, and declined when it was asked: the person knows, and nothing is wrong with the design. */
export const isLeftOut = (c: Check): boolean => c.status === "fail" && c.id.startsWith("f.unsupported.");
const failed = (c: Check) => c.status === "fail";
const open = (c: Check) => c.status === "unknown";
const short = (s: string) => (s.length > 60 ? `${s.slice(0, 57).trimEnd()}…` : s);
const names = (cs: Check[]) => listOf(cs.length > 4 ? [...cs.slice(0, 3).map((c) => short(c.label)), `${cs.length - 3} more`] : cs.map((c) => short(c.label)));

function requestText(cs: Check[]): string {
  const of = (start: string, when: (c: Check) => boolean) => cs.filter((c) => c.id.startsWith(start) && when(c));
  const say = (list: Check[], text: (n: string) => string) => (list.length ? [text(names(list))] : []);
  const known = ["f.exclude.", "f.rule.", "f.unsupported.", "f.feature.", "f.budget"];
  const other = cs.filter((c) => c.status !== "pass" && !known.some((k) => c.id.startsWith(k)));
  const parts = [
    ...say(of("f.exclude.", failed), (n) => `this design goes against ${n}`),
    ...say(of("f.rule.", failed), (n) => `${n} can't run`),
    ...say(of("f.unsupported.", failed), (n) => `left out: ${n}`),
    ...say(of("f.budget", failed), () => "the priced parts are over your budget"),
    ...say(of("f.rule.", open), (n) => `still a draft: ${n}`),
    ...say(of("f.feature.", open), (n) => `still to decide: ${n}`),
    ...say(of("f.budget", open), () => "the full cost isn't known yet, so your budget may not cover it"),
    ...say(other, (n) => n),
  ];
  return parts.length ? `${upper(parts.join("; "))}.` : "Everything you asked for is in this design.";
}

/** The first of these rows in its own words, and how many more there are. */
function firstText([first, ...more]: Check[]): string {
  return `${first.label}: ${first.detail.replace(/\.$/, "")}${more.length ? ` (and ${more.length} more)` : ""}.`;
}

const GOOD: Record<"firmware" | "electrical" | "print", string> = {
  firmware: "Poiara's firmware has the code for every feature here, and for every rule that is on.",
  electrical: "Power, pins and wiring work out, from datasheet and catalogue figures.",
  print: "The parts fit the body and every piece fits your printer, from catalogue sizes.",
};

function buildText(cs: Check[]): string {
  const wrong = cs.filter(failed);
  if (wrong.length) return `Sort this out before you build: ${names(wrong)}.`;
  // Not having bought anything yet is nothing to check.
  const yours = cs.filter((c) => open(c) && c.group !== "purchases").length;
  return `No finished build of this design is on record${yours ? `, and ${yours} ${yours === 1 ? "thing is" : "things are"} yours to check first` : ""}.`;
}

function line(id: StatusId, checks: Check[], doc: ProjectDoc): StatusLine {
  const own = checks.filter((c) => lineOf(c, doc) === id);
  const wrong = own.filter(failed);
  const unsure = own.filter(open);
  const is = (state: StatusState, text: string): StatusLine => ({ id, label: LABEL[id], state, text });
  if (!doc.parts.length && !wrong.length && !unsure.length) return is("unknown", "This bot has no parts yet.");
  const state: StatusState = wrong.some((c) => !isLeftOut(c)) ? "problem" : wrong.length && !unsure.length ? "left-out" : unsure.length || id === "build" ? "unknown" : "ok";
  const missing = !checks.length || (NEEDS[id] ?? []).some((x) => !checks.some((c) => c.id === x)) || (id === "firmware" && checks.some((c) => c.id === "g.error"));
  if (state === "ok" && missing) return is("unknown", "Some of this couldn't be checked.");
  if (id === "request") return is(state, requestText(own));
  if (id === "build") return is(state, buildText(own));
  return is(state, state === "ok" ? GOOD[id] : firstText(wrong.length ? wrong : unsure));
}

/** Counted as `exportBlockers` lists them. Too few pins is one problem, which two rows can show. */
function blockersIn(checks: Check[], doc: ProjectDoc): number {
  if (!doc.parts.length || !doc.features.some((f) => f.enabled)) return 1;
  const pins = checks.some((c) => c.id === "f.pins" && failed(c));
  return checks.filter((c) => failed(c) && (c.blocks || c.id === "f.fit" || (c.id === "f.pin-assignment" && !pins))).length;
}

/** `checks`: the feasibility checks of `doc` (useChecks() on screen). */
export function statusOf(checks: Check[], doc: ProjectDoc): DesignStatus {
  return { lines: ORDER.map((id) => line(id, checks, doc)), blockers: blockersIn(checks, doc) };
}

export const blockersText = (n: number): string => (n ? `${n} ${n === 1 ? "thing stops" : "things stop"} the export.` : "Nothing stops the export.");

/** The same five answers as lines of text, for the pack. */
export const statusText = (s: DesignStatus): string[] => [...s.lines.map((l) => `[${STATE_WORD[l.state].toUpperCase()}] ${l.label}: ${l.text}`), blockersText(s.blockers)];
