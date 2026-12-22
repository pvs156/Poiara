/** What a design has recorded beside the design itself. Undo and History hold only the design, so these don't come back. Pure. */
import type { ProjectDoc } from "@/model/project";

export const TICKED_STEPS = "the ticked guide steps";
export const INSTALL_DATE = "the install date";

/** Each thing the person (or an install) recorded with this design, in words for a question. Empty when there is nothing. */
export function recordedWith({ guide, installedAt, sourcing, costs, measured, commission, intake, sim }: ProjectDoc): string[] {
  const any = (...records: (object | undefined)[]) => records.some((r) => r && Object.keys(r).length > 0);
  const { budgetUsd, skill, tools, ownsParts, printerAccess, wifi, canSolder } = intake ?? {}; // the rest come with the design's features
  const answers = [budgetUsd, skill, tools, ownsParts, printerAccess, wifi, canSolder];
  return [
    guide.completed.length > 0 && TICKED_STEPS,
    installedAt && INSTALL_DATE,
    any(commission?.checks, guide.tests) && "the results of the bot's checks",
    any(commission?.replaced) && "the parts you marked as replaced",
    any(sourcing?.lines, sourcing?.answers, sourcing?.replacing) && "what you marked as ordered, received or checked",
    any(costs) && "your prices and cost choices",
    any(measured) && "the parts you measured",
    answers.some((a) => a !== undefined && a !== "unknown") && "your answers about budget, tools and Wi-Fi",
    any(sim?.script) && "your simulation",
  ].filter((x) => typeof x === "string");
}
