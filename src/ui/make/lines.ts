/** What Poiara is doing for a message, line by line. Pure. Every note is worked out from the design as it is now. */
import { powerBudget } from "@/derive/budgets";
import { STYLES } from "@/geometry/styles";
import type { ProjectDoc } from "@/model/project";
import { STEP_TEXT, type WorkStep } from "../workspace/work";

export type Line = { id: string; text: string; note?: string; now: boolean };

const ORDER: WorkStep[] = ["reading", "choosing", "building", "wiring"];

function noteOf(step: WorkStep, doc: ProjectDoc): string | undefined {
  if (step === "choosing") return `${doc.parts.length} parts`;
  if (step === "building") return STYLES[doc.shell.styleId].name;
  if (step === "wiring") return `${doc.pins.length} wires`;
}

/** `hadParts`: the message is about a robot that was already there, so no parts are chosen from nothing. */
export function linesOf(at: WorkStep | "done", hadParts: boolean, doc: ProjectDoc): Line[] {
  const steps = ORDER.filter((s) => s !== "choosing" || !hadParts);
  const over = at === "done" ? steps : steps.slice(0, steps.indexOf(at));
  const lines: Line[] = over.map((s) => ({ id: s, text: STEP_TEXT[s], note: noteOf(s, doc), now: false }));
  if (at !== "done") return [...lines, { id: at, text: STEP_TEXT[at], now: true }];
  const { ok, peakMa, budgetMa } = powerBudget(doc.parts);
  return [...lines, { id: "power", text: "Checking the power", note: `${ok ? "OK" : "Too much"}, ${Math.round((peakMa / budgetMa) * 100)}% used`, now: false }];
}
