/** Guide progress that follows the design. Pure: no store, UI or zustand imports (the Worker bundles this). */
import type { ProjectDoc } from "@/model/project";
import type { GuideStep } from "./steps";
import type { BotTest } from "./troubleshoot";
import { behaviorSettings, designTimeZone } from "@/behavior/settings";

/** FNV-1a over a string, as 8 hex digits. */
export function hash(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

/** A stable hash of what the step tells the builder: its id, text, warning, needs, highlighted pins, parts and pieces. */
export function stepFingerprint(step: GuideStep): string {
  return hash(
    JSON.stringify([
      step.id,
      step.instructions,
      step.warning ?? null,
      step.needs,
      step.scene.highlightPins ?? [],
      step.scene.highlight ?? [],
      step.scene.parts,
      step.scene.pieces,
    ]),
  );
}

/**
 * What an install takes from the design onto the bot: features, pins, body, behavior and time zone, as 8 hex digits.
 * Sizes, colour and the design's name are left out: changing those asks for no new install.
 */
export function softwareFingerprint(p: Pick<ProjectDoc, "features" | "pins" | "shell" | "parts" | "behavior">): string {
  const doc = p as ProjectDoc;
  const features = doc.features.filter((f) => f.enabled).map((f) => f.id).sort();
  const pins = doc.pins.filter((x) => x.boardPin.startsWith("GPIO")).map((x) => `${x.partId}.${x.partPin}→${x.boardPin}`).sort();
  return hash(JSON.stringify([features, pins, doc.shell.styleId, behaviorSettings(doc).beh ?? null, designTimeZone(doc, "")]));
}

/** Steps that are about the software on the bot. Their text does not name it, so their stamps carry its fingerprint too. */
const aboutSoftware = (step: GuideStep): boolean => step.action === "flash" || step.action === "test";
const stampOf = (p: ProjectDoc, step: GuideStep): string => (aboutSoftware(step) ? `${stepFingerprint(step)}.${softwareFingerprint(p)}` : stepFingerprint(step));

/**
 * Whether a tick's stamp is for this step as it is now, or as it read before a change of wording alone. A stamp
 * without the software's fingerprint is from before it was kept: the text is all it recorded.
 */
function sameStep(p: ProjectDoc, step: GuideStep, stamp: string): boolean {
  const [text, software] = stamp.split(".");
  if (software !== undefined && software !== softwareFingerprint(p)) return false;
  return text === stepFingerprint(step) || [step.was ?? []].flat().some((was) => text === stepFingerprint({ ...step, ...was }));
}

/** Steps ticked on the design as it is now: ticked, and the step is unchanged since (no stamp = a legacy tick, still done). */
export function shownDone(p: ProjectDoc, steps: GuideStep[]): Set<string> {
  const stamps = p.guide.stamps ?? {};
  const completed = new Set(p.guide.completed);
  return new Set(steps.filter((s) => completed.has(s.id) && (stamps[s.id] === undefined || sameStep(p, s, stamps[s.id]))).map((s) => s.id));
}

/** Ticked steps whose text, or the software they are about, has changed since they were ticked. */
export function staleSteps(p: ProjectDoc, steps: GuideStep[]): Set<string> {
  const stamps = p.guide.stamps ?? {};
  const completed = new Set(p.guide.completed);
  return new Set(steps.filter((s) => completed.has(s.id) && stamps[s.id] !== undefined && !sameStep(p, s, stamps[s.id])).map((s) => s.id));
}

/** Tick or untick one step. Never removes any other id from `completed`. */
export function tick(p: ProjectDoc, step: GuideStep, on: boolean): Partial<ProjectDoc> {
  const stamps = { ...(p.guide.stamps ?? {}) };
  if (on) {
    stamps[step.id] = stampOf(p, step);
    return { guide: { ...p.guide, completed: [...new Set([...p.guide.completed, step.id])], stamps } };
  }
  delete stamps[step.id];
  return { guide: { ...p.guide, completed: p.guide.completed.filter((x) => x !== step.id), stamps } };
}

/**
 * Ticks from before the software's fingerprint was kept get it now, so that the next change of the design shows.
 * Empty when there are none.
 */
export function settleStamps(p: ProjectDoc, steps: GuideStep[]): Partial<ProjectDoc> {
  const done = shownDone(p, steps);
  const old = steps.filter((s) => aboutSoftware(s) && done.has(s.id) && !p.guide.stamps?.[s.id]?.includes("."));
  return old.reduce<Partial<ProjectDoc>>((patch, s) => tick({ ...p, ...patch }, s, true), {});
}

const testFp = (t: Pick<BotTest, "id" | "question" | "onNo">) => hash(JSON.stringify([t.id, t.question, t.onNo]));
/** Whether a saved answer is to this question, as it reads now or as it read before a change of wording alone. */
export const sameQuestion = (t: BotTest, fp: string): boolean => fp === testFp(t) || !!t.was?.some((w) => fp === testFp({ id: t.id, ...w }));

/** The saved answers whose test wording (question and fixes) is unchanged. */
export function testAnswers(p: ProjectDoc, tests: BotTest[]): Record<string, "yes" | "no"> {
  const saved = p.guide.tests ?? {};
  const out: Record<string, "yes" | "no"> = {};
  for (const t of tests) if (saved[t.id] && sameQuestion(t, saved[t.id].fp)) out[t.id] = saved[t.id].answer;
  return out;
}

export function setAnswer(p: ProjectDoc, test: BotTest, answer: "yes" | "no"): Partial<ProjectDoc> {
  return { guide: { ...p.guide, tests: { ...(p.guide.tests ?? {}), [test.id]: { answer, fp: testFp(test) } } } };
}

/** The Test step's Done is closed while any shown answer is "no". */
export function doneBlocked(p: ProjectDoc, tests: BotTest[]): boolean {
  return Object.values(testAnswers(p, tests)).includes("no");
}

/** The ticks the guide shows: shownDone, minus the Test step while any shown answer is "no". `completed` is not touched. */
export function shownTicks(p: ProjectDoc, steps: GuideStep[], tests: BotTest[]): Set<string> {
  const done = shownDone(p, steps);
  if (doneBlocked(p, tests)) for (const s of steps) if (s.action === "test") done.delete(s.id);
  return done;
}
