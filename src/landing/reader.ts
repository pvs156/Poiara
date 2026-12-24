/**
 * What the landing page shows for a sentence: the design the app itself would make of it, worked out in the browser by
 * the word rules, and the words that asked for each thing. Pure.
 */
import { buttonOf, buzzerOf } from "@/catalog/roles";
import { messageOf } from "@/behavior/say";
import { describeDays } from "@/behavior/describe";
import { applyEdits } from "@/chat/edits";
import { planEdits } from "@/chat/plan";
import { chatRules } from "@/chat/rules";
import { restyle } from "@/derive/design";
import { mapPromptRules } from "@/ai/mapPrompt";
import { STYLES } from "@/geometry/styles";
import { clarify, cantBuild } from "@/intake/clarify";
import { readIntent } from "@/intake/intent";
import type { FeatureId, StyleId } from "@/model/ids";
import { PLASTICS, plasticIn, plasticsIn, type Plastic } from "@/model/plastics";
import { newProject, type ProjectDoc } from "@/model/project";

/** A message the bot shows at a time of day. */
export type Moment = { min: number; text: string; days: string };
export type Bot = {
  style: StyleId;
  plastic: Plastic;
  face: boolean;
  clock: boolean;
  nod: boolean;
  button: boolean;
  silent: boolean;
  moments: Moment[];
};
export type HitKind = "reminder" | "clock" | "nod" | "body" | "colour" | "face" | "silent";
/** A word or phrase the design took something from. */
export type Hit = { at: number; end: number; kind: HitKind; word: string; moment?: Moment };
export type Reading = {
  bot: Bot;
  hits: Hit[];
  doc: ProjectDoc;
  /** What it asks for that Poiara can't build, said plainly. */
  cant: string | null;
};

const DEFAULT_PLASTIC: Plastic = "red";
const minutes = (hhmm: string): number => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const clean = (text: string) => text.trim();

/** The design the word rules make of a sentence, the way the first chat message does it. */
export function designOf(sentence: string): ProjectDoc {
  const text = clean(sentence);
  const start = newProject(text);
  const plastic = PLASTICS[plasticIn(text) ?? DEFAULT_PLASTIC];
  const styled = { ...start, ...restyle(start, mapPromptRules(text).styleId).patch };
  const doc = { ...styled, shell: { ...styled.shell, params: { ...styled.shell.params, color: plastic } } };
  if (!text) return doc;
  return applyEdits(doc, planEdits(text, doc, chatRules(text, doc).edits, "rules").edits).doc;
}

/** A body's own reason why not ("The Pod doesn't have a neck. …") is a sentence already; the rest are names of things. */
const REASONS = new Set(Object.values(STYLES).flatMap((x) => Object.values(x.unavailable)));
function cantOf(unsupported: string[]): string | null {
  const names = unsupported.filter((x) => !REASONS.has(x));
  return [...unsupported.filter((x) => REASONS.has(x)), ...(names.length ? [cantBuild(names)] : [])].join(" ") || null;
}

const PHRASES: [HitKind, RegExp][] = [
  ["reminder", /\b(?:remind(?:s|ing)?|tell(?:s|ing)?|nudg(?:es?|ing)|wak(?:es?|ing)|say(?:s|ing)?|show(?:s|ing)?)\b[^.,;]*?\b(?:at|by)\s+\d{1,2}(?::\d{2})?\s*(?:am|pm)?(?:\s+on\s+(?:weekdays|weekends|\w+days?)|\s+every\s+day)?/gi],
  ["clock", /\b(?:tells?|shows?|knows)\s+(?:me\s+)?(?:the|what)\s+time(?:\s+it\s+is)?|\bclock\b/gi],
  ["nod", /\bnods?(?:ding)?(?:\s+(?:at|to)\s+(?:me|us)|\s+hello|\s+along)?/gi],
  ["body", /\b(?:retro\s+|old\s+)?(?:tv|television)\b|\bpod\b|\b(?:rounded\s+)?cube\b/gi],
  ["silent", /\b(?:silent(?:ly)?|quiet(?:ly)?|no\s+sound)\b/gi],
  ["face", /\b(?:(?:friendly|happy|cute|sleepy|smiling|animated)\s+)?face\b|\b(?:blinks?|smiles?)\b/gi],
];

/** The words behind the design. Only for what the design really has. */
function hitsIn(text: string, bot: Bot): Hit[] {
  const has: Record<HitKind, boolean> = { reminder: bot.moments.length > 0, clock: bot.clock, nod: bot.nod, body: true, colour: true, silent: bot.silent, face: bot.face };
  const hits: Hit[] = [];
  const add = (h: Hit) => {
    if (!hits.some((x) => h.at < x.end && h.end > x.at)) hits.push(h);
  };
  let nth = 0;
  for (const [kind, re] of PHRASES) {
    if (!has[kind]) continue;
    for (const m of text.matchAll(re)) {
      const moment = kind === "reminder" ? bot.moments[Math.min(nth++, bot.moments.length - 1)] : undefined;
      add({ at: m.index, end: m.index + m[0].length, kind, word: m[0], ...(moment ? { moment } : {}) });
    }
  }
  for (const c of plasticsIn(text)) add({ at: c.at, end: c.at + c.word.length, kind: "colour", word: c.word });
  return hits.sort((a, b) => a.at - b.at);
}

export function readSentence(sentence: string): Reading {
  const doc = designOf(sentence);
  const on = new Set<FeatureId>(doc.features.filter((f) => f.enabled).map((f) => f.id));
  const parts = new Set(doc.parts.map((p) => p.partId));
  const moments = (doc.behavior?.rules ?? [])
    .filter((r) => r.on && (r.when.kind === "at" || r.when.kind === "every"))
    .map((r): Moment => {
      const when = r.when as Extract<typeof r.when, { kind: "at" | "every" }>;
      return { min: minutes(when.kind === "at" ? when.time : when.from), text: messageOf(r) ?? "Hello", days: describeDays(when.days) };
    });
  const bot: Bot = {
    style: doc.shell.styleId,
    plastic: plasticIn(sentence) ?? DEFAULT_PLASTIC,
    // A sentence that names nothing yet still gets a bot to look at.
    face: on.has("face") || !on.size,
    clock: on.has("clock"),
    nod: on.has("nod"),
    button: !!buttonOf(doc.parts),
    silent: on.size > 0 && !buzzerOf(doc.parts) && !parts.has("amp-max98357a"),
    moments: moments.sort((a, b) => a.min - b.min),
  };
  const intent = readIntent(clean(sentence), mapPromptRules(clean(sentence)));
  return { bot, doc, hits: hitsIn(sentence, bot), cant: clarify(sentence) ? null : cantOf(intent.unsupported) };
}
