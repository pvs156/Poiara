/** "Leave Water plants alone", "everything except lunch": the rules a message says must stay, apart from what it orders. Pure. */
import { plainTimes } from "@/intake/clock";
import { readDays, readTime } from "@/intake/when";
import { wordsOnly } from "@/emoji/text";
import type { Rule } from "@/model/v1/behavior";

export type Kept = { /** The message without the words that only say what stays. */ orders: string; /** Rules that must not change. */ kept: Rule[] };

const SMALL = new Set("an the to my your our of for and on in at up out take go do".split(" "));
const wordsOf = (s: string): string[] => (s.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((w) => w.length > 2 && !SMALL.has(w));
const stem = (w: string) => w.replace(/(?:ing|es|s)$/, "");
const textOf = (r: Rule): string => r.do.flatMap((a) => (a.kind === "message" ? [a.text] : [])).join(" ");

/**
 * The rules whose message the text names. A word counts for the rule it fits best: "water plants" names "Water plants" and
 * not "Drink water", and "water plants and lunch" names both of its rules.
 */
export function named(rules: Rule[], text: string): Rule[] {
  const said = new Set(wordsOf(text).map(stem));
  const found = new Set<Rule>();
  for (;;) {
    const scored = rules.filter((r) => !found.has(r)).map((r) => ({ r, hits: [...new Set(wordsOf(textOf(r)).map(stem))].filter((w) => said.has(w)) })).filter((x) => x.hits.length);
    if (!scored.length) return rules.filter((r) => found.has(r));
    const best = Math.max(...scored.map((x) => x.hits.length));
    for (const { r, hits } of scored.filter((x) => x.hits.length === best)) {
      found.add(r);
      hits.forEach((w) => said.delete(w));
    }
  }
}

// A rule's own message and quoted words stand as one sign each, so that no word in them reads as an order.
const [OPEN, SHUT] = ["\uE000", "\uE001"];
const SIGN = `${OPEN}\\d+${SHUT}`;
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
function sealed(message: string, rules: Rule[]): { text: string; open: (s: string) => string } {
  const held: string[] = [];
  const hold = (s: string) => `${OPEN}${held.push(s) - 1}${SHUT}`;
  let text = message.replace(/[‘’]/g, "'");
  const names = rules.map((r) => wordsOnly(textOf(r)).replace(/[‘’]/g, "'").match(/[\p{L}\p{N}']+/gu) ?? []).filter((w) => w.length).sort((a, b) => b.join(" ").length - a.join(" ").length);
  text = text.replace(/["“][^"“”]+["”]/g, hold);
  for (const w of names) text = text.replace(new RegExp(String.raw`(?<![\p{L}\p{N}${OPEN}])${w.map(escape).join(String.raw`[^\p{L}\p{N}${OPEN}${SHUT}.;!?]+`)}(?![\p{L}\p{N}${SHUT}])`, "giu"), hold);
  const open = (s: string): string => s.replace(new RegExp(SIGN, "g"), (x) => held[Number(x.slice(1, -1))]);
  return { text, open };
}

const ORDER = String.raw`(?:move|change|shift|reschedule|push|switch|update|set|make|remove|delete|cancel|drop|pause|resume|turn|mute|disable|enable|rename|add|bring|give|put|remind|show)`;
const NO = String.raw`(?:do\s+not|don't|dont|never|please\s+don't|without|no\s+need\s+to)`;
const TOUCH = String.raw`(?:chang(?:e|ing)|touch(?:ing)?|mov(?:e|ing)|remov(?:e|ing)|delet(?:e|ing)|edit(?:ing)?|alter(?:ing)?|updat(?:e|ing)|affect(?:ing)?|modify(?:ing)?|shift(?:ing)?|reschedul(?:e|ing)|paus(?:e|ing)|cancel(?:l?ing)?|mess(?:ing)?\s+with)`;
const SAME = String.raw`(?:alone|as\s+(?:it|they|that)?\s*(?:is|are|was|were)|as-is|unchanged|untouched|the\s+same|(?:how|where|the\s+way)\s+(?:it|they)\s+(?:is|are|was|were)|in\s+place|be)`;

/** Where one part of a message ends and the next begins. "Leave plants alone change stretch" has no mark between them. */
const BREAK = new RegExp(
  String.raw`([.;!?\n:]+(?=\s|$)|,\s*(?:(?:and|but|or|then|while|so)\b)?|\s(?:and|but|or|nor|then|while|so|&)\b|(?<=\balone|\bunchanged|\bas\s+it\s+is|\bthe\s+same)(?=\s+(?:please\s+|then\s+)?${ORDER}\b)|(?=\s(?:except|excluding|besides|apart\s+from|other\s+than|without\s+${TOUCH}|not\s+(?:the\s+|my\s+)?${SIGN})))`,
  "i",
);

const START = String.raw`^\W*(?:(?:and|but|also|then|just|please|so|or|still|to|you\s+can|can\s+you|could\s+you)\s+)*`;
const LEAVE = new RegExp(String.raw`${START}(leave|keep)\s+(?!only\b|just\b|remind|show|say|nagg|tell)`, "i");
const DONT = new RegExp(String.raw`${START}(?:i\s+)?${NO}\s+(?:want\s+(?:you\s+)?to\s+)?${TOUCH}\b`, "i");
const WANT_NOT = new RegExp(String.raw`^\W*(?:\w+\s+){0,2}don't\s+want\s+.*\bto\s+(?:change|move|be\s+(?:changed|moved|touched|removed))\b`, "i");
const STAYS = new RegExp(String.raw`\b(?:(?:should|must|can|has\s+to|have\s+to|needs?\s+to)\s+)?(?:stays?|remains?)\b|\b(?:is|are)\s+(?:fine|good|ok(?:ay)?|perfect|right|great)\b|\b(?:shouldn't|should\s+not|mustn't|must\s+not)\s+(?:change|move|be\s+(?:changed|moved|touched|removed))\b`, "i");
const BUT_NOT = new RegExp(String.raw`^\W*(?:except(?:\s+for)?|excluding|besides|apart\s+from|other\s+than|not)\s+`, "i");
/** How long a message stays on the screen is not about leaving it alone. */
const HOLD = /\b(?:until|till|on\s+(?:the\s+|its\s+|my\s+)?(?:screen|display)|for\s+(?:a|an|\d+|one|two|five|ten)\b|longer|visible)/i;
const OTHERS = /\b(?:(?:the\s+)?others?(?:\s+(?:one|ones|reminders?|messages?|rules?|alerts?))?|the\s+rest|(?:every|any)thing\s+else|anything\s+other)\b/i;
const HAS_ORDER = new RegExp(String.raw`\b${ORDER}\b`, "i");
const ALL = /\b(?:everything|all(?:\s+of\s+(?:them|it))?|every\s+one|them\s+all)\b(?!\s+(?:the|my|reminders?|messages?|rules?|alerts?))/i;
const PRONOUN = /\b(?:it|that|this)\b/i;

export function readKept(message: string, rules: Rule[]): Kept {
  const none: Kept = { orders: message, kept: [] };
  if (!rules.length) return none;
  const { text, open } = sealed(message, rules);
  const pieces = text.split(BREAK).filter((x) => x !== undefined);
  // Parts and the marks after them, in turn.
  const parts: { text: string; mark: string; kept?: Rule[]; others?: boolean; soft?: boolean; except?: boolean }[] = [];
  for (let i = 0; i < pieces.length; i += 2) parts.push({ text: pieces[i], mark: pieces[i + 1] ?? "" });

  const timeIn = (s: string) => readTime(readDays(plainTimes(open(s))).rest).moment?.when([]);
  /** The rules a part means: by their words, or else by their own time or days. */
  const meant = (s: string): Rule[] => {
    const by = named(rules, open(s));
    if (by.length) return by;
    const when = timeIn(s);
    if (when?.kind === "at") return rules.filter((r) => r.when.kind === "at" && r.when.time === when.time);
    const { days } = readDays(open(s));
    return days ? rules.filter((r) => r.when.kind === "at" && r.when.days.join() === days.join()) : [];
  };
  /** Only a name, as in a list: no order, no time. */
  const bare = (s: string): boolean => !HAS_ORDER.test(s) && !timeIn(s) && named(rules, open(s)).length > 0;

  parts.forEach((p, i) => {
    if (p.kept) return;
    const leave = LEAVE.exec(p.text);
    const dont = DONT.test(p.text) || WANT_NOT.test(p.text);
    const not = BUT_NOT.exec(p.text);
    const stays = !leave && !HAS_ORDER.test(p.text) && STAYS.test(p.text);
    if (!(leave || dont || not || stays) || HOLD.test(p.text)) return;
    const said = leave ? p.text.slice(leave[0].length) : not ? p.text.slice(not[0].length) : p.text;
    const others = OTHERS.test(said);
    const list = others ? [] : meant(said);
    if (!list.length && !others) {
      // "Water plants is there already, leave it alone": what stands before says which.
      const before = parts[i - 1];
      if (!before || !PRONOUN.test(said) || !new RegExp(SAME, "i").test(said) || !bare(before.text)) return;
      [before.kept, p.kept] = [named(rules, open(before.text)), []];
      return;
    }
    const when = leave || stays ? timeIn(said) : undefined;
    // "Keep it at 5" when it is at 4:30 is a change.
    if (when?.kind === "at" && !list.some((r) => r.when.kind === "at" && r.when.time === when.time)) return;
    p.kept = list;
    p.others = others;
    p.except = !!not;
    p.soft = leave?.[1].toLowerCase() === "keep" && !new RegExp(String.raw`\b${SAME}\b`, "i").test(said) && !when;
    if (not) {
      // "Not water plants, to 5 pm": what comes after the name belongs to the order.
      const tail = new RegExp(String.raw`^(?:(?:the|my)\s+)?${SIGN}(?:\s+(?:one|reminder|message|alert))?(\s+(?:to|at|by|an?\s+hour|\d|on)\b.*)$`, "i").exec(said);
      if (tail) p.mark = `${tail[1]}${p.mark}`;
    }
    if (others) return;
    // The rest of a list: "leave lunch and water plants alone", "lunch and water plants stay".
    for (let j = i + 1; j < parts.length && /^\s*(?:,|and|or|nor|&)/i.test(parts[j - 1].mark) && bare(parts[j].text) && !STAYS.test(parts[j].text) && !LEAVE.test(parts[j].text) && !BUT_NOT.test(parts[j].text); j++) parts[j].kept = named(rules, open(parts[j].text));
    if (stays) for (let j = i - 1; j >= 0 && !parts[j].kept && /^\s*(?:,|and|or|&)/i.test(parts[j].mark) && bare(parts[j].text); j--) parts[j].kept = named(rules, open(parts[j].text));
  });

  const rest = () => open(parts.filter((p) => !p.kept).map((p) => p.text + p.mark).join(""));
  // "Keep the stretch reminder but move it to 5": the one that is kept is the one that moves.
  const soft = parts.filter((p) => p.soft);
  if (soft.length && PRONOUN.test(rest()) && !named(rules, rest()).length && parts.every((p) => !p.kept || p.soft)) return none;
  // "Leave the rest alone" is about the reminders once another one is named; "make it blue, change nothing else" isn't.
  const others = parts.filter((p) => p.others);
  if (others.length) {
    others.forEach((p) => (p.kept = undefined));
    const order = open(parts.filter((p) => !p.kept && !p.others).map((p) => p.text + p.mark).join(""));
    const spared = parts.flatMap((p) => p.kept ?? []);
    const one = meant(order).filter((r) => !spared.includes(r));
    const about = one.length > 0 || rules.length === 1;
    if (about) others.forEach((p) => (p.kept = one.length ? rules.filter((r) => !one.includes(r)) : []));
  }
  const said = parts.filter((p) => p.kept);
  if (!said.length) return none;
  const kept = rules.filter((r) => said.some((p) => p.kept!.includes(r)));
  const tail = parts.map((p) => (p.kept ? (p.except ? p.mark : /[.;!?\n]/.test(p.mark) ? p.mark : " ") : p.text + p.mark)).join("");
  let orders = open(tail).replace(/\s+/g, " ").replace(/^[\s.,;:!?]+/, "").replace(/(?:[\s,;]|\b(?:and|but|or|while|so|then)\b)+(?=[.!?]|$)/gi, "").replace(/^(?:and|but|then|so)\s+/i, "").replace(/\s*[.;]\s*(?=[.;])/g, "").trim();
  // "Remove everything except lunch" is about the reminders.
  if (said.some((p) => p.except)) orders = orders.replace(ALL, "all the reminders");
  if (!/[\p{L}\p{N}]/u.test(orders)) orders = "";
  return { orders, kept };
}
