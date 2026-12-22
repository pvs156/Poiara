/**
 * The message being handled, and how far it is. Each step is read from what has really happened, never from a timer:
 * a step is not shown before its work has begun, and nothing is called finished before the design has changed.
 */
import { create } from "zustand";
import { useProject } from "@/model/store";
import type { ProjectDoc } from "@/model/project";
import { modelIsCurrent, modelKey, type useModel } from "../state";

export type Work = { designId: string; /** "asking": no answer yet. "model": answered, and the body has to be built again. */ phase: "asking" | "model"; since: number; /** The design had parts when the message was sent. */ hadParts: boolean; /** The design's rev at that moment. */ rev: number };
export const useWork = create<{ work: Work | null }>()(() => ({ work: null }));

export type WorkStep = "reading" | "choosing" | "building";
export const STEP_TEXT: Record<WorkStep, string> = { reading: "Reading your request", choosing: "Choosing parts", building: "Building the model" };
/** After this long an answer is slow, and the page says so. */
export const SLOW_MS = 4000;

/** Runs `handle`, with the page showing that a message is being handled. */
export async function trackWork(handle: () => Promise<void>): Promise<void> {
  const { openId, rev, project } = useProject.getState();
  const work: Work = { designId: openId, phase: "asking", since: Date.now(), hadParts: project.parts.length > 0, rev };
  useWork.setState({ work });
  try {
    await handle();
  } finally {
    const now = useProject.getState();
    const rebuilds = now.openId === openId && now.project.parts.length > 0 && modelKey(now.project) !== modelKey(project);
    useWork.setState({ work: rebuilds ? { ...work, phase: "model" } : null });
  }
}

/** Where the open design's message is, or null when nothing is being done for it. `issues`: fit issues stop the model. */
export function workStep(work: Work | null, now: { openId: string; rev: number; project: ProjectDoc }, model: Pick<ReturnType<typeof useModel.getState>, "status" | "pieces" | "builtKey">, issues: number): WorkStep | null {
  if (!work || work.designId !== now.openId) return null;
  // A first description is written into the design once it has been read: from then on its parts are being chosen.
  if (work.phase === "asking") return work.hadParts || now.rev === work.rev ? "reading" : "choosing";
  return !now.project.parts.length || issues > 0 || model.status === "error" || modelIsCurrent(model, modelKey(now.project), issues) ? null : "building";
}
