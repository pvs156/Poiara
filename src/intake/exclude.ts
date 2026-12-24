/** What a sentence rules out ("silent", "no buzzer, voice or motion") and allows again ("sound is fine"). Pure. */
import { EXCLUSION_IDS, type ExclusionId } from "@/model/v1/brief";

const THINGS: [ExclusionId, string][] = [
  ["voice", String.raw`voice\s+(?:commands?|control)|voices?|speech|speakers?|speaking|talking|talks?|speaks?|microphones?|mics?|listening`],
  ["buzzer", String.raw`buzzers?|buzz|buzzing|beepers?|beeps?|beeping|alarm\s+sounds?|alarms?|chimes?|ringing`],
  ["sound", String.raw`sounds?|noises?|audio|sound\s+effects`],
  ["motion", String.raw`moving\s+(?:parts?|head)|nodding\s+head|motions?|movements?|moving|moves?|nodding|nod|servos?|motors?`],
  ["button", String.raw`(?:dismiss\s+|push\s+)?buttons?`],
];
const THING = `(?:${THINGS.map(([, re]) => re).join("|")})`;
const DET = String.raw`(?:(?:any|a|an|the|its|that|all|more)\s+)*`;
/** What may stand between the "no" and the thing: "never makes a", "without the need for a", "no annoying". */
const FILL = String.raw`(?:(?:ever|really|actually|want(?:ing|s)?|needs?|like|have|has|having|makes?|making|includes?|including|uses?|using|adds?|adding|gets?|be|being|emit(?:s|ting)?|play(?:s|ing)?|give|it|to|of|for|with|any\s+kind|any\s+sort|the\s+need|want\s+to\s+hear|hearing|annoying|loud|noisy|extra|unnecessary|pesky|built-in|single|physical|audible|any|a|an|the|its|that|all|more|other)\s+)*`;
/** Said of the bot as it should be. */
const NOT = String.raw`(?:do|does|should|must|can|may|will|would|need|is|are|did)\s*(?:n't|not|\s+not)|can't|cannot|won't`;
const DENY = String.raw`(?:no|without|zero|never|neither|not\s+any|minus|(?:i|we|he|she|they)\s+hates?|(?:i\s+)?(?:dislike|can't\s+stand)|avoid(?:s|ing)?|${NOT}|leave\s+out|skip(?:\s+the)?|free\s+of)`;
/** Said to a bot that has it. */
const TAKE_AWAY = String.raw`(?:remove|delete|drop|ditch|lose|disable|mute|get\s+rid\s+of|take\s+(?:out|away|off)|turn\s+off|switch\s+off|shut\s+off)`;
/** Before those: a part of what the bot does ("a button to turn off the alarm") or the opposite ("don't remove the buzzer"). */
const NOT_ASKED = /(?:\b(?:don't|do\s+not|never|not|without|that|which|i\s+can|it\s+can|lets?\s+me|able\s+to|way\s+to|when\s+i|if\s+i|until\s+i)\s+|\b(?:button|switch|knob|press|tap|touch)\b[^,.;]*?\b(?:to|can|will|i)\s+)$/i;
const END = String.raw`(?=\s*(?:[,.;!?)]|$|\bor\b|\band\b|\bnor\b|\bbut\b|\bplease\b|\bat\s+all\b))`;
const MORE = String.raw`((?:\s*(?:,\s*(?:or|and|nor|no)?|\bor\b|\bnor\b|\band\b(?:\s+no\b)?)\s*(?:any\s+|the\s+)?${THING}\b${END})*)`;
const LIST = new RegExp(String.raw`\b(?:(?:but\s+)?(?:absolutely|definitely|strictly|really)\s+)?(?:(?:(?:it|that|which)\s+)?(?:should|must|will|can|may|does|makes?|has|have)\s+)?(?:${DENY})\s+${FILL}(${THING})\b(?!-|\s+(?:and|or)\s+(?:un)?mute)${MORE}`, "gi");
const TAKE = new RegExp(String.raw`\b${TAKE_AWAY}\s+${DET}(${THING})\b${MORE}`, "gi");
const TURN_OFF = new RegExp(String.raw`\b(?:turn|switch|shut)\s+${DET}(${THING})\s+off\b`, "gi");
const IS_OFF = new RegExp(String.raw`(?<!\b(?:turn|switch|shut)(?:s|ed|ing)?\s+(?:(?:the|my|its|that)\s+)?)\b(?:with\s+)?(?:the\s+)?(${THING})\s+(?:(?:is|are|stays?|turned|switched)\s+)*off\b`, "gi");
/** "Sound-free", "buttonless", "non-moving". */
const FREE = new RegExp(String.raw`\b(${THING})[\s-]free\b|\b(button|voice|speaker|buzzer|motion|sound|noise)-?less(?:ly)?\b|\bnon[\s-](${THING})\b`, "gi");
/** A "no" close to one of these that nothing above could read. Leaving a part out can be undone with a word; a noise at 3 AM can't. */
const NEAR_NO = new RegExp(String.raw`\b(?:no|not|never|without|don't|doesn't|shouldn't|mustn't|do\s+not|does\s+not)\s+(?!(?:just|only|mind|miss|forget|remove|worry|sure|enough|let|be\s+afraid|too)\b)(?:(?!(?:just|only|mind|miss|forget|remove|silent|quiet|remind\w*|but|and|because|so|if|when|until|unless|without)\b)[\w'-]+\s+){1,3}?(${THING})\b`, "gi");
/** "Doesn't move or make noise": the second has its own verb. */
const NEITHER = new RegExp(String.raw`\b(?:${NOT}|never)\s+(${THING})\s+(?:or|and|nor)\s+(?:make|makes|play|have|use)\s+(?:(?:any|a|no|loud)\s+)*(${THING})\b`, "gi");
/** "My silent office" is a place; "a silent office buddy" is a silent buddy. */
const PLACE = String.raw`(?:room|office|place|library|space|house|home|hours?|time|night|corner|spot|desk|area|bedroom|study|classroom|workplace|street|neighbou?rhood)`;
const LAST_NOUN = String.raw`(?=\s*(?:$|[,.;:!?)]|\b(?:and|that|with|so|but|where|for|to|in|is|at|on|i|when|because|or|by|which|during|while|a|an|it|please|environment)\b))`;
const SILENT = new RegExp(String.raw`(?<!\b(?:not|isn't|never|too)\s+(?:be\s+|a\s+)?)\b(?:completely\s+|totally\s+|fully\s+)?(?:silent(?:ly)?|noiseless(?:ly)?|soundless(?:ly)?|quietly)\b(?!\s+${PLACE}\b${LAST_NOUN})`, "gi");
/** "Quiet" also describes a place or a person, so it counts only for the bot itself. */
const QUIET = new RegExp(
  String.raw`\b(?:quiet|mute)\s+(?=(?:\w+\s+){0,2}(?:robot|bot|tv|clock|pod|cube|buddy|gadget|device|thing|reminders?|companion|assistant|one)\b)|\b(?:it|that|which)(?:'s|\s+is|\s+stays|\s+keeps)\s+(?:\w+\s+)?quiet\b|\b(?:something|anything)\s+(?:very\s+|really\s+|totally\s+)?quiet\b|\b(?:keep|make|be|stay|stays)\s+(?:it\s+|completely\s+)?(?:quiet|mute)\b`,
  "gi",
);
const ALLOW = new RegExp(
  String.raw`\b(?:allow|bring\s+back|put\s+back|turn\s+on|switch\s+on)\s+${DET}(${THING})\b|\b(?:turn|switch|put)\s+${DET}(${THING})\s+(?:back\s+)?on\b|\b(?:add|include|give\s+it)\s+(?:some\s+)?(sounds?|audio)\b|(${THING})\s+(?:is|are|would\s+be)\s+(?:actually\s+)?(?:fine|ok|okay|good|allowed|welcome)\b|\b(?:can|may)\s+(?:make|have|use)\s+(?:some\s+|a\s+)?(${THING})\b`,
  "gi",
);

const kindOf = (thing: string): ExclusionId => THINGS.find(([, re]) => new RegExp(`^(?:${re})$`, "i").test(thing.trim()))![0];

export type Exclusion = { what: ExclusionId; said: string };
export type SaidExclusions = { exclude: Exclusion[]; allow: ExclusionId[]; /** The sentence without them. */ rest: string };

/** What the person wants to be reminded of is not about the bot: "remind me to turn off the alarm system". */
const REMINDER = /\b(?:remind(?:s|ing)?\s+(?:me|us|him|her|them|my\s+\w+)|reminders?)\s+(?:to|about|of|that)\s+[^,.;!?]*/gi;

export function statedExclusions(sentence: string): SaidExclusions {
  const text = sentence.replace(/’/g, "'");
  const found: { at: number; end: number; whats: ExclusionId[]; on: boolean; said: string }[] = [];
  const reminders = [...text.matchAll(REMINDER)].map((m) => [m.index, m.index + m[0].length]);
  const inReminder = (at: number) => reminders.some(([a, b]) => at > a && at < b);
  const take = (re: RegExp, on: boolean, whats: (m: RegExpMatchArray) => ExclusionId[], ok: (at: number) => boolean = () => true) => {
    for (const m of text.matchAll(re)) if (ok(m.index)) found.push({ at: m.index, end: m.index + m[0].length, whats: whats(m), on, said: m[0].trim() });
  };
  const listed = (m: RegExpMatchArray) => [m[1], ...(m[2]?.match(new RegExp(`\\b${THING}\\b`, "gi")) ?? [])].map(kindOf);
  const command = (at: number) => !inReminder(at) && !NOT_ASKED.test(text.slice(0, at));
  take(LIST, true, listed);
  take(TAKE, true, listed, command);
  take(TURN_OFF, true, listed, command);
  take(IS_OFF, true, listed, (at) => !inReminder(at));
  take(FREE, true, (m) => [kindOf(m[1] ?? m[2] ?? m[3])]);
  take(SILENT, true, () => ["sound"]);
  take(QUIET, true, () => ["sound"]);
  take(ALLOW, false, (m) => [kindOf(m[1] ?? m[2] ?? m[3] ?? m[4] ?? m[5])], (at) => !inReminder(at));
  take(NEITHER, true, (m) => [kindOf(m[1]), kindOf(m[2])], (at) => !inReminder(at));
  take(NEAR_NO, true, listed, (at) => !inReminder(at) && !found.some((f) => at < f.end && at >= f.at));
  found.sort((a, b) => a.at - b.at || b.end - a.end);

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
