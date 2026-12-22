/** What a sentence rules out ("silent", "no buzzer, voice or motion") and allows again ("sound is fine"). Pure. */
import { EXCLUSION_IDS, type ExclusionId } from "@/model/v1/brief";

const THINGS: [ExclusionId, string][] = [
  ["voice", String.raw`voice\s+(?:commands?|control)|voices?|speech|speakers?|speaking|talking|talk|speak|microphones?|mics?|listening`],
  ["buzzer", String.raw`buzzers?|buzz|buzzing|beepers?|beeps?|beeping|alarm\s+sounds?|alarms?|chimes?|ringing`],
  ["sound", String.raw`sounds?|noises?|audio|sound\s+effects`],
  ["motion", String.raw`moving\s+(?:parts?|head)|nodding\s+head|motions?|movements?|moving|move|nodding|nod|servos?|motors?`],
  ["button", String.raw`(?:dismiss\s+|push\s+)?buttons?`],
];
const THING = `(?:${THINGS.map(([, re]) => re).join("|")})`;
const DET = String.raw`(?:(?:any|a|an|the|its|that|all|more)\s+)*`;
/** Said of the bot as it should be. */
const DENY = String.raw`(?:no|without|zero|never|not\s+any|(?:do\s+not|don't|doesn't|does\s+not|shouldn't|should\s+not|mustn't|can't|won't)(?:\s+(?:want|need|like|have|make|include|use|add|get))*|leave\s+out|skip)`;
/** Said to a bot that has it. */
const TAKE_AWAY = String.raw`(?:remove|delete|drop|ditch|lose|disable|mute|get\s+rid\s+of|take\s+(?:out|away|off)|turn\s+off|switch\s+off)`;
const END = String.raw`(?=\s*(?:[,.;!?)]|$|\bor\b|\band\b|\bnor\b|\bbut\b|\bplease\b|\bat\s+all\b))`;
const LIST = new RegExp(
  String.raw`\b(?:${DENY}|${TAKE_AWAY})\s+${DET}(${THING})\b((?:\s*(?:,\s*(?:or|and|nor|no)?|\bor\b|\bnor\b|\band\b(?:\s+no\b)?)\s*(?:any\s+|the\s+)?${THING}\b${END})*)`,
  "gi",
);
const PLACE = String.raw`(?:room|office|place|library|space|house|home|hours?|time|night|corner|spot|desk|area|please)`;
const SILENT = new RegExp(String.raw`(?<!\b(?:not|isn't|never|too)\s+(?:be\s+|a\s+)?)\b(?:completely\s+|totally\s+|fully\s+)?(?:silent(?:ly)?|noiseless(?:ly)?|soundless(?:ly)?|quietly)\b(?!\s+${PLACE}\b)`, "gi");
/** "Quiet" also describes a place or a person, so it counts only for the bot itself. */
const QUIET = new RegExp(
  String.raw`\bquiet\s+(?=(?:\w+\s+){0,2}(?:robot|bot|tv|clock|pod|cube|buddy|gadget|device|thing|reminders?|companion|one)\b)|\b(?:keep|make|be|stay|stays)\s+(?:it\s+|completely\s+)?(?:quiet|mute)\b`,
  "gi",
);
const ALLOW = new RegExp(
  String.raw`\b(?:allow|bring\s+back|put\s+back|turn\s+on|switch\s+on)\s+${DET}(${THING})\b|(${THING})\s+(?:is|are|would\s+be)\s+(?:actually\s+)?(?:fine|ok|okay|good|allowed|welcome)\b|\b(?:can|may)\s+(?:make|have|use)\s+(?:some\s+|a\s+)?(${THING})\b`,
  "gi",
);

const kindOf = (thing: string): ExclusionId => THINGS.find(([, re]) => new RegExp(`^(?:${re})$`, "i").test(thing.trim()))![0];

export type Exclusion = { what: ExclusionId; said: string };
export type SaidExclusions = { exclude: Exclusion[]; allow: ExclusionId[]; /** The sentence without them. */ rest: string };

export function statedExclusions(sentence: string): SaidExclusions {
  const text = sentence.replace(/’/g, "'");
  const found: { at: number; end: number; whats: ExclusionId[]; on: boolean; said: string }[] = [];
  const take = (re: RegExp, on: boolean, whats: (m: RegExpMatchArray) => ExclusionId[]) => {
    for (const m of text.matchAll(re)) found.push({ at: m.index, end: m.index + m[0].length, whats: whats(m), on, said: m[0].trim() });
  };
  take(LIST, true, (m) => [m[1], ...(m[2].match(new RegExp(`\\b${THING}\\b`, "gi")) ?? [])].map(kindOf));
  take(SILENT, true, () => ["sound"]);
  take(QUIET, true, () => ["sound"]);
  take(ALLOW, false, (m) => [kindOf(m[1] ?? m[2] ?? m[3])]);
  found.sort((a, b) => a.at - b.at);

  // The last word on each counts: "no sound. Actually, sound is fine."
  const last = new Map<ExclusionId, { on: boolean; said: string }>();
  for (const f of found) for (const w of f.whats) last.set(w, { on: f.on, said: f.said });
  let rest = "";
  let from = 0;
  for (const f of found) {
    if (f.at < from) continue;
    rest += `${text.slice(from, f.at)} `;
    from = f.end;
  }
  rest += text.slice(from);
  const ids = EXCLUSION_IDS.filter((x) => last.has(x));
  return {
    exclude: ids.filter((x) => last.get(x)!.on).map((what) => ({ what, said: last.get(what)!.said })),
    allow: ids.filter((x) => !last.get(x)!.on),
    rest: found.length ? rest : sentence,
  };
}
