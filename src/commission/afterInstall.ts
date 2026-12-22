/** Which results need a recheck, and the patch after the bot was installed again. Pure. */
import type { PartId } from "@/model/ids";
import type { ProjectDoc } from "@/model/project";
import type { CommissionCheck } from "@/model/v1/commission";
import { revisionOf } from "@/model/v1/revision";
import { buildGuide } from "@/guide/steps";
import { staleSteps, tick } from "@/guide/progress";
import { checksFor, stateOf } from "./checks";
import { clearTicks } from "./ticks";

type Patch = Partial<Pick<ProjectDoc, "guide" | "commission">>;

/** Marks as "recheck" every result that came from the bot, and every other one that depends on these parts. */
export function recheck(doc: ProjectDoc, partIds: PartId[]): Patch {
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
 * The patch after an install: every result from the bot, and the Test step, are from before it. An install step that
 * a change of the design had undone is done again when this install put the design on the bot as it is now. `revision`
 * is what was installed: a reinstall or a retry from My robots can put an older one on it.
 */
export function invalidateAfterInstall(doc: ProjectDoc, revision = revisionOf(doc)): Patch {
  const steps = buildGuide(doc);
  const flash = revision === revisionOf(doc) && steps.find((s) => s.action === "flash" && staleSteps(doc, steps).has(s.id));
  const again = flash ? tick(doc, flash, true) : {};
  return { ...again, ...clearTicks({ ...doc, ...again }, ["test"]), ...recheck(doc, []) };
}
