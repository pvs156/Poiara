/**
 * The message being handled, and how far it is. Each step is read from what has really happened, never from a timer:
 * a step is not shown before its work has begun, and nothing is called finished before the design has changed.
 */
import { create } from "zustand";
import { useProject } from "@/model/store";
import type { ProjectDoc } from "@/model/project";
import { modelIsCurrent, modelKey, wiredKey, type useModel } from "../state";

export type Work = { designId: string; /** "asking": no answer yet. "model": answered, and the body has to be built again. */ phase: "asking" | "model"; since: number; /** The design had parts when the message was sent. */ hadParts: boolean; /** The design's rev at that moment. */ rev: number };
/** `work`: the message sent last. `earlier`: by design, the ones sent before it in other designs. */
type Works = { work: Work | null; earlier: Record<string, Work> };
export const useWork = create<Works>()(() => ({ work: null, earlier: {} }));
/** This design's message, or null: each design has its own, so one that waits doesn't hold up another. */
export const workOf = (s: Works, designId: string): Work | null => (s.work?.designId === designId ? s.work : (s.earlier[designId] ?? null));

const without = (all: Record<string, Work>, designId: string): Record<string, Work> => Object.fromEntries(Object.entries(all).filter(([id]) => id !== designId));
const begin = (work: Work) => useWork.setState((s) => ({ work, earlier: without(s.work ? { ...s.earlier, [s.work.designId]: s.work } : s.earlier, work.designId) }));
/** Puts `next` in the place of `work`, unless a later message has taken it. */
const move = (work: Work, next: Work | null) =>
  useWork.setState((s) => (s.work === work ? { work: next } : s.earlier[work.designId] !== work ? s : { earlier: next ? { ...s.earlier, [work.designId]: next } : without(s.earlier, work.designId) }));

export type WorkStep = "reading" | "choosing" | "building" | "wiring";
export const STEP_TEXT: Record<WorkStep, string> = { reading: "Reading your request", choosing: "Choosing the parts", building: "Drawing the body", wiring: "Planning the wires" };
/** After this long an answer is slow, and the page says so. */
export const SLOW_MS = 4000;

/** Runs `handle`, with the page showing that a message is being handled. */
export async function trackWork(handle: () => Promise<void>): Promise<void> {
  const { openId, rev, project } = useProject.getState();
  const work: Work = { designId: openId, phase: "asking", since: Date.now(), hadParts: project.parts.length > 0, rev };
  begin(work);
  try {
    await handle();
  } finally {
    const now = useProject.getState();
    const rebuilds = now.openId === openId && now.project.parts.length > 0 && modelKey(now.project) !== modelKey(project);
    move(work, rebuilds ? { ...work, phase: "model" } : null);
  }
}

/** The body and wires of this design's message are done: a later change by hand is not its work. */
export function finishWork(designId: string): void {
  const work = workOf(useWork.getState(), designId);
  if (work?.phase === "model") move(work, null);
}

/** Where the open design's message is, or null when nothing is being done for it. `issues`: fit issues stop the model. */
export function workStep(work: Work | null, now: { openId: string; rev: number; project: ProjectDoc }, model: Pick<ReturnType<typeof useModel.getState>, "status" | "pieces" | "builtKey" | "openedKey">, issues: number): WorkStep | null {
  if (!work || work.designId !== now.openId) return null;
  // A first description is written into the design once it has been read: from then on its parts are being chosen.
  if (work.phase === "asking") return work.hadParts || now.rev === work.rev ? "reading" : "choosing";
  if (!now.project.parts.length || issues > 0 || model.status === "error") return null;
  if (!modelIsCurrent(model, modelKey(now.project), issues)) return "building";
  return model.openedKey === wiredKey(now.project) ? null : "wiring";
}
