/**
 * The design's one list of checks: what a person sees, hears and feels, and what the bot itself can answer over USB.
 * Pure. A result is kept with a fingerprint of the check's wording and of the parts and pins it depends on; when that
 * no longer matches, the check needs a recheck. A failed check never turns into "not checked" by itself.
 * Nothing here feeds the design's readiness: a check says how one bot did, not that a design is proven.
 */
import type { PartId } from "@/model/ids";
import type { ProjectDoc } from "@/model/project";
import type { CommissionCheck } from "@/model/v1/commission";
import { buildGuide, type GuideStep } from "@/guide/steps";
import { hash, sameQuestion, setAnswer, shownDone, softwareFingerprint } from "@/guide/progress";
import { testsFor, type BotTest } from "@/guide/troubleshoot";
import { sayRule, sayWhen } from "@/behavior/say";
import { clearTicks } from "./ticks";
import type { DeviceCheckId, Findings } from "./device";

export type CheckState = "pass" | "fail" | "recheck" | "unchecked";
export type BuildCheck = {
  id: string;
  source: "device" | "person";
  /** The question a person answers, or what the bot reports on. */
  label: string;
  /** What to try when it fails. */
  fixes: string[];
  /** The parts it depends on: replacing one of them calls for a recheck. */
  parts: PartId[];
  fp: string;
  /** What `fp` was with an earlier wording of the same question. */
  wasFps: string[];
  test?: BotTest;
};
type Patch = Partial<Pick<ProjectDoc, "guide" | "commission">>;

const SCREENS: PartId[] = ["ips-2.4-ili9341", "ips-2.4-st7789", "ips-1.69-st7789", "oled-1.3-sh1106"];
const SOUND: PartId[] = ["amp-max98357a", "buzzer-ps1240", "buzzer-passive-12mm"];
const BUTTONS: PartId[] = ["button-adafruit-4431", "button-tact-12mm"];
/** Everything runs on the board and its power. */
const BASE: PartId[] = ["esp32s3-waveshare", "charger-usbc-5v", "esp32s3-devkitc1", "power-hub", "usbc-power-in", "adapter-usbc-5v3a"];
const PERSON_PARTS: Record<string, PartId[]> = {
  time: SCREENS,
  face: SCREENS,
  chime: ["amp-max98357a"],
  beep: [...BUTTONS, ...SOUND],
  press: BUTTONS,
  sound: SOUND,
  nod: ["servo-sg90"],
  reminder: [...SCREENS, ...SOUND],
  voice: ["mic-inmp441", ...BUTTONS, "amp-max98357a"],
};
const SHORT: Record<string, string> = {
  "person.time": "The screen shows the right time",
  "person.face": "The screen shows two blinking eyes",
  "person.chime": "The start-up chime plays",
  "person.beep": "The button makes it beep",
  "person.press": "The button makes it smile",
  "person.sound": "The start-up beeps",
  "person.nod": "The head nods",
  "person.reminder": "A reminder fires",
  "person.voice": "It answers a question",
  "device.board": "The board is the one you installed",
  "device.firmware": "The software is this app's version",
  "device.wifi": "Wi-Fi is connected",
  "device.clock": "The clock has set itself",
  "device.button": "The bot feels the button",
};

const personId = (test: BotTest) => `person.${test.id}`;

/** The parts a question is about. */
function partsOf(test: BotTest, nods: boolean): PartId[] {
  if (!test.rule) return [...PERSON_PARTS[test.id], ...(test.id === "reminder" && nods ? (["servo-sg90"] as PartId[]) : [])];
  const by: Record<string, PartId[]> = { message: SCREENS, happy: SCREENS, sound: SOUND, nod: ["servo-sg90"] };
  return [...test.rule.do.flatMap((a) => by[a.kind]), ...(test.rule.when.kind === "button" ? (["button-tact-12mm"] as PartId[]) : [])];
}

/** Every check this design has: the person's questions first, then the bot's own. */
export function checksFor(doc: ProjectDoc, steps: GuideStep[] = buildGuide(doc)): BuildCheck[] {
  const has = (id: PartId) => doc.parts.some((l) => l.partId === id);
  const on = new Set(doc.features.filter((f) => f.enabled).map((f) => f.id));
  // By title: it is easier to find than a number.
  const byTitle = (line: string) => line.replace(/\bstep \d+, ([^.,]+)/g, "“$1”");
  const make = (id: string, source: BuildCheck["source"], label: string, fixes: string[], own: PartId[], test?: BotTest, also: string[] = []): BuildCheck => {
    const parts = [...new Set([...own, ...BASE])].filter(has);
    const lines = doc.parts.filter((l) => parts.includes(l.partId)).map((l) => `${l.partId}×${l.qty}`).sort();
    const pins = doc.pins.filter((x) => parts.includes(x.partId)).map((x) => `${x.partId}.${x.partPin}→${x.boardPin}`).sort();
    const fpOf = (label: string, fixes: string[]) => hash(JSON.stringify([id, label, fixes, lines, pins, ...also]));
    return { id, source, label, fixes, parts, fp: fpOf(label, fixes), wasFps: (test?.was ?? []).map((w) => fpOf(w.question, w.onNo.map(byTitle))), ...(test ? { test } : {}) };
  };
  const title = (id: string) => `“${steps.find((s) => s.id === id)?.title ?? id}”`;
  const device = (id: DeviceCheckId, fixes: string[], own: PartId[] = [], also: string[] = []) => make(id, "device", SHORT[id], fixes, own, undefined, also);
  return [
    ...testsFor(doc, steps).map((t) => make(personId(t), "person", t.question, t.onNo.map(byTitle), partsOf(t, on.has("nod")), t)),
    device("device.board", [`Plug in the bot you installed this design on, or redo ${title("flash")} with this one.`]),
    device("device.firmware", [`Redo ${title("flash")}: it puts this app's software and your design's settings on the bot.`], [], [softwareFingerprint(doc)]),
    device("device.wifi", [`Redo ${title("wifi")}.`, "Move the bot closer to your router. It only joins 2.4 GHz Wi-Fi."]),
    ...(on.has("clock") || on.has("voice") ? [device("device.clock", ["The clock sets itself over the internet: get Wi-Fi working first.", "Then wait a minute and run the checks again."])] : []),
    ...(BUTTONS.some(has) ? [device("device.button", [has("button-tact-12mm") ? "Check the button's two wires, then reseat the button in its hole." : "Check the button's white and black wires, and that its cable is all the way in the button's own socket."], BUTTONS)] : []),
  ];
}

export type CheckResult = { state: CheckState; /** For a recheck: what it was. */ was?: "pass" | "fail"; at?: string; /** For a recheck: why, when no change of the design is the reason. */ detail?: string };

/** How a check stands on the design as it is now. */
export function stateOf(doc: ProjectDoc, check: BuildCheck): CheckResult {
  const entry = doc.commission?.checks?.[check.id];
  if (entry?.status === "recheck") return { state: "recheck", was: entry.was, at: entry.at, ...(entry.detail ? { detail: entry.detail } : {}) };
  if (entry) return entry.fp === check.fp || check.wasFps.includes(entry.fp) ? { state: entry.status, at: entry.at } : { state: "recheck", was: entry.status, at: entry.at };
  // An answer from before this list: the wording is all it recorded.
  const saved = check.test && doc.guide.tests?.[check.test.id];
  if (!check.test || !saved) return { state: "unchecked" };
  const was = saved.answer === "yes" ? "pass" : "fail";
  return sameQuestion(check.test, saved.fp) ? { state: was } : { state: "recheck", was };
}

/** An open "No" or failed check closes the Test step. An unanswered check, or one that needs a recheck, does not. */
export function testBlocked(doc: ProjectDoc, checks: BuildCheck[] = checksFor(doc)): boolean {
  return checks.some((c) => stateOf(doc, c).state === "fail");
}

/** All that can be seen, heard or felt right now works, and nothing failed. What happens at a set time may still be open. */
export function testPassed(doc: ProjectDoc, checks: BuildCheck[] = checksFor(doc)): boolean {
  return checks.every((c) => {
    const { state } = stateOf(doc, c);
    return state === "pass" || (state === "unchecked" && (c.source === "device" || !!c.test?.later));
  });
}

/** What nobody has checked on this bot, in words that follow "Not checked yet:". */
export function notChecked(doc: ProjectDoc, checks: BuildCheck[] = checksFor(doc)): string[] {
  const open = checks.filter((c) => stateOf(doc, c).state !== "pass");
  const word = (c: BuildCheck) => (c.test?.rule ? `${sayRule(c.test.rule)} ${sayWhen(c.test.rule.when)}` : SHORT[c.id][0].toLowerCase() + SHORT[c.id].slice(1));
  return [...open.filter((c) => c.source === "person").map(word), ...(open.some((c) => c.source === "device") ? ["what the robot can check itself over USB"] : [])];
}

/** The ticks the guide shows: the steps done on the design as it is, without the Test step while a check fails. */
export function guideTicks(doc: ProjectDoc, steps: GuideStep[] = buildGuide(doc), checks: BuildCheck[] = checksFor(doc, steps)): Set<string> {
  const done = shownDone(doc, steps);
  if (testBlocked(doc, checks)) for (const s of steps) if (s.action === "test") done.delete(s.id);
  return done;
}

const withChecks = (doc: ProjectDoc, more: Record<string, CommissionCheck>): Patch =>
  Object.keys(more).length ? { commission: { ...doc.commission, checks: { ...doc.commission?.checks, ...more } } } : {};

/** A person's answer. It is kept in `guide.tests` too, where answers have always been. */
export function answerCheck(doc: ProjectDoc, check: BuildCheck, answer: "yes" | "no", at: string): Patch {
  if (!check.test) return {};
  return { guide: setAnswer(doc, check.test, answer).guide, ...withChecks(doc, { [check.id]: { status: answer === "yes" ? "pass" : "fail", source: "person", fp: check.fp, at } }) };
}

/**
 * Records what the bot answered. Only what was sensed: anything else keeps the result it had. A finding of "recheck"
 * (the bot was asked and nothing came) takes back an earlier pass, and only that: it is no failure either.
 */
export function recordFindings(doc: ProjectDoc, findings: Findings, at: string): Patch {
  const more: Record<string, CommissionCheck> = {};
  for (const c of checksFor(doc)) {
    const found = c.source === "device" ? findings[c.id as DeviceCheckId] : undefined;
    const status = found?.status;
    // `seen` (the board's MAC, its address) stays on the screen: the design is synced and shared.
    if (status === "pass" || status === "fail") more[c.id] = { status, source: "device", fp: c.fp, at };
    if (status === "recheck" && stateOf(doc, c).state === "pass") more[c.id] = { status, source: "device", fp: c.fp, at, was: "pass", ...(found?.seen ? { detail: found.seen } : {}) };
  }
  return withChecks(doc, more);
}

/**
 * Brings the record up to date with the design, once: old answers get a fingerprint of the parts they depend on, and
 * a result whose fingerprint no longer matches becomes "recheck" and takes the Test tick with it. The Test step can
 * then be ticked again. Empty when there is nothing to do.
 */
export function settleChecks(doc: ProjectDoc, at: string): Patch {
  const more: Record<string, CommissionCheck> = {};
  let changed = false;
  for (const c of checksFor(doc)) {
    const entry = doc.commission?.checks?.[c.id];
    const now = stateOf(doc, c);
    if (now.state === "unchecked" || entry?.status === now.state) continue;
    more[c.id] = { status: now.state, source: c.source, fp: c.fp, at: entry?.at ?? at, ...(now.was ? { was: now.was } : {}) };
    if (now.state === "recheck") changed = true;
  }
  return { ...withChecks(doc, more), ...(changed ? clearTicks(doc, ["test"]) : {}) };
}

/** Failed checks this design no longer has (a feature was switched off): still listed, so a failure is never lost unseen. */
export function orphanFails(doc: ProjectDoc, checks: BuildCheck[] = checksFor(doc)): { id: string; label: string }[] {
  const known = new Set(checks.map((c) => c.id));
  return Object.entries(doc.commission?.checks ?? {})
    .filter(([id, e]) => !!e && !known.has(id) && SHORT[id] && (e.status === "fail" || (e.status === "recheck" && e.was === "fail")))
    .map(([id]) => ({ id, label: SHORT[id] }));
}

/** The builder lets go of a failed check the design no longer has. */
export function forgetCheck(doc: ProjectDoc, id: string): Patch {
  const checks = { ...doc.commission?.checks };
  delete checks[id];
  const tests = { ...doc.guide.tests };
  delete tests[id.replace(/^person\./, "")];
  return { commission: { ...doc.commission, checks }, ...(doc.guide.tests ? { guide: { ...doc.guide, tests } } : {}) };
}
