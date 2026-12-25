/**
 * Building the real robot from the chat, one thing at a time. The steps and the record of them are the build guide's
 * own, so the two can be swapped at any moment. The functions that move write the open design.
 */
import { checksFor, guideTicks, stateOf, testPassed } from "@/commission/checks";
import { operationsFor, type Operation } from "@/commission/operations";
import { resumeIndex, savePosition } from "@/commission/resume";
import { tick } from "@/guide/progress";
import { buildGuide, sceneWires, type GuideStep } from "@/guide/steps";
import { isHinge, isPrint } from "@/ui/guide/look";
import type { PartId } from "@/model/ids";
import type { ProjectDoc } from "@/model/project";
import { useProject } from "@/model/store";

export type BuildAt = { steps: GuideStep[]; index: number; step: GuideStep; operations: Operation[]; /** Which of a wiring step's lines is next. */ op: number; /** Its lines are done one by one. */ wired: boolean };

export function buildAt(doc: ProjectDoc): BuildAt {
  const steps = buildGuide(doc);
  const index = resumeIndex(doc, steps);
  const step = steps[index];
  const operations = operationsFor(step);
  const wired = operations.some((o) => o.wire !== undefined);
  return { steps, index, step, operations, wired, op: wired ? Math.min(doc.commission?.op ?? 0, operations.length - 1) : 0 };
}

/** Everything a person can see, hear or feel right now has been checked and works. */
export const works = (doc: ProjectDoc): boolean => testPassed(doc);
/** Built and installed, and what was checked works. The last step was closed on that: a question that is new since doesn't open it again. */
export function isAlive(doc: ProjectDoc): boolean {
  if (!doc.parts.length || !guideTicks(doc).has("test")) return false;
  const states = checksFor(doc).map((c) => ({ mine: c.source === "person", state: stateOf(doc, c).state }));
  return states.some((s) => s.mine && s.state === "pass") && states.every((s) => s.state === "pass" || s.state === "unchecked");
}

/** The thing in hand is done. `all`: and so is the rest of this step. */
export function advance(all = false): void {
  const { project, set } = useProject.getState();
  const { steps, index, step, operations, op, wired } = buildAt(project);
  if (wired && !all && op < operations.length - 1) return set(savePosition(project, index, op + 1, steps));
  if (step.action === "test" && !works(project)) return;
  const ticked = tick(project, step, true);
  set({ ...ticked, ...savePosition({ ...project, ...ticked }, index + 1, 0, steps) });
}

export function goBack(): void {
  const { project, set } = useProject.getState();
  const { steps, index, op } = buildAt(project);
  if (op > 0) return set(savePosition(project, index, op - 1, steps));
  if (!index) return;
  const before = operationsFor(steps[index - 1]);
  set(savePosition(project, index - 1, before.some((o) => o.wire !== undefined) ? before.length - 1 : 0, steps));
}

/** What the robot on the page shows for the step in hand. */
export type Scene = { inside: boolean; printing: boolean; about: PartId | null; /** The wires that are in, `part-pin`; null for all. */ strands: string[] | null; /** Close by, with the hinge's pin going in. */ hinge?: boolean };

export function sceneOf(doc: ProjectDoc): Scene {
  const { steps, index, step, operations, op, wired } = buildAt(doc);
  const flash = steps.findIndex((s) => s.action === "flash");
  if (step.id === "kit") return { inside: true, printing: false, about: null, strands: [] };
  if (isPrint(step) || step.id === "prep") return { inside: false, printing: isPrint(step) || !steps.some(isPrint), about: null, strands: null };
  if (isHinge(step)) return { inside: true, printing: false, about: null, strands: [], hinge: true };
  // Once it is wired and switched on it is one closed robot, whatever is still to be fitted. Older parts: from the software on.
  const on = steps.findIndex((s) => s.id === "power-check");
  if (index >= (on > flash ? on : flash)) return { inside: false, printing: false, about: null, strands: null };
  const key = (w: { partId: PartId; partPin: string }) => `${w.partId}-${w.partPin}`;
  const pins = sceneWires(step);
  const now = wired ? operations.slice(0, op + 1).flatMap((o) => (o.wire === undefined ? [] : [key(pins[o.wire])])) : [];
  return { inside: true, printing: false, about: wired ? (pins[0]?.partId ?? null) : (step.scene.highlight?.[0] ?? null), strands: [...steps.slice(0, index).flatMap((s) => sceneWires(s).map(key)), ...now] };
}

const YES = /^(yes|yep|yeah|done|ok(ay)?|next|ready|it.?s (in|on|printed|installed|connected|plugged in|done)|i have (it|them|the parts|everything)|printed|connected|installed|all (of these )?(are )?in)[.!]*$/i;
/** "It's in", "done", "next": the person is through with the step in hand. */
export const isYes = (text: string): boolean => YES.test(text.trim());
