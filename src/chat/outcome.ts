/**
 * What the chat says about a change, written from the design before and after it. A planner's own words are never the
 * source, so a reply can't claim something that did not happen. Pure.
 */
import { ruleErrors } from "@/behavior/rules";
import { firstMoment, messageOf, sayRule, sayWhen } from "@/behavior/say";
import { FEATURES } from "@/catalog/features";
import { getPart } from "@/catalog/parts";
import { allowanceOf, allowanceText } from "@/cost/allowance";
import { estimateCost } from "@/cost/estimate";
import { droppedText, EXCLUSIONS, resolveFeatures } from "@/derive/resolve";
import { STYLES } from "@/geometry/styles";
import { roundMm } from "@/geometry/fit";
import type { OwnedItem } from "@/inventory/types";
import type { FeatureId } from "@/model/ids";
import type { ProjectDoc } from "@/model/project";
import type { Rule } from "@/model/v1/behavior";
import { exclusionsOf, type ExclusionId } from "@/model/v1/brief";

export const NOTHING_CHANGED = "Nothing in your design changed.";

/** A button under a reply. Plain data: the chat panel carries it out. */
export type ChatAction =
  | { kind: "preview"; ruleId: string; label: string }
  | { kind: "edit-rule"; ruleId: string; label: string }
  | { kind: "costs"; label: string }
  | { kind: "printer"; label: string }
  | { kind: "keep-until-dismissed"; label: string }
  | { kind: "allow"; what: ExclusionId; label: string };

const list = (xs: string[]): string => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
const on = (d: ProjectDoc): FeatureId[] => d.features.filter((f) => f.enabled).map((f) => f.id);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const name = (id: FeatureId) => FEATURES[id].name;
const SOUND_PARTS = ["buzzer-passive-12mm", "amp-max98357a"];
export const makesSound = (d: ProjectDoc): boolean => d.parts.some((l) => SOUND_PARTS.includes(l.partId));
const hasButton = (d: ProjectDoc): boolean => d.parts.some((l) => l.partId === "button-tact-12mm");

const SIZES: [keyof ProjectDoc["shell"]["params"], string][] = [
  ["width", "Width"],
  ["depth", "Depth"],
  ["height", "Height"],
  ["headHeight", "Head height"],
  ["neckGap", "Neck gap"],
  ["cornerRadius", "Corner radius"],
  ["faceScale", "Face size"],
];

function ruleLines(before: ProjectDoc, after: ProjectDoc): string[] {
  const had = new Map((before.behavior?.rules ?? []).map((r) => [r.id, r]));
  const has = after.behavior?.rules ?? [];
  const out: string[] = [];
  for (const r of has) {
    const was = had.get(r.id);
    const what = sayRule(r);
    if (!was) out.push(r.on ? `${what} now runs ${sayWhen(r.when)}.` : `${what} is saved as a draft that is off (${sayWhen(r.when)}).`);
    else if (!same(was.when, r.when)) out.push(`${what} now runs ${sayWhen(r.when)}. It was ${sayWhen(was.when)}.${r.on ? "" : " It is still off."}`);
    else if (was.on !== r.on) out.push(`${what} is now ${r.on ? "on" : "off"} (${sayWhen(r.when)}).`);
    else if (!same(was.do, r.do)) out.push(messageOf(was) !== messageOf(r) ? `The message is now ${what}. It was ${sayRule(was)}.` : `${what} ${r.do.some((a) => a.kind === "sound") ? "now comes with a sound" : "is now silent"}.`);
  }
  for (const [id, r] of had) if (!has.some((x) => x.id === id)) out.push(`Removed ${sayRule(r)} (${sayWhen(r.when)}).`);
  return out;
}

function partLines(before: ProjectDoc, after: ProjectDoc): string[] {
  const ids = (d: ProjectDoc) => new Set(d.parts.map((l) => l.partId));
  const [a, b] = [ids(before), ids(after)];
  const names = (xs: Iterable<(typeof before.parts)[number]["partId"]>) => list([...xs].map((id) => getPart(id).name));
  const gone = [...a].filter((id) => !b.has(id));
  const come = [...b].filter((id) => !a.has(id));
  return [...(gone.length ? [`Off the parts list: ${names(gone)}.`] : []), ...(come.length ? [`On the parts list: ${names(come)}.`] : [])];
}

const noBed = (printer: string) => `I don't have the bed size of your ${printer}: add it on the Export tab.`;

/** The difference in sentences, most important first. Empty when nothing changed. */
export function changeLines(before: ProjectDoc, after: ProjectDoc, names: { before: string | null; after: string | null } = { before: null, after: null }, inventory: OwnedItem[] = []): string[] {
  const out: string[] = [];
  const [had, has] = [on(before), on(after)];
  const removed = had.filter((id) => !has.includes(id));
  const added = has.filter((id) => !had.includes(id));
  const [no, yes] = [exclusionsOf(before), exclusionsOf(after)];
  const ruled = yes.filter((x) => !no.includes(x));
  const lifted = no.filter((x) => !yes.includes(x));
  if (before.shell.styleId !== after.shell.styleId) out.push(`The body is now the ${STYLES[after.shell.styleId].name}.`);
  if (added.length) out.push(`Added ${list(added.map(name))}.`);
  if (removed.length) out.push(`Removed ${list(removed.map(name))}.`);
  if (ruled.length) out.push(`Noted: ${list(ruled.map((x) => EXCLUSIONS[x].name))}. I'll keep to that from now on.`);
  if (lifted.length) out.push(`You no longer ask for ${list(lifted.map((x) => EXCLUSIONS[x].name))}.`);
  out.push(...ruleLines(before, after));
  // A rule that lost what it runs on is still in the design: say so, or it would fail without a word.
  const broken = new Set(ruleErrors(before).map((e) => e.ruleId));
  for (const e of ruleErrors(after)) {
    const r = after.behavior?.rules.find((x) => x.id === e.ruleId);
    if (r && !broken.has(e.ruleId)) out.push(`${sayRule(r)} can't run now. ${e.message}`);
  }
  if (before.parts.length) out.push(...partLines(before, after));
  if (before.shell.styleId === after.shell.styleId) {
    const sized = SIZES.filter(([k]) => before.shell.params[k] !== after.shell.params[k]);
    if (sized.length) out.push(`${sized.map(([k, label]) => `${label} ${roundMm(before.shell.params[k] as number)} → ${roundMm(after.shell.params[k] as number)}${k === "faceScale" ? "" : " mm"}`).join(", ")}.`);
  }
  // A new body comes in its own colour: only another one was asked for.
  const { styleId, params } = after.shell;
  if (before.shell.params.color !== params.color && (before.shell.styleId === styleId || params.color !== STYLES[styleId].defaults.color)) out.push("Changed the colour.");
  if (!same(before.printer, after.printer) && after.printer) out.push(`Printing on the ${after.printer.name}.`);
  if (after.brief?.printerName && before.brief?.printerName !== after.brief.printerName && !after.printer) out.push(noBed(after.brief.printerName));
  if (before.intake?.budgetUsd !== after.intake?.budgetUsd && typeof after.intake?.budgetUsd === "number") out.push(allowanceText(allowanceOf(estimateCost({ doc: after, inventory, pieceVolumesMm3: null }), after.intake.budgetUsd)));
  if (names.after !== null && names.before !== names.after) out.push(`It is now called "${names.after}".`);
  return out;
}

/** The reply to a change of a design that had parts. `because`: from applyEdits. What was refused is listed under it. */
export function changeReply(before: ProjectDoc, after: ProjectDoc, more: { because?: string[]; inventory?: OwnedItem[]; names?: { before: string | null; after: string | null } } = {}): string {
  const lines = [...changeLines(before, after, more.names, more.inventory), ...(more.because ?? [])];
  return lines.length ? lines.join(" ") : NOTHING_CHANGED;
}

/** Words that say something was changed. Said by a planner that changed nothing, they would be false. */
export const CLAIMS = /\b(?:done|all set|(?:i(?:'ve| have)?|it(?:'s| is| now)?|that(?:'s| is)?)\s+(?:now\s+|just\s+|been\s+)?(?:added|removed|moved|changed|set|made|turned|switched|updated|renamed|scheduled|muted|swapped|will\s+now)|^(?:added|removed|moved|changed|updated|renamed|scheduled|switched))\b/im;

const REFUSES = /\?\s*$|\b(?:can't|cannot|can\s+not|unable|doesn't|don't|isn't|aren't|not\s+(?:yet|possible|supported|something)|no\s+(?:way|part))\b/i;
/**
 * What may be shown of a planner's words when nothing changed: never a sentence that says something was done. For a
 * request, only what it can't do or asks back, so "Here is your silent clock!" is never said of an empty design.
 */
export function honestWords(reply: string, request: boolean): string {
  const text = reply.replace(/’/g, "'");
  if (!CLAIMS.test(text) && !request) return reply.trim();
  return text
    .split(/(?<=[.!?])\s+|\n+/)
    .filter((x) => x.trim() && !CLAIMS.test(x) && (!request || REFUSES.test(x)))
    .join(" ")
    .trim();
}

/** Things to be reminded of that had no time beside others that did. */
export const untimedText = (xs: string[]): string => (xs.length ? `You gave no time for ${list(xs.map((x) => `“${x}”`))}, so I left that out. Tell me when.` : "");

export type FirstContext = { /** Reminders without a time. */ untimed?: string[]; /** What the sentence left open and was filled in. */ assumed?: string[]; /** Why a draft is off. */ unclear?: string[]; unsupported?: string[]; /** A printer that isn't in the catalogue. */ unknownPrinter?: string; inventory?: OwnedItem[] };

const CAN: Partial<Record<FeatureId, string>> = { clock: "shows the time", reminders: "shows reminders you add on its own page", face: "has an animated face", nod: "nods", speech: "speaks", voice: "takes voice commands" };

function promise(r: Rule, doc: ProjectDoc, body: string): string {
  const alarm = r.do.some((a) => a.kind === "sound");
  return `I can show ${sayRule(r)}${alarm ? " and sound the alarm" : makesSound(doc) ? "" : " silently"} ${sayWhen(r.when)}, on a ${body}.`;
}

/** What was asked for and ruled out in one breath, as a question. */
const conflictText = (doc: ProjectDoc): string => {
  const { dropped } = resolveFeatures(doc.brief?.blocked ?? [], exclusionsOf(doc));
  return dropped.length ? `${dropped.map(droppedText).join(" ")} Which matters more?` : "";
};

/** The first reply: what the bot will do, how, what was understood about the builder, and what is not known. */
export function firstReply(doc: ProjectDoc, ctx: FirstContext = {}): string {
  if (!doc.parts.length) return conflictText(doc) || NOTHING_CHANGED;
  const body = STYLES[doc.shell.styleId].name;
  const rules = doc.behavior?.rules ?? [];
  const live = rules.filter((r) => r.on);
  const drafts = rules.filter((r) => !r.on);
  const excluded = exclusionsOf(doc);
  const out: string[] = [];
  if (live.length) {
    out.push(promise(live[0], doc, body), ...live.slice(1).map((r) => `${sayRule(r)} too, ${sayWhen(r.when)}.`));
    const others = on(doc).filter((f) => f !== "clock" && CAN[f]).map((f) => CAN[f]!);
    if (others.length) out.push(`It also ${list(others)}.`);
  } else {
    const does = on(doc).flatMap((f) => (CAN[f] ? [CAN[f]!] : f === "alarm-sound" && !on(doc).includes("reminders") ? ["has an alarm"] : []));
    out.push(`This ${body} ${does.length ? list(does) : "is ready for its first job"}.`);
  }
  if (ctx.assumed?.length) out.push(`I took it as ${list(ctx.assumed.map((a) => a.replace(/^(\S+) as /, "$1 meaning ")))}.`);
  const silent = !makesSound(doc);
  const byMessage = live.some((r) => messageOf(r));
  if (excluded.length && byMessage && silent) out.push(`I'll use a message on the screen, so you won't need a buzzer. ${hasButton(doc) ? "It stays until you press the button." : "It leaves the screen after a minute."}`);
  const other = excluded.filter((x) => x !== "sound" && x !== "buzzer");
  if (excluded.length && !byMessage) out.push(`It has ${list(excluded.map((x) => EXCLUSIONS[x].name))}.`);
  else if (other.length) out.push(`It also has ${list(other.map((x) => EXCLUSIONS[x].name))}.`);
  drafts.forEach((r, i) => out.push(`I saved ${sayRule(r)} as a draft that is off. ${ctx.unclear?.[i] ?? "Check the time, then turn it on."} I filled in ${sayWhen(r.when)}.`));
  if (ctx.untimed?.length) out.push(untimedText(ctx.untimed));
  const conflict = conflictText(doc);
  if (conflict) out.push(conflict);
  if (ctx.unsupported?.length) out.push(`I can't build ${list(ctx.unsupported.map((u) => `"${u}"`))} yet, so that is left out.`);
  if (doc.printer) out.push(`I recognized your ${doc.printer.name}.`);
  else if (ctx.unknownPrinter) out.push(noBed(ctx.unknownPrinter));
  if (typeof doc.intake?.budgetUsd === "number") out.push(allowanceText(allowanceOf(estimateCost({ doc, inventory: ctx.inventory ?? [], pieceVolumesMm3: null }), doc.intake.budgetUsd)));
  return out.join(" ");
}

/** The buttons under a reply: only what this design can do. */
export function actionsFor(before: ProjectDoc, after: ProjectDoc, unknownPrinter = false): ChatAction[] {
  const had = new Map((before.behavior?.rules ?? []).map((r) => [r.id, r]));
  const touched = (after.behavior?.rules ?? []).filter((r) => !same(had.get(r.id), r));
  const live = touched.find((r) => r.on && firstMoment(r.when));
  const out: ChatAction[] = [];
  if (live) out.push({ kind: "preview", ruleId: live.id, label: `Preview ${firstMoment(live.when)!.text}` });
  const edit = touched.find((r) => !r.on) ?? live;
  if (edit) out.push({ kind: "edit-rule", ruleId: edit.id, label: edit.on ? "Edit schedule" : "Set the time" });
  const excluded = exclusionsOf(after);
  if (live && messageOf(live) && !live.do.some((a) => a.kind === "sound") && !hasButton(after) && !excluded.includes("button")) out.push({ kind: "keep-until-dismissed", label: "Keep it until I dismiss it" });
  const blocked = resolveFeatures(after.brief?.blocked ?? [], excluded).dropped;
  for (const what of new Set(blocked.map((d) => d.by))) out.push({ kind: "allow", what, label: EXCLUSIONS[what].allow });
  if (unknownPrinter && !after.printer) out.push({ kind: "printer", label: "Add your printer" });
  if (typeof after.intake?.budgetUsd === "number" && (!before.parts.length || before.intake?.budgetUsd !== after.intake.budgetUsd)) out.push({ kind: "costs", label: "Review costs" });
  return out;
}
