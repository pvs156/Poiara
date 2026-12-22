/**
 * What the sentence already says about the builder: budget, Wi-Fi, printer, soldering, experience, tools, parts.
 * Pure. Only plain statements count; anything doubtful is left for the question. `rest` is the sentence without them,
 * so "no Wi-Fi at my desk" is never read as a feature request.
 */
import type { Intake } from "@/model/v1/intake";

export const ANSWER_KEYS = ["budgetUsd", "skill", "tools", "ownsParts", "printerAccess", "wifi", "canSolder"] as const;
export type AnswerKey = (typeof ANSWER_KEYS)[number];
export type Answers = Pick<Intake, AnswerKey>;

const PLACE = String.raw`(?:\s+(?:at|in|on|near|by|around)\s+(?:my|the|our)\s+\w+|\s+there|\s+here)?`;
const NUM = String.raw`(\d[\d,]*(?:\.\d+)?)`;
const CEILING = String.raw`(?:(?:for|costs?|costing|spend(?:ing)?|with|and)\s+)*(?:(?:a|my|the)\s+)?(?:budget(?:\s+(?:is|of))?:?|under|below|less than|at most|up to|max(?:imum)?(?:\s+of)?|no more than|within|around|about|for|spend(?:ing)?|costs?|costing)`;
const RANGE = String.raw`(?:\$?\s?\d[\d,]*(?:\.\d+)?\s?(?:-|–|to)\s?)?`;

/** A range counts as its upper end. */
const BUDGET: RegExp[] = [
  new RegExp(String.raw`\b${CEILING}\s+\$\s?\d[\d,]*(?:\.\d+)?\s?(?:-|–|to)\s?\$?\s?${NUM}`, "i"),
  new RegExp(String.raw`\b${CEILING}\s+${RANGE}\$\s?${NUM}(?:\s+(?:budget|max|or less|or under|tops))?`, "i"),
  new RegExp(String.raw`\b${CEILING}\s+${RANGE}${NUM}\s?(?:dollars|usd|bucks)\b`, "i"),
  new RegExp(String.raw`\b(?:(?:my|a|the)\s+)?budget(?:\s+(?:is|of|to))?:?\s+(?:(?:around|about|under|only|just)\s+)?${RANGE}${NUM}(?!\s*(?:%|mm|cm|[£€₹¥]|euros?|pounds?|rupees|gbp|eur|inr))\b`, "i"),
  new RegExp(String.raw`${RANGE}\$\s?${NUM}\s+(?:budget|max|or less|or under|tops)\b`, "i"),
];
/** A limit we can't use (another currency, or a floor): taken out of the sentence, not answered. */
const OTHER_MONEY = [new RegExp(String.raw`\b${CEILING}\s+[£€₹¥]\s?${NUM}`, "i"), new RegExp(String.raw`\b(?:over|more than|at least)\s+[$£€₹¥]\s?${NUM}`, "i")];

type Rule = { [K in AnswerKey]: { key: K; value: NonNullable<Answers[K]>; re: RegExp } }[AnswerKey];
const NET = String.raw`(?:wi-?fi|internet)(?:\s+(?:connection|access))?`;
const HAVE = String.raw`(?:i|we)(?:\s+already)?(?:\s+have|'ve\s+got|\s+own|\s+got)`;
const HAVENT = String.raw`(?:i|we)\s+(?:don't|do not|haven't|have not)\s+(?:have|own|got)|(?:i|we)\s+have\s+no|without|no`;
const BE = String.raw`(?:(?:i'm|i am|we're)\s+)?(?:(?:a|an|the|my|total|complete|absolute)\s+)*`;

/** "that works", "which still runs": the verb goes with the answer, or it would be left behind as a request of its own. */
const RUNS = String.raw`(?:(?:that|which)\s+)?(?:(?:can|could|will|would|should|still|also|just|fully|completely)\s+)*(?:works?|working|runs?|running)\s+`;

/** In order: the first rule that matches answers its key, so a "no" is tried before the "yes" it contains. */
const RULES: Rule[] = [
  { key: "wifi", value: "no", re: new RegExp(String.raw`\b(?:${RUNS}(?:with\s+)?|there(?:'s| is)\s+)?(?:${HAVENT})\s+(?:any\s+|a\s+)?${NET}${PLACE}`, "i") },
  { key: "wifi", value: "no", re: new RegExp(String.raw`\b(?:${RUNS})?(?:(?:fully|completely)\s+)?offline\b`, "i") },
  { key: "wifi", value: "no", re: new RegExp(String.raw`\b(?:(?:it|that|which)\s+)?(?:doesn't|does not|don't|shouldn't|must not|mustn't)\s+(?:need|use|require|want)\s+(?:any\s+|a\s+)?${NET}`, "i") },
  { key: "wifi", value: "restricted", re: new RegExp(String.raw`\b(?:(?:for|on|with|using|over)\s+)?(?:(?:my|the|our)\s+)?(?:office|school|work|university|college|campus|hotel|guest|corporate|company|dorm)\s+${NET}`, "i") },
  { key: "wifi", value: "yes", re: new RegExp(String.raw`\b(?:${HAVE}|there(?:'s| is)|with)\s+(?:good\s+|fast\s+|home\s+)?${NET}${PLACE}`, "i") },
  { key: "printerAccess", value: "service", re: /\b(?:i'll\s+|i will\s+)?(?:(?:use|using|order from|with|through)\s+)?(?:a\s+)?(?:3d[- ])?print(?:ing)?\s+service\b/i },
  { key: "printerAccess", value: "none", re: new RegExp(String.raw`\b(?:${HAVENT})\s+(?:a\s+|any\s+|access to a\s+)?(?:3d[- ]?)?printer\b`, "i") },
  { key: "printerAccess", value: "own", re: new RegExp(String.raw`\b(?:${HAVE}\s+(?:a\s+|an\s+|my own\s+)?|(?:on|with|using)\s+my\s+(?:own\s+)?)(?:3d[- ]?)?printer\b`, "i") },
  { key: "canSolder", value: "no", re: /\b(?:(?:i|we)\s+)?(?:can't|cannot|can not|don't|do not|never|no|without|not)\s+(?:know how to\s+|want to\s+|able to\s+|any\s+)?solder(?:ing|ed)?\b/i },
  { key: "canSolder", value: "yes", re: /\b(?:i|we)\s+(?:can|know how to|like to|love to)\s+solder(?:ing)?\b/i },
  { key: "skill", value: "new", re: new RegExp(String.raw`\b${BE}(?:beginner|newbie|novice|first[- ]timer)(?:[- ]friendly)?\b|\b(?:i'm|i am)\s+(?:completely\s+|totally\s+)?new to (?:this|electronics|making)\b|\b(?:it's\s+|this is\s+)?my first (?:build|project|robot|bot)\b|\b(?:i've|i have)\s+never (?:built|made) (?:one|anything|a robot|a bot)(?:\s+before)?\b`, "i") },
  { key: "skill", value: "confident", re: /\b(?:i'm|i am)\s+(?:an?\s+|very\s+)?(?:experienced|expert)(?:\s+(?:maker|builder))?\b|\b(?:i've|i have)\s+built\s+(?:many|lots|several|plenty)(?:\s+of\s+\w+)?\b/i },
  { key: "ownsParts", value: "no", re: new RegExp(String.raw`\b(?:${HAVENT})\s+(?:any\s+)?(?:parts|components|electronics)\b`, "i") },
  { key: "ownsParts", value: "yes", re: new RegExp(String.raw`\b${HAVE}\s+(?:some\s+|the\s+|most\s+|a few\s+|an?\s+)?(?:of the\s+)?(?:parts|components|electronics|esp32(?:[- ]?s3)?(?:\s+board)?)\b`, "i") },
  { key: "tools", value: [], re: new RegExp(String.raw`\b(?:${HAVENT})\s+(?:any\s+)?tools\b`, "i") },
];

/** "Remind me about $500 rent": the amount is what to be reminded of. */
const inReminder = (s: string, m: RegExpMatchArray): boolean => /\bremind\w*(?:\s+\w+){0,2}\s*$/i.test(s.slice(0, m.index)) && /^(?:about|for)\b/i.test(m[0]);

const cut = (s: string, m: RegExpMatchArray): string => `${s.slice(0, m.index)} , ${s.slice(m.index! + m[0].length)}`;

export function statedAnswers(sentence: string): { answers: Answers; rest: string } {
  const answers: Answers = {};
  let rest = sentence;
  for (const re of BUDGET) {
    const m = rest.match(re);
    if (!m || inReminder(rest, m)) continue;
    const usd = Number(m[1].replace(/,/g, ""));
    if (answers.budgetUsd === undefined && Number.isFinite(usd) && usd > 0) answers.budgetUsd = usd;
    rest = cut(rest, m);
  }
  for (const re of OTHER_MONEY) {
    const m = rest.match(re);
    if (m) rest = cut(rest, m);
  }
  for (const r of RULES) {
    const m = rest.match(r.re);
    if (!m) continue;
    if (answers[r.key] === undefined) Object.assign(answers, { [r.key]: Array.isArray(r.value) ? [...r.value] : r.value });
    rest = cut(rest, m);
  }
  return { answers, rest };
}
