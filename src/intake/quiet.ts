/**
 * Quiet hours in a sentence: "no noise after 8 at night", "keeps quiet between 10 pm and 7 am". They are hours of the
 * day, not a silent bot, so they are read before anything that is ruled out for good. Pure.
 */
import { plainTimes } from "./clock";
import { CLOCK, readClock, readWindow } from "./when";

export type SaidQuiet = { from: string; to: string; /** The end was filled in, not said. */ assumed: boolean };
export const MORNING = "07:00";
const NIGHT = "22:00";

const NOISE = String.raw`(?:noises?|sounds?|audio|beeps?|beeping|buzz(?:es|ing)?|alarms?|chimes?|ring(?:s|ing)?|noisy|loud|talk(?:s|ing)?|speak(?:s|ing)?|wake\s+me(?:\s+up)?|disturb(?:\s+me)?)`;
const NEG = String.raw`(?:no|without|zero|never|don't|do\s+not|doesn't|does\s+not|shouldn't|should\s+not|mustn't|must\s+not|can't|cannot|can\s+not|won't|isn't|stop)`;
const HUSH = String.raw`(?:${NEG}\s+(?:(?:make|making|be|any|the|a|it|to|want|play|more|loud|let|have|allowed\s+to)\s+){0,4}${NOISE}|(?:(?:be|is|stay|stays|keep|keeps|go|goes|make\s+it|keep\s+it|gets?)\s+)?(?:completely\s+|totally\s+)?(?:quiet|silent|muted?|hushed)(?:\s+(?:hours?|time))?|hush|shut\s+up)`;
/** What may stand between the hush and the hours. Not "that reminds me": those hours are the reminder's. */
const GAP = String.raw`(?:[\s,:]+(?:at\s+all|please|for\s+me|overnight|at\s+night|(?:while|when)\s+(?:i'm|i\s+am|i|we|we're|everyone\s+is|the\s+(?:baby|kids?)\s+(?:is|are))\s+(?:sleep\w*|asleep|in\s+bed)|so|that\s+is|that's|say|i\s+mean|is|are|it|make|any|be|then|hours?))*`;
const PART = String.raw`(?:\s+(?:in\s+the\s+(?:morning|evening)|at\s+night))?`;
const RANGE = String.raw`(?:(?:from|between)\s+)?(?:at\s+)?(${CLOCK}${PART})\s*(?:-|–|to|and|until|till|through)\s*(${CLOCK}${PART})`;
const AFTER = String.raw`(?:after|from|past)\s+(?:at\s+)?(${CLOCK}${PART})(?:\s+(?:on|onwards?))?`;
const UNTIL = String.raw`(?:before|until|till)\s+(${CLOCK}${PART})`;
const NIGHTS = String.raw`(?:(?:at|during\s+the|through\s+the|all)\s+night(?:\s*time)?|overnight|(?:while|when)\s+(?:i'm|i\s+am|i|we|we're|everyone\s+is)\s+(?:sleep\w*|asleep|in\s+bed))`;
const LEAD = String.raw`(?:\b(?:and|but|also|so|please|it|that|which|the\s+(?:robot|bot|clock|alarm)|should|must|needs?\s+to|has\s+to|can|to|with|there\s+(?:should|must)\s+be|let\s+there\s+be)\s+)*`;

type Read = (m: RegExpMatchArray) => SaidQuiet | null;
const clockAt = (raw: string, hint: "am" | "pm"): string | null => readClock(/[ap]\.?m|noon|midday|midnight|\d:\d\d|night|morning|evening/i.test(raw) && !/^\s*(?:[1-9]|1[0-2]):\d\d\s*$/.test(raw) ? raw : `${raw} ${hint}`, raw)?.time ?? null;
const range = (a: string, b: string, all: string): SaidQuiet | null => {
  // "from 9 to 5 at work" is a day; any other bare pair is a night
  const day = !/[ap]\.?m\b|night|sleep|asleep|bed|evening/i.test(all) ? /\b(?:work|office|meetings?|school|day)\b/i.test(all) : /\d\s*am\b.*\d\s*pm\b/i.test(all);
  const both = day ? readWindow(a, b) : null;
  const from = both ? both[0] : clockAt(a, "pm");
  // "Between 9 and 6 at night": the night is what both ends are in
  const to = both ? both[1] : clockAt(b.replace(/\s+at\s+night/i, ""), "am");
  return from && to && from !== to ? { from, to, assumed: false } : null;
};
const after = (a: string): SaidQuiet | null => {
  const from = clockAt(a, "pm");
  return from ? { from, to: from === MORNING ? "08:00" : MORNING, assumed: true } : null;
};
const until = (a: string): SaidQuiet | null => {
  const to = clockAt(a, "am");
  return to ? { from: to === NIGHT ? "21:00" : NIGHT, to, assumed: true } : null;
};
const END = String.raw`(?![\w:])`;
const SHAPES: [string, Read][] = [
  [`${LEAD}${HUSH}${GAP}[\\s,:]+${RANGE}${END}`, (m) => range(m[1], m[2], m.input!)],
  [`${LEAD}${HUSH}${GAP}[\\s,:]+${AFTER}[\\s,]+(?:and\\s+)?${UNTIL}${END}`, (m) => range(m[1], m[2], m.input!)],
  [`${LEAD}${HUSH}${GAP}[\\s,:]+${AFTER}${END}`, (m) => after(m[1])],
  [`${LEAD}${HUSH}${GAP}[\\s,:]+${UNTIL}${END}`, (m) => until(m[1])],
  [`${RANGE}[\\s,]+${LEAD}(?:be\\s+)?${HUSH}\\b`, (m) => range(m[1], m[2], m.input!)],
  [`${AFTER}[\\s,]+${LEAD}(?:be\\s+)?${HUSH}\\b`, (m) => after(m[1])],
  [`${LEAD}${HUSH}[\\s,:]+${NIGHTS}\\b`, () => ({ from: NIGHT, to: MORNING, assumed: true })],
];
/** Hours inside "remind me to be quiet after 9" are about the person. */
const REMINDER = /\b(?:remind\w*|tells?|nudg\w*)\s+(?:me|us|him|her|them|my\s+\w+)\b[^.;!?]*$/i;

export function readQuiet(message: string): { quiet: SaidQuiet | null; rest: string } {
  const text = plainTimes(message);
  for (const [shape, read] of SHAPES) {
    const m = text.match(new RegExp(`(?<![\\w'])${shape}`, "i"));
    if (!m) continue;
    const before = text.slice(0, m.index);
    // Only "remind me to …" straight before it, with no new clause between.
    const lead = before.match(REMINDER)?.[0];
    if (lead && !/,|\band\b|\bbut\b/i.test(`${lead}${m[0].slice(0, 4)}`)) continue;
    const quiet = read(m);
    if (quiet) return { quiet, rest: `${before.replace(/[\s,]*(?:\band|\bbut|\bwith|\bthat|\bwhich)?\s*$/i, "")}. ${text.slice(m.index! + m[0].length).replace(/^[\s,.]+/, "")}`.replace(/^\.\s*/, "").trim() };
  }
  return { quiet: null, rest: message };
}
