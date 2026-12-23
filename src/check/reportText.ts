/** The feasibility report's groups, counts and plain-text form (FEASIBILITY.txt). Pure: the Check tab uses the same ones. */
import type { Check, CheckGroup, CheckStatus } from "@/feasibility/types";
import type { ProjectDoc } from "@/model/project";
import type { Origin } from "@/model/v1/brief";
import { isLeftOut, STATE_WORD, statusOf, statusText } from "./status";

/** In the order they are shown. */
export const GROUP_TITLE: Record<CheckGroup, string> = {
  requirements: "What you asked for",
  power: "Power",
  wiring: "Wiring and pins",
  fit: "Fit",
  motion: "Movement",
  printer: "Printer",
  budget: "Budget",
  parts: "Parts",
  purchases: "Purchases",
  soldering: "Soldering",
  online: "Wi-Fi and online services",
  behavior: "Behavior",
  measurements: "Measure before you print",
};
const ORDER = Object.keys(GROUP_TITLE) as CheckGroup[];

export const STATUS_WORD: Record<CheckStatus, string> = { pass: "Pass", fail: "Fail", unknown: "Unknown" };

/** The word on a check's row. */
export const wordOf = (c: Check): string => (isLeftOut(c) ? STATE_WORD["left-out"] : STATUS_WORD[c.status]);

export const STATUS_TITLE = "Where this design stands";

export type CheckSection = { group: CheckGroup; title: string; checks: Check[] };

/** The groups that have a check, in the fixed order; a group this build does not know comes last, under its own name. */
export function groupChecks(checks: Check[]): CheckSection[] {
  const groups = [...new Set([...ORDER, ...checks.map((c) => c.group)])];
  return groups.map((group) => ({ group, title: GROUP_TITLE[group] ?? group, checks: checks.filter((c) => c.group === group) })).filter((g) => g.checks.length > 0);
}

export const countOf = (checks: Check[], status: CheckStatus) => checks.filter((c) => c.status === status).length;

/** "1 fail, 1 left out, 3 unknown". */
export function countText(checks: Check[]): string {
  const out = checks.filter(isLeftOut).length;
  const counts: [number, string][] = [[countOf(checks, "fail") - out, "fail"], [out, "left out"], [countOf(checks, "unknown"), "unknown"]];
  const parts = counts.flatMap(([n, word]) => (n ? [`${n} ${word}`] : []));
  return parts.join(", ") || "Nothing failed, nothing unknown";
}

/** Fit and pin failures stop an export already, without `blocks` (they would be listed twice). They don't stop an install. */
const CORE_BLOCKERS = ["f.fit", "f.pin-assignment"];
/** What this row stops, or null. A `blocks` failure stops both (seam 5); the install step's gate is stream I's. */
export function stopsText(c: Check): string | null {
  if (c.status !== "fail") return null;
  if (c.blocks) return "Stops export and install";
  return CORE_BLOCKERS.includes(c.id) ? "Stops export" : null;
}

const FROM: Record<Origin, string> = { described: "From your description", chat: "From the chat", settings: "Set by you in the app" };
/** "From the chat: “no buzzer”", or null for a row nobody asked for in words. */
export function askedText({ asked }: Check): string | null {
  if (!asked) return null;
  const said = asked.said?.replace(/\s+/g, " ").trim();
  return said ? `${FROM[asked.origin]}: “${said}”` : `${FROM[asked.origin]}.`;
}

/** `doc`: the design the checks are of. With it the report starts with where the design stands. */
export function reportText({ designName, createdAt, checks, doc }: { designName: string; createdAt: string; checks: Check[]; doc?: ProjectDoc }): string {
  const title = `Feasibility report: ${designName}`;
  const lines = [title, "=".repeat(title.length), "", `Made ${createdAt.slice(0, 10)}. ${countText(checks)}, ${countOf(checks, "pass")} pass.`, "", "These results come from catalogue and datasheet figures and your own answers, not from a finished build.", "Unknown means Poiara can't tell: check it yourself before you buy or print."];
  if (doc) lines.push("", STATUS_TITLE, "-".repeat(STATUS_TITLE.length), ...statusText(statusOf(checks, doc)));
  for (const g of groupChecks(checks)) {
    lines.push("", g.title, "-".repeat(g.title.length));
    for (const c of g.checks) lines.push(`[${wordOf(c).toUpperCase()}] ${[`${c.label}: ${c.detail}`, askedText(c)].filter(Boolean).join(" ")}`);
  }
  return `${lines.join("\n")}\n`;
}
