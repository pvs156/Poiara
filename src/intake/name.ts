/** The robot's own name in a sentence: "a robot named Max", "call it Pixel". Pure. */
import { PLASTICS } from "@/model/plastics";

const WORD = String.raw`[\p{L}\d][\p{L}\d'’.-]*`;
const CAPS = String.raw`\p{Lu}[\p{L}\d'’-]*(?:\s+(?:\p{Lu}[\p{L}\d'’-]*|\d+))*`;
const QUOTED = String.raw`["“']([^"”']{1,40})["”']`;
const LEAD = [
  String.raw`(?:(?:which|that|who)\s+(?:is|I)\s+)?(?:called|named)`,
  String.raw`(?:(?:please|and|oh|also|just)\s+)*(?:let'?s\s+|I'?(?:ll| will)\s+|I want to\s+)?(?:call|name|rename)\s+(?:it|her|him|them|this|the\s+(?:robot|bot|clock|thing)|my\s+(?:robot|bot))(?:\s+(?:to|as))?`,
  String.raw`rename\s+to`,
  String.raw`(?:its|her|his|the|the\s+(?:robot|bot)'s)\s+name\s+(?:is|should\s+be|will\s+be|to)`,
];
const NAMED = new RegExp(String.raw`(?<![\p{L}\d])(${LEAD.join("|")})\s+(?:${QUOTED}|(${CAPS})|(${WORD}(?:\s+${WORD}){0,2}))`, "giu");
const isCaps = new RegExp(`^${CAPS}`, "u");
/** After these a name is over. */
const STOPS = new Set("that which who with and or but to for in on at from by if when so please instead now make it is has".split(" "));
/** "Call it a day", "call it off", "named after": no names. */
const NOT_FIRST = new Set("a an the after for off out up back something some whatever my your anything one".split(" "));
/** "My son named Max", "a reminder called Lunch": the name of someone or something else. */
const OTHERS = /\b(?:son|daughter|dog|cat|wife|husband|partner|friend|mum|mom|dad|brother|sister|kid|child|baby|reminder|message|alarm|rule|song|game|company|street|place|town|city|app|school|remind\s+me\s+to)\s*$/i;

export function readName(message: string): { name: string | null; rest: string } {
  for (const m of message.matchAll(NAMED)) {
    if (OTHERS.test(message.slice(0, m.index))) continue;
    const said = m[2] ?? m[3] ?? m[4];
    const words: string[] = [];
    // "Call it Bob." but also "CALL IT BOB" and "called tick tock"
    for (const w of said.split(/\s+/)) {
      if (!m[2] && (STOPS.has(w.toLowerCase()) || (!words.length && NOT_FIRST.has(w.toLowerCase())) || (words.length > 0 && w.toLowerCase() in PLASTICS))) break;
      words.push(w);
      if (!m[2] && /\.$/.test(w)) break;
    }
    const name = words.join(" ").replace(/[.'’-]+$/, "").trim().slice(0, 40);
    if (!name) continue;
    const end = m.index + m[0].length - said.length - (m[2] ? 1 : 0) + (m[2] ? said.length + 1 : words.join(" ").length);
    return { name: isCaps.test(name) ? name : name.replace(/(^|\s)(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase()), rest: `${message.slice(0, m.index).replace(/\s+$/, "")}${/^\s*[,.;:!?]/.test(message.slice(end)) ? "" : " "}${message.slice(end).replace(/^\s+/, "")}`.trim() };
  }
  return { name: null, rest: message };
}
/** Does the person ask for a name, whichever it may be? */
export const asksForName = (message: string): boolean => /\b(?:name|names|rename|nickname|call\s+(?:it|her|him|this))\b/i.test(message);
