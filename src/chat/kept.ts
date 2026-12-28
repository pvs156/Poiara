/** "Leave Water plants alone", "everything except lunch": the rules a message says must stay, apart from what it orders. Pure. */
import { plainTimes } from "@/intake/clock";
import { readDays, readTime } from "@/intake/when";
import { featuresNamed } from "@/intake/words";
import { wordsOnly } from "@/emoji/text";
import type { Rule } from "@/model/v1/behavior";

export type Kept = {
  /** The message without the words that only say what stays. */
  orders: string;
  /** Rules that must not change. */
  kept: Rule[];
  /** "Stretch is good but make it 5": the kept one that "it" is about, which may change after all. */
  it?: Rule;
  /** It names an exception that fits no rule: ask, before the wrong one goes. */
  unsure?: boolean;
};

const SMALL = new Set("an the to my your our of for and on in at up out take go do".split(" "));
const wordsOf = (s: string): string[] => (s.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((w) => w.length > 2 && !SMALL.has(w));
const stem = (w: string) => w.replace(/(?:ing|es|s)$/, "");
const textOf = (r: Rule): string => r.do.flatMap((a) => (a.kind === "message" ? [a.text] : [])).join(" ");

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/**
 * Does this message stand in the text by itself? A small everyday word, such as "Go", has to be written the same. In an
 * order it stands right after the verb or in quotes: "Hi, remove the clock" is not about a message "Hi".
 */
function stands(text: string, message: string, anywhere: boolean): boolean {
  if (!message) return false;
  const [before, after] = anywhere ? [String.raw`(?<![\p{L}\p{N}])`, String.raw`(?![\p{L}\p{N}])`] : [String.raw`(?:["“]|\b(?:move|change|shift|reschedule|push|switch|update|set|make|remove|delete|cancel|drop|stop|pause|resume|mute|disable|enable|off|on)\s+(?:the\s+|my\s+)?)`, String.raw`(?=["”]|\s*(?:$|[.,;!?])|\s+(?:to|at|by|on|an?|and|reminder|message|one|alert)\b)`];
  return new RegExp(`${before}${escape(message)}${after}`, SMALL.has(message.toLowerCase()) ? "u" : "iu").test(text);
}

/**
 * The rules whose message the text names. A word counts for the rule it fits best: "water plants" names "Water plants" and
 * not "Drink water", and "water plants and lunch" names both of its rules.
 */
export function named(rules: Rule[], text: string, short = false): Rule[] {
  const said = new Set(wordsOf(text).map(stem));
  // "PT", "💧": too short for words of its own, so the whole message has to stand there.
  const found = new Set<Rule>(rules.filter((r) => !wordsOf(textOf(r)).length && stands(text, textOf(r).trim(), short)));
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

const ORDER = String.raw`(?:move|change|shift|reschedule|push|switch|update|set|make|remove|delete|cancel|clear|drop|stop|pause|resume|turn|mute|disable|enable|rename|add|bring|give|put|remind|show)`;
const NO = String.raw`(?:do\s+not|don't|dont|never|without|no\s+need\s+to)`;
const TOUCH = String.raw`(?:chang(?:e|ing)|touch(?:ing)?|mov(?:e|ing)|remov(?:e|ing)|delet(?:e|ing)|edit(?:ing)?|alter(?:ing)?|updat(?:e|ing)|affect(?:ing)?|modify(?:ing)?|shift(?:ing)?|reschedul(?:e|ing)|paus(?:e|ing)|cancel(?:l?ing)?|mess(?:ing)?\s+with)`;
const MOVED = String.raw`(?:change|move|be\s+(?:changed|moved|touched|removed|deleted))`;
const SAME = String.raw`(?:alone|as\s+(?:it|they|that)?\s*(?:is|are|was|were)|as-is|unchanged|untouched|the\s+same|(?:how|where|the\s+way)\s+(?:it|they)\s+(?:is|are|was|were)|in\s+place|be)`;
const NOUN = String.raw`(?:reminders?|messages?|rules?|alerts?|ones?)`;

/** Where one part of a message ends and the next begins. "Leave plants alone change stretch" has no mark between them. */
const BREAK = new RegExp(
  String.raw`((?=\sbut\s)(?<=\b(?:all|everything|everything\s+off|every\s+${NOUN}|all\s+(?:of\s+)?(?:(?:the|my)\s+)?${NOUN}))|[.;!?\n:]+(?=\s|$)|\s+[-–—]+\s+|\s*[()]\s*|,\s*(?:(?:and|but|or|then|while|so)\b)?|\s(?:and|but|or|nor|then|while|so|&)\b|(?<=\balone|\bunchanged|\bas\s+it\s+is|\bthe\s+same)(?=\s+(?:please\s+|then\s+)?${ORDER}\b)|(?=\s(?:except|excluding|besides|apart\s+from|other\s+than|without\s+${TOUCH}|not\s+(?:the\s+|my\s+)?${SIGN})))`,
  "i",
);

const START = String.raw`^\W*(?:(?:and|but|also|then|just|please|so|or|still|to|ok(?:ay)?|actually|i\s+said|let's|you\s+can|(?:can|could|would)\s+you)\b[\s,]*)*`;
const WISH = String.raw`(?:i(?:'d|\s+would)?\s+(?:still\s+)?(?:like|want|need|prefer)\s+(?:you\s+)?to\s+)?`;
const ONLY = new RegExp(String.raw`${START}${WISH}(?:only\s+keep|keep\s+(?:only|just))\s+`, "i");
const LEAVE = new RegExp(String.raw`${START}(?:${WISH}(leave|leaving|keep|keeping|ignore|let)|i\s+still\s+(?:want|need))\s+(?!only\b|just\b|remind|show|say|nagg|tell)`, "i");
const DONT = new RegExp(String.raw`${START}(?:(?:i\s+)?${NO}\s+(?:want\s+(?:you\s+)?to\s+)?${TOUCH}\b|no\s+changes?\s+(?:to|for)\b)|^\W*(?:\w+\s+){0,2}don't\s+want\s+.*\bto\s+${MOVED}\b|\b(?:shouldn't|should\s+not|mustn't|must\s+not|doesn't|does\s+not|won't)\s+${MOVED}\b`, "i");
const STAYS = new RegExp(String.raw`\b(?:(?:should|must|can|has\s+to|have\s+to|needs?\s+to)\s+)?(?:stays?|remains?)\b|\b(?:is|are)\s+(?:fine|good|ok(?:ay)?|perfect|right|great)\b`, "i");
const BUT_NOT = new RegExp(String.raw`^\W*(?:(except(?:\s+for)?|excluding|besides|apart\s+from|other\s+than|but)|not)\s+`, "i");
/** How long a message stays on the screen is not about leaving it alone. */
const HOLD = /\b(?:until|till|on\s+(?:the\s+|its\s+|my\s+)?(?:screen|display)|for\s+(?:a|an|\d+|one|two|five|ten)\b|longer|visible)/i;
const OTHERS = /\b(?:the\s+)?others?(?:\s+(?:ones?|reminders?|messages?|rules?|alerts?))?\b|\bthe\s+rest(?:\s+of\s+(?:them|the\s+\w+))?\b|\b(?:every|any)thing\s+else\b|\banything\s+other\b/i;
/** "The reminders", "any of my messages": all of them, when no name goes with it. */
const REMINDERS = /\b(?:the|my|any|all|these|those|existing)\s+(?:of\s+)?(?:(?:the|my|existing|other)\s+)?(?:reminders?|messages?|rules?|alerts?|schedules?)\b/i;
/** "The reminder", when there is only one. */
const REMINDER = /\b(?:the|my|this|that)\s+(?:reminder|message|rule|alert)\b/i;
/** What else of a design can be kept. */
const DESIGN = /\b(?:it|this|that|colou?rs?|size|name|budget|price|design|looks?|style|shape|body|case|screen|parts?|everything)\b/i;
const HAS_ORDER = new RegExp(String.raw`\b${ORDER}\b`, "i");
const TAKES = /\b(?:remove|delete|clear|cancel|drop|stop|pause|disable|mute|get\s+rid\s+of|(?:turn|switch)\s+(?:\w+\s+){0,4}?off)\b/i;
const ALL = new RegExp(String.raw`\b(?:everything|all(?:\s+of\s+(?:them|it))?|every\s+one|them\s+all)\b(?=\s*(?:$|[.,;!?)])|\s+(?:and|now|please|then|off|to|at)\b|\s+on\b(?!\s+(?:the|my|its|top)\b))`, "i");
const MANY = /\b(?:all|every|everything|reminders|messages|rules|alerts)\b/i;
const PRONOUN = /\b(?:it|that|this|its|the\s+(?:times?|days?|hours?))\b/i;
/** Left alone in so many words: "it" after this is not simply that one. */
const ALONE = /\b(?:alone|untouched|touch\w*|ignore|be)\b/i;
/** "Remind me at 9 pm:" with nothing yet to be reminded of: what follows is the message. */
const REMIND_AT = /\bremind\s+(?:me|us)\b(?!.*\b(?:to|about|of|that)\b)/i;
const SAYS = /\b(?:say|says|read|reads|called|rename)\b/i;
/** What may stand beside a name without saying anything else. */
const FILL = new Set("the my a an and or both also too please one ones reminder reminders message messages rule rules alert alerts there in as going running active exactly that for to of at on i you".split(" "));

type Part = { text: string; mark: string; kept?: Rule[]; others?: boolean; except?: boolean; /** Words that fit more than one of them. */ loose?: boolean; /** "It" may be about this one. */ open?: boolean; /** Named in the words of a new reminder: safe, and its words stay. */ safe?: Rule[] };

export function readKept(message: string, rules: Rule[]): Kept {
  const none: Kept = { orders: message, kept: [] };
  if (!rules.length) return none;
  const { text, open } = sealed(message, rules);
  const pieces = text.split(BREAK);
  // Parts and the marks after them, in turn.
  const parts: Part[] = [];
  for (let i = 0; i < pieces.length; i += 2) parts.push({ text: pieces[i], mark: pieces[i + 1] ?? "" });
  const joined = (xs: Part[]): string => open(xs.map((p) => p.text + p.mark).join(""));

  const timeIn = (s: string) => readTime(readDays(plainTimes(open(s))).rest).moment?.when([]);
  const dayText = (r: Rule): string => (r.when.kind === "at" || r.when.kind === "every" ? r.when.days.join() : "");
  /** The rules a part means: by their words, or else by their own time or days. */
  const meant = (s: string): Rule[] => {
    const by = named(rules, open(s), true);
    if (by.length) return by;
    const when = timeIn(s);
    if (when?.kind === "at") return rules.filter((r) => r.when.kind === "at" && r.when.time === when.time);
    const { days } = readDays(open(s));
    return days ? rules.filter((r) => dayText(r) === days.join()) : [];
  };
  /** No word beside a name, if it has one. */
  const clean = (s: string): boolean => {
    const by = named(rules, open(s), true);
    const own = new Set(by.flatMap((r) => wordsOf(textOf(r)).map(stem)));
    const left = (s.replace(new RegExp(SIGN, "g"), " ").toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? []).filter((w) => !FILL.has(w) && !own.has(stem(w)));
    return !left.length;
  };
  /** Nothing but a name, as in a list or in "keep Water plants". */
  const bare = (s: string): boolean => named(rules, open(s), true).length > 0 && clean(s);
  /** The same beside its own time and days. */
  const cleanTimed = (s: string): boolean => clean(readTime(readDays(plainTimes(s)).rest).rest.replace(/\b(?:at|on)\b/gi, " "));
  let unsure = false;
  let only = false;
  /** "Change nothing except lunch": the one that may change. */
  let free: Rule | undefined;

  parts.forEach((p, i) => {
    if (p.kept) return;
    const just = ONLY.exec(p.text);
    const leave = just ?? LEAVE.exec(p.text);
    const dont = DONT.test(p.text);
    const not = BUT_NOT.exec(p.text);
    const stays = !leave && !dont && !HAS_ORDER.test(p.text) && STAYS.test(p.text);
    if (!(leave || dont || not || stays) || HOLD.test(p.text)) return;
    let k = i;
    while (k > 0 && !/[.;!?\n]/.test(parts[k - 1].mark)) k--;
    const before = parts.slice(k, i);
    // The words of a new reminder are no order.
    if (not && !not[1] && before.some((x) => SAYS.test(x.text))) return;
    const said = leave ? p.text.slice(leave[0].length) : not ? p.text.slice(not[0].length) : p.text;
    if (not && !dont && HAS_ORDER.test(said)) return;
    const same = new RegExp(String.raw`\b${SAME}\b`, "i").test(said);
    // "Let it beep", "ignore the noise": only "let … be".
    if (leave && /^let$/i.test(leave[1] ?? "") && !same) return;
    const others = OTHERS.test(said);
    const byName = named(rules, open(said), true);
    if (before.some((x) => REMIND_AT.test(x.text))) return void (p.safe = byName);
    // "Not noon" is the time it had; "except the 7 am one" is a rule.
    const sole = rules.length === 1 && !byName.length && !others && REMINDER.test(said);
    const list = sole ? rules : others ? [] : !byName.length && (not || !same) && !new RegExp(String.raw`\b${NOUN}\b`, "i").test(said) ? [] : meant(said);
    const prior = parts[i - 1];
    if (not?.[1] && list.length === 1 && prior && !prior.kept?.length && /\b(?:any|every)thing\b|\b(?:any|all|the|my)\b.*\breminders?\b/i.test(prior.text) && (DONT.test(prior.text) || (LEAVE.test(prior.text) && new RegExp(String.raw`\b${SAME}\b`, "i").test(prior.text)))) {
      [prior.kept, prior.others, p.kept, free] = [rules.filter((r) => r !== list[0]), false, [], list[0]];
      return;
    }
    if (!list.length && !others) {
      if (!not && REMINDERS.test(said)) {
        // "Don't change the reminders": all, or all but the one that is named elsewhere.
        [p.others, p.kept] = [true, []];
        return;
      }
      // "Water plants is there already, leave it alone": what stands before says which.
      const last = parts[i - 1];
      if (last && !last.kept && PRONOUN.test(said) && same && bare(last.text)) [last.kept, p.kept] = [named(rules, open(last.text), true), []];
      // "Delete all reminders except the morning ones": better to ask than to delete those too.
      else if ((leave ? !DESIGN.test(said) : not?.[1]) && !featuresNamed(said).length && !readDays(open(said)).days && /\b(?:reminders|messages|alerts|rules)\b/i.test(joined(parts.slice(0, i))) && TAKES.test(joined(parts.slice(0, i)))) unsure = true;
      else if ((not?.[1] || leave) && TAKES.test(joined(parts.slice(0, i))) && MANY.test(joined(parts.slice(0, i))) && (not ? /\b(?:ones?|reminders?|messages?)\b/i.test(said) : new RegExp(String.raw`\b${NOUN}\b`, "i").test(said))) unsure = true;
      return;
    }
    // "Only keep lunch on weekdays": the others go, or its days?
    if (just && (same || timeIn(said) || readDays(open(said)).days)) return void (unsure = true);
    if (leave || stays) {
      const when = timeIn(said);
      const { days } = readDays(open(said));
      // "Keep it at 5" when it is at 4:30 is a change, and so is "keep it on Mondays".
      if (when?.kind === "at" && !list.some((r) => r.when.kind === "at" && r.when.time === when.time)) return;
      if (days && list.length && !list.some((r) => dayText(r) === days.join())) return;
      // "Keep the cat face" is about the face.
      if (leave && !same && !others && !cleanTimed(open(said)) && !cleanTimed(said)) return;
    }
    p.kept = list;
    p.others = others;
    p.except = !!not;
    p.loose = list.length > 1 && !new RegExp(SIGN).test(said);
    p.open = !not && !just && (!ALONE.test(p.text) || /\b(?:days?|times?|hours?)\b/i.test(said));
    if (just) only = true;
    if (not) {
      // "Not water plants, to 5 pm": what comes after the name belongs to the order.
      const tail = new RegExp(String.raw`^(?:(?:the|my)\s+)?${SIGN}(?:\s+(?:one|reminder|message|alert))?(\s+(?:to|at|by|an?\s+hour|\d|on)\b.*)$`, "i").exec(said);
      if (tail) p.mark = `${tail[1]}${p.mark}`;
    }
    if (others) return;
    // The rest of a list: "leave lunch and water plants alone", "lunch and water plants stay".
    const listed = (x: Part): boolean => !x.kept && (bare(x.text) || (!!leave && new RegExp(String.raw`\s${SAME}\W*$`, "i").test(x.text) && bare(x.text.replace(new RegExp(String.raw`\s${SAME}\W*$`, "i"), ""))));
    // "Delete all but not lunch, stretch" is a list; "not water plants, stretch" is a choice.
    const sofar = joined(parts.slice(0, i));
    const choice = !!not && !not[1] && !(TAKES.test(sofar) && MANY.test(sofar));
    for (let j = i + 1; j < parts.length && (choice ? /^\s*(?:and|or|nor|&)/i : /^\s*(?:,|and|or|nor|&)/i).test(parts[j - 1].mark) && !BUT_NOT.test(parts[j].text) && listed(parts[j]); j++) parts[j].kept = named(rules, open(parts[j].text), true);
    if (stays) for (let j = i - 1; j >= 0 && /^\s*(?:,|and|or|&)/i.test(parts[j].mark) && listed(parts[j]); j--) parts[j].kept = named(rules, open(parts[j].text), true);
  });
  if (unsure) return { ...none, unsure };

  const order = joined(parts.filter((p) => !p.kept));
  // "Move drink water, leave the water one alone": the one that is ordered isn't the one that stays.
  const ordered = named(rules, order);
  for (const p of parts) if (p.loose && p.kept!.some((r) => !ordered.includes(r))) p.kept = p.kept!.filter((r) => !ordered.includes(r));
  // "Leave the rest alone" is about the reminders once another one is named; "make it blue, change nothing else" isn't.
  const spared = parts.flatMap((p) => p.kept ?? []);
  const target = meant(order).filter((r) => !spared.includes(r));
  for (const p of parts.filter((x) => x.others)) {
    if (target.length) p.kept = rules.filter((r) => !target.includes(r));
    else if (REMINDERS.test(p.text)) p.kept = rules;
    else p.kept = rules.length === 1 || spared.length ? [] : undefined;
  }
  const said = parts.filter((p) => p.kept);
  const kept = rules.filter((r) => said.some((p) => p.kept!.includes(r)) || parts.some((p) => p.safe?.includes(r)));
  if (!said.length) return { ...none, kept };
  let orders = open(parts.map((p) => (p.kept ? (p.except ? p.mark : /[.;!?\n]/.test(p.mark) ? p.mark : " ") : p.text + p.mark)).join(""))
    .replace(/\s+/g, " ").replace(/^[\s.,;:!?)–—-]+/, "").replace(/(?:[\s,;(–—-]|\b(?:and|but|or|while|so|then)\b)+(?=[.!?]|$)/gi, "").replace(/^(?:(?:and|but|then|so)\s+)+/i, "").trim();
  if (!/[\p{L}\p{N}]/u.test(orders)) orders = "";
  if (kept.length) {
    // "Remove everything except lunch", "keep lunch and delete the rest": all the reminders that are not kept.
    if (only && !orders) orders = "remove all the reminders";
    else if (TAKES.test(orders)) orders = orders.replace(/\b(?:the\s+others|the\s+other\s+(?:ones|reminders|messages)|others|the\s+rest(?:\s+of\s+(?:them|(?:the|my)\s+(?:reminders|messages|rules|alerts)))?|everything\s+else)\b(?!\s+of\b)/i, "all the reminders").replace(ALL, "all the reminders");
    orders = orders.replace(/\bthe\s+other\s+(?:one|reminder|message|rule|alert)\b|\bthe\s+other\b(?!\s+\w+\s+reminder)/i, "the reminder");
  }
  // "Stretch is good but make it 5, and move lunch to 1": two at once, and "it" comes first.
  const next = named(rules, orders).flatMap((r) => wordsOf(textOf(r)).map((w) => orders.toLowerCase().indexOf(w))).filter((x) => x >= 0);
  const lead = next.length ? orders.slice(0, Math.min(...next)) : "";
  if (kept.length && parts.some((p) => p.kept?.length && p.open) && PRONOUN.test(lead) && (timeIn(lead) || readDays(lead).days)) return { ...none, unsure: true };
  if (free) return { orders, kept, ...(named(rules, orders).length ? {} : { it: free }) };
  return { orders, kept, ...itOf(parts, kept, orders, rules) };
}

/** The one kept rule that the order after it goes on about: "Stretch is good but make it 5", "keep stretch, but only on Tuesdays". */
function itOf(parts: Part[], kept: Rule[], orders: string, rules: Rule[]): { it?: Rule } {
  const said = parts.filter((p) => p.kept?.length);
  if (kept.length !== 1 || !said.every((p) => p.open && !p.others) || named(rules, orders).length || new RegExp(String.raw`\b(?:${NOUN}|all|both)\b`, "i").test(orders)) return {};
  if (!parts.slice(parts.indexOf(said[0]) + 1).some((p) => !p.kept && /[\p{L}\p{N}]/u.test(p.text))) return {};
  // "Remove the face, it is ugly" and "stop it from beeping" are about a part.
  if ((TAKES.test(orders) || /\bturn\b/i.test(orders)) && (featuresNamed(orders).length || !new RegExp(String.raw`\b(?:${ORDER}|get\s+rid\s+of)\s+(?:it|that|this)\b(?!\s+from\b)`, "i").test(orders))) return {};
  // Only a time or days: "at 5 pm", "only on Mondays".
  const left = readTime(readDays(plainTimes(orders)).rest).rest.replace(/\b(?:half\s+an|an?|\d+|\w+)\s+(?:hours?|minutes?|mins?)\s+(?:earlier|sooner|later)\b/gi, "").replace(/\b(?:only|just|at|on|to|please|instead)\b|[^\p{L}\p{N}]+/giu, "");
  return PRONOUN.test(orders) || !left ? { it: kept[0] } : {};
}
