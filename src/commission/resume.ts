/** Where the guide picks up, and what to say when the design changed since the builder left. Pure. */
import type { ProjectDoc } from "@/model/project";
import { buildRevisionOf } from "@/model/v1/revision";
import { buildGuide, type GuideStep } from "@/guide/steps";
import { shownDone, staleSteps } from "@/guide/progress";
import { checksFor, stateOf } from "./checks";

type Patch = Partial<Pick<ProjectDoc, "guide" | "commission">>;
export type ChangedStep = { id: string; title: string; reason: "new" | "changed" | "recheck" };

const clamp = (i: number, n: number) => Math.max(0, Math.min(n - 1, i));

/**
 * The step to show. By id once the design has changed since the position was saved: a step added or removed before it
 * moves every number. On an unchanged design the number is right, and wins (an older copy of the app moves only that).
 */
export function resumeIndex(doc: ProjectDoc, steps: GuideStep[] = buildGuide(doc)): number {
  const { currentId, revision, steps: before = [] } = doc.commission ?? {};
  const byNumber = clamp(doc.guide.current, steps.length);
  if (!currentId || !revision || revision === buildRevisionOf(doc)) return byNumber;
  // The step itself may be gone: then the next one after it that is still there.
  for (const id of [currentId, ...before.slice(before.indexOf(currentId) + 1)]) {
    const at = steps.findIndex((s) => s.id === id);
    if (at >= 0) return at;
  }
  return byNumber;
}

/** What the design's change means for the guide: null when nothing changed since the builder left. */
export function revisionNote(doc: ProjectDoc, steps: GuideStep[] = buildGuide(doc)): { steps: ChangedStep[] } | null {
  const c = doc.commission;
  if (!c?.revision || c.revision === buildRevisionOf(doc)) return null;
  const done = shownDone(doc, steps);
  const stale = staleSteps(doc, steps);
  const recheck = checksFor(doc, steps).some((x) => stateOf(doc, x).state === "recheck");
  const reason = (s: GuideStep): ChangedStep["reason"] | null =>
    done.has(s.id) ? null : s.action === "test" && recheck ? "recheck" : c.steps && !c.steps.includes(s.id) ? "new" : stale.has(s.id) ? "changed" : null;
  return { steps: steps.flatMap((s) => (reason(s) ? [{ id: s.id, title: s.title, reason: reason(s)! }] : [])) };
}

const seenNow = (doc: ProjectDoc, steps: GuideStep[]) => ({ revision: buildRevisionOf(doc), steps: steps.map((s) => s.id) });

/** Moves to a step (and an operation in it). The old revision is kept while its note still has steps to show. */
export function savePosition(doc: ProjectDoc, index: number, op = 0, steps: GuideStep[] = buildGuide(doc)): Required<Patch> {
  const current = clamp(index, steps.length);
  const pending = !!revisionNote(doc, steps)?.steps.length;
  return {
    guide: { ...doc.guide, current },
    commission: { ...doc.commission, currentId: steps[current].id, op, ...(pending ? {} : seenNow(doc, steps)) },
  };
}

/** The builder has read the note. The position stays, by number and by id, where it is shown now. */
export function acceptRevision(doc: ProjectDoc, steps: GuideStep[] = buildGuide(doc)): Required<Patch> {
  const saved = savePosition(doc, resumeIndex(doc, steps), doc.commission?.op ?? 0, steps);
  return { ...saved, commission: { ...saved.commission, ...seenNow(doc, steps) } };
}

/**
 * Records the position of a guide that is under way but has none on record yet, or whose number was moved without it.
 * Empty for a guide nobody has started: opening one to look changes nothing.
 */
export function settlePosition(doc: ProjectDoc, steps: GuideStep[] = buildGuide(doc)): Patch {
  const c = doc.commission;
  if (!c?.revision && !doc.guide.completed.length && !doc.guide.current) return {};
  if (c?.revision && c.revision !== buildRevisionOf(doc)) return {};
  const at = clamp(doc.guide.current, steps.length);
  if (c?.revision && c.currentId === steps[at].id) return {};
  return { commission: savePosition(doc, at, 0, steps).commission };
}
