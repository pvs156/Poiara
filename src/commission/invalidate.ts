/**
 * What must be done and checked again after parts were swapped or replaced. Pure. (After an install: ./afterInstall.ts.)
 * The guide's own rule (a step whose text changed is not done) covers the rest.
 */
import type { PartId } from "@/model/ids";
import type { ProjectDoc } from "@/model/project";
import { buildGuide, type GuideStep } from "@/guide/steps";
import { recheck } from "./afterInstall";
import { wiredPins } from "./operations";
import { clearTicks } from "./ticks";

type Patch = Partial<Pick<ProjectDoc, "guide" | "commission">>;
const BOARD: PartId = "esp32s3-devkitc1";

/** Whether a wire of this step starts or ends on the part. Every wire that is not on the hub ends on the board. */
const wires = (doc: ProjectDoc, step: GuideStep, partId: PartId): boolean =>
  wiredPins(doc, step).some((pin) => pin.partId === partId || (pin.boardPin.startsWith("HUB-") ? partId === "power-hub" : partId === BOARD));

/**
 * The patch after these parts were swapped or replaced: their wire steps and the Test step are unticked, their checks
 * and every result from the bot need a recheck. A new board also needs its software and Wi-Fi again. A different part
 * (one of the ids is not in the design: a swap) needs the design's new settings, which the install step puts on the bot.
 * Every other tick and answer stays. Pass both parts of a substitution, before or after the swap.
 */
export function invalidateFor(doc: ProjectDoc, partIds: PartId[]): Patch {
  if (!partIds.length) return {};
  const steps = buildGuide(doc).filter((s) => partIds.some((id) => wires(doc, s, id)));
  const swapped = partIds.some((id) => !doc.parts.some((l) => l.partId === id));
  const ids = ["test", ...steps.map((s) => s.id), ...partIds.map((id) => `wire-${id}`), ...(swapped || partIds.includes(BOARD) ? ["flash"] : []), ...(partIds.includes(BOARD) ? ["wifi"] : [])];
  return { ...clearTicks(doc, ids, swapped ? ["flash", "test"] : []), ...recheck(doc, partIds) };
}
