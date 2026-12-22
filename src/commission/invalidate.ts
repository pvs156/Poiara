/**
 * What must be done and checked again after parts were swapped or replaced, or the bot was installed again. Pure.
 * The guide's own rule (a step whose text changed is not done) covers the rest.
 */
import type { PartId } from "@/model/ids";
import type { ProjectDoc } from "@/model/project";
import type { CommissionCheck } from "@/model/v1/commission";
import { buildGuide, type GuideStep } from "@/guide/steps";
import { checksFor, stateOf } from "./checks";
import { clearTicks } from "./ticks";

type Patch = Partial<Pick<ProjectDoc, "guide" | "commission">>;
const BOARD: PartId = "esp32s3-devkitc1";

/** Whether a wire of this step starts or ends on the part. Every wire that is not on the hub ends on the board. */
const wires = (step: GuideStep, partId: PartId): boolean =>
  (step.scene.highlightPins ?? []).some((pin) => pin.partId === partId || (pin.boardPin.startsWith("HUB-") ? partId === "power-hub" : partId === BOARD));

/** Marks as "recheck" every result that came from the bot, and every other one that depends on these parts. */
function recheck(doc: ProjectDoc, partIds: PartId[]): Patch {
  const entries = doc.commission?.checks ?? {};
  const more: Record<string, CommissionCheck> = {};
  // The bot's own results, also of a check the design no longer has.
  for (const [id, e] of Object.entries(entries)) if (e?.source === "device" && e.status !== "recheck") more[id] = { ...e, status: "recheck", was: e.status };
  for (const c of checksFor(doc)) {
    if (c.source === "device" || !c.parts.some((id) => partIds.includes(id))) continue;
    const now = stateOf(doc, c);
    if (now.state === "unchecked" || entries[c.id]?.status === "recheck") continue;
    more[c.id] = { status: "recheck", source: "person", fp: c.fp, at: now.at ?? "", ...(now.state === "recheck" ? { was: now.was } : { was: now.state }) };
  }
  return Object.keys(more).length ? { commission: { ...doc.commission, checks: { ...entries, ...more } } } : {};
}

/**
 * The patch after these parts were swapped or replaced: their wire steps and the Test step are unticked, their checks
 * and every result from the bot need a recheck. A new board also needs its software and Wi-Fi again.
 * Every other tick and answer stays. Pass both parts of a substitution, before or after the swap.
 */
export function invalidateFor(doc: ProjectDoc, partIds: PartId[]): Patch {
  if (!partIds.length) return {};
  const steps = buildGuide(doc).filter((s) => partIds.some((id) => wires(s, id)));
  const ids = ["test", ...steps.map((s) => s.id), ...partIds.map((id) => `wire-${id}`), ...(partIds.includes(BOARD) ? ["flash", "wifi"] : [])];
  return { ...clearTicks(doc, ids), ...recheck(doc, partIds) };
}

/** The patch after an install: every result from the bot, and the Test step, are from before it. */
export function invalidateAfterInstall(doc: ProjectDoc): Patch {
  return { ...clearTicks(doc, ["test"]), ...recheck(doc, []) };
}
