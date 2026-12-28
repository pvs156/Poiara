/**
 * What a message changes: what a planner proposed (Claude or the rules), with everything the words themselves say put
 * back in. A planner may add to a request but can't lose an exclusion, a time or a printer from it, nor lift one. Pure.
 */
import { mapPromptRules } from "@/ai/mapPrompt";
import { resolveFeatures, ruledOutBy } from "@/derive/resolve";
import { briefEdits, readBrief, scheduleNeeds, wantedFeatures, type SaidBrief } from "@/intake/brief";
import { readMessage } from "@/intake/message";
import { asksForName } from "@/intake/name";
import { readQuiet } from "@/intake/quiet";
import { cutText, emojiFor, emojiFromWords, splitEmoji, unknownEmoji, wordsOnly } from "@/emoji/text";
import { fixSpelling, notEnglish } from "@/intake/spelling";
import { dropDenied, featuresNamed } from "@/intake/words";
import type { FeatureId, StyleId } from "@/model/ids";
import { colourName, hexIn, plasticsIn } from "@/model/plastics";
import type { ProjectDoc } from "@/model/project";
import type { Rule } from "@/model/v1/behavior";
import { hour12, messageOf, sayRule, sayWhen } from "@/behavior/say";
import { exclusionsOf, type ExclusionId } from "@/model/v1/brief";
import { changedRule, everyDay, known, saidTimes, schedulesFrom, settled } from "./aiRules";
import { SIZE_PARAMS, type Edit } from "./edits";
import { readKept, type Kept } from "./kept";
import { askWhichRule, changeIn, changesRule } from "./ruleChange";

export type Plan = {
  edits: Edit[];
  brief: SaidBrief;
  /** Set when nothing may change: a rule is meant and more than one fits, or it only says what stays. Say this. */
  which?: string;
  /** Asked for by name, and on already: said, so no part of a message goes without an answer. */
  already?: FeatureId[];
  /** What else the reply should say about how the message was taken. */
  notes?: string[];
};

type Of<K extends Edit["kind"]> = Extract<Edit, { kind: K }>;
const ofKind = <K extends Edit["kind"]>(edits: Edit[], kind: K): Of<K>[] => edits.filter((e): e is Of<K> => e.kind === kind);
const none = (b: SaidBrief): SaidBrief => ({ ...b, exclude: [], allow: [], schedules: [], untimed: [], quiet: null, name: null, printer: null, answers: {}, untilDismissed: false });

/** The words that name a feature, apart from what is ruled out and what is scheduled. */
const asked = (b: SaidBrief): FeatureId[] => featuresNamed(dropDenied(b.rest));
/** The words that ask for the Rounded cube. */
const NAMES_CUBE = /\b(?:cube|rounded|classic)\b/i;
/** Was `read` only a default, over a body that was picked before the first message? */
export const keepsBody = (message: string, doc: ProjectDoc, read: StyleId): boolean => read === "rounded-cube" && doc.shell.styleId !== read && !NAMES_CUBE.test(message);
/** "“Water plants” stays at 8 AM, on Saturday.": what a person said to leave alone, and was. */
/** Is the rest of the message about the robot itself, or a new reminder? Then there is more to do than leave some alone. */
const aboutDesign = (orders: string, planned: Edit[]): boolean =>
  readBrief(orders).schedules.length > 0 || featuresNamed(orders).length > 0 || planned.some((e) => e.kind === "set_body" || e.kind === "set_color" || e.kind === "set_size");
const staysText = (kept: Rule[]): string => kept.map((r) => `${sayRule(r)} stays ${r.on ? "" : "off, "}${sayWhen(r.when)}.`).join(" ");
/** Any word a time could be told with. */
const TIMED = /\d|\b(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|half|quarter|noon|midday|midnight|mornings?|afternoons?|evenings?|nights?|lunch|dinner|breakfast|bed(?:time)?|hours?|hourly|minutes?|daily|weekly|week(?:day|end)?s?|(?:mon|tues|wednes|thurs|fri|satur|sun)days?|every|o'?clock)\b/i;
/** "Don't remove the buzzer." */
const KEEP = /\b(?:don't|do\s+not|never)\s+(?:remove|delete|drop|lose|disable|take|turn\s+off|get\s+rid)\b/i;
const AGREES = /^\W*(?:yes|yeah|yep|yup|sure|ok(?:ay)?|please|do\s+(?:it|that|so)|go\s+(?:ahead|for\s+it)|sounds\s+good|perfect|great|exactly|correct|right|the\s+(?:first|second|third|last)|both|that\s+one)\b/i;
/** Words about what the bot does by itself. A planner's rule for "make it blue" is an invention. */
const ABOUT_RULES = /\b(?:remind\w*|alert\w*|messages?|rules?|schedule\w*|show\w*|says?|display\w*|when|whenever|press\w*|tap\w*|alarm\w*|notif\w*|tell\w*|wak\w*|nudg\w*|prompt\w*|greet\w*|emojis?|starts?|startup|dismiss\w*|cancel\w*)\b/i;
/** Kinds of noise. The word rules read these well: a model's extra one is more than was asked for. */
const NOISE: ExclusionId[] = ["sound", "buzzer", "voice"];
const TALK = /\b(?:voice|talk|speak|spoken|listen|hear|mic|microphone|record|eavesdrop|privacy)\w*/i;
/** "Nothing that listens to me" names a feature to refuse it. */
const NEGATES = /\b(?:no|not|nothing|never|without|nor|none|\w+n['’]t)\b/i;
/** Words about noise that rule nothing out by themselves. */
const HUSH = /\b(?:bab(?:y|ies)|sleep\w*|asleep|nois\w*|loud\w*|wak\w*|disturb\w*|hear\w*|listen\w*|talk\w*|speak\w*|voice|sounds?|beep\w*)\b/i;
const QUIET = /\b(?:silent(?:ly)?|quiet(?:ly)?|mute)\b/i;
/** Words that ask for a part a model likes to add by itself: each brings a price, wires and something people may not want. */
const FOR: Partial<Record<FeatureId, RegExp>> = {
  voice: /\b(?:voice|listen\w*|talk\s+(?:to|with)|ask|asks|command\w*|answer\w*|hear\w*|mic\w*|assistant|alexa|siri|tell\s+it|chat|conversation|speak\s+(?:to|with)|understands?)\b/i,
  speech: /\b(?:talk\w*|speak\w*|say\w*|voice|out\s+loud|aloud|read\w*|tell\w*|answer\w*|yell\w*|shout\w*|greet\w*|spoken|announce\w*|call\w*|sing\w*|chat|conversation|nag\w*)\b/i,
  nod: /\b(?:nod\w*|mov\w*|motion|tilt\w*|wav(?:e|es|ing)|danc\w*|head|shak\w*|wobbl\w*|gestur\w*|bow\w*|animat\w*|lively)\b/i,
  face: /\b(?:faces?|eyes?|cute|friend\w*|compan\w*|pet|character|smil\w*|personality|blink\w*|buddy|pal|fun\w*|mood|happy|adorable|sweet|kawaii|expressi\w*|emotion\w*|alive|grin\w*|wink\w*|look\s+at\s+me|lonely|sleepy|robot|bot|creature|monster|cat|dog|animal|playful|charm\w*|silly|goofy|gift|present)\b/i,
};
const BUTTON = /\b(?:buttons?|knob|press\w*|push\w*|tap\w*|dismiss\w*)\b/i;
const MOVES = /\b(?:mov\w*|motion|still|nod\w*|servo\w*|motors?|static|wobbl\w*|tilt\w*)\b/i;
const NODS = /\b(?:nod|motion|tilt|wav|danc|head|shak|wobbl|gestur|bow)\w*/i;
/** Only the listening is refused: "no mic", "doesn't listen". */
const LISTENING = /\b(?:mics?|microphones?|listen\w*|voice\s+(?:commands?|control))\b/i;
const TALKING = /\b(?:speech|speak\w*|talk\w*|speakers?)\b/i;
const A_BIT = /\b(?:a\s+(?:little|tiny|wee)?\s*(?:bit|touch|tad|smidge|hair)|a\s+little|slightly|somewhat)\b/i;
const EURO = /(?:[£€₹¥]\s?\d[\d,.]*|\d[\d,.]*\s?(?:[£€₹¥]|euros?|pounds?|quid|rupees|gbp|eur|inr|yen|cad|aud))/i;
const TWO_TONE = /\b(?:two|2|three|3|multi)[\s-]*(?:tone|colou?r)/i;
/** "Let it beep", "it should talk", "add a sound": asks for it now. */
const LETS = /\b(?:let|allow|add|give|want|need|bring|use|should|may|can)\b/i;
const uniq = <T,>(xs: T[]): T[] => [...new Set(xs)];

/** Asking for something by name lifts what ruled it out. A speaker lifts "no sound", but not the beeps that went with it. */
function lifts(add: FeatureId[], excluded: ExclusionId[]): { remove: ExclusionId[]; keep: ExclusionId[] } {
  const remove = excluded.filter((x) => add.some((f) => ruledOutBy(f, [x])));
  const beeps = add.includes("alarm-sound");
  const keep: ExclusionId[] = remove.includes("sound") ? (beeps ? (excluded.includes("voice") ? [] : ["voice"]) : excluded.includes("buzzer") ? [] : ["buzzer"]) : [];
  return { remove, keep };
}

export function planEdits(typed: string, doc: ProjectDoc, planned: Edit[], source: "claude" | "rules" = "rules"): Plan {
  const typedWhole = fixSpelling(emojiFromWords(typed));
  const first = !doc.parts.length;
  const rulesNow = doc.behavior?.rules ?? [];
  // What it says to leave alone is taken out first, so none of it reads as an order. Those rules are safe from every edit below.
  const read: Kept = first ? { orders: typedWhole, kept: [] } : readKept(typedWhole, rulesNow);
  const { orders } = read;
  let { kept } = read;
  const whole = orders || typedWhole;
  const said = readMessage(whole);
  if (read.unsure) return { edits: [], brief: none(readBrief(typedWhole)), ...askWhichRule(rulesNow) };
  if (kept.length && (!orders || (!read.it && kept.length === rulesNow.length && changesRule(orders) && !aboutDesign(orders, planned)))) return { edits: [], brief: none(readBrief(typedWhole)), which: staysText(kept) };
  // "Quiet from 11 until 6" names two times, and neither is a reminder's.
  const { quiet, rest: message } = said.kind === "request" ? readQuiet(whole) : { quiet: null, rest: whole };
  // A question names things without asking for them. "Yes, please" agrees to what a planner offered, and says nothing by itself.
  if (said.kind === "question") return { edits: [], brief: none(readBrief(message)) };
  const text = said.kind === "request" ? said.text : message;
  const b = said.kind === "request" ? { ...readBrief(text) } : none(readBrief(message));
  const foreign = notEnglish(whole);
  const notes: string[] = [];
  const changes = !first && rulesNow.length > 0 && changesRule(message);
  // "Push the stretch one to 4:15 and add a lunch one at noon every day": a change, and a new one after it.
  const second = changes ? message.match(AND_ADD) : null;
  const change = first || (b.schedules.length && !changes) ? null : changeIn(second ? message.slice(0, second.index) : message, rulesNow, read);
  // "Move the reminder to stretch to 4 pm" reads like a new one, and isn't.
  if (change) [b.schedules, b.untimed] = [[], []];
  if (change && second) b.schedules = readBrief(`remind me about ${second[1]} ${second[2]}`).schedules;
  if (change && "which" in change) return { edits: [], brief: b, which: change.which };
  // "Stretch is good but make it 5": that one changes after all.
  if (read.it && change && "edits" in change && change.edits.length) kept = kept.filter((r) => r !== read.it);
  const ruleEdits = ofKind(planned, "set_rule").map(everyDay);
  if (change && source === "claude") {
    // The model's reading of the change stands when its time is the person's; the words still say which rule is meant.
    change.edits = change.edits.map((e): Edit => {
      const was = e.kind === "set_rule" ? rulesNow.find((r) => r.id === e.id) : undefined;
      const theirs = was && ruleEdits.find((x) => x.id === was.id);
      if (!was || !theirs || e.kind !== "set_rule" || !e.on || !theirs.on) return e;
      const when = saidTimes(theirs, message) ? changedRule(theirs, was, message).when : e.when;
      return { ...e, when };
    });
    // "… and add a lunch one at noon": a new rule beside the change.
    const taken = change.edits.flatMap((e) => (e.kind === "set_rule" && e.when.kind === "at" ? [e.when.time] : []));
    const more = ruleEdits.filter((e) => e.id === undefined && e.on && saidTimes(e, message) && !(e.when.kind === "at" && taken.includes(e.when.time)));
    if (more.length || !second) b.schedules = schedulesFrom(more, message).schedules;
  }

  // A rule nobody gave a time for is an invention.
  const aboutRules = foreign || AGREES.test(message) || ABOUT_RULES.test(message) || TIMED.test(b.rest) || rulesNow.some((r) => r.do.some((a) => a.kind === "message" && message.toLowerCase().includes(a.text.toLowerCase())));
  let theirs = b.schedules.length ? [] : ruleEdits.filter((e) => e.id !== undefined || (e.when.kind !== "at" && e.when.kind !== "every") || TIMED.test(b.rest) || foreign);
  const heard = b.schedules;
  if (source === "claude" && !change) {
    if (b.schedules.length) b.schedules = settled(b.schedules, ruleEdits.filter((e) => e.id === undefined), message);
    else if (aboutRules && !AGREES.test(message)) ({ schedules: b.schedules, others: theirs } = schedulesFrom(theirs, message));
  }
  if (b.schedules.length && rulesNow.length) b.schedules = known(b.schedules, heard, rulesNow);

  const wantsEmoji = ASKS_EMOJI.test(typed) && !NEGATES.test(typed);
  if (wantsEmoji) for (const s of b.schedules) s.message = withEmoji(s.message, typed);
  const noPicture = unknownEmoji(typed);
  if (said.kind === "request" && noPicture.length) notes.push(`The screen has no picture of ${noPicture.join(" ")}, so I left ${noPicture.length > 1 ? "them" : "it"} out.`);
  const had = exclusionsOf(doc);
  const byModel = ofKind(planned, "set_features");
  // "Voice" is talking and listening. When only the listening is refused and speaking is asked for, speaking stays.
  const deaf = b.exclude.some((e) => e.what === "voice" && LISTENING.test(e.said) && !TALKING.test(e.said)) && (asked(b).includes("speech") || byModel.some((e) => e.add.includes("speech")));
  if (deaf) {
    b.exclude = b.exclude.filter((e) => e.what !== "voice");
    notes.push("It has no microphone, so it can't listen.");
  }
  /** What a planner may add: not a part the person said no word about, or ruled out in the same breath. */
  const denied = featuresNamed(b.rest).filter((f) => !asked(b).includes(f));
  const allowed = (f: FeatureId): boolean => !(deaf && f === "voice") && !denied.includes(f) && (source === "rules" || foreign || AGREES.test(message) || !FOR[f] || FOR[f].test(message) || (f === "face" && first && !asked(b).length && !b.schedules.length));
  if (b.quiet === null && quiet) b.quiet = quiet;
  const theirQuiet = ofKind(planned, "set_quiet_hours").at(-1);
  // Hours only the model could read. It may not make up any: the message has to be about a time or the night.
  if (!b.quiet && theirQuiet && said.kind === "request" && (foreign || (HUSH.test(whole) || QUIET.test(whole)) && TIMED.test(whole))) b.quiet = { from: theirQuiet.from, to: theirQuiet.to, assumed: false };
  if (b.quiet?.assumed) notes.push(`I took ${hour12(b.quiet.to)} as the end of the quiet hours.`);
  const other = planned.filter((e) => !(e.kind === "set_budget" && typeof b.answers.budgetUsd === "number") && !["set_exclusions", "set_features", "set_rule", "remove_rule", "set_printer", "set_quiet_hours", "cannot", "rename"].includes(e.kind)).map((e) => (e.kind === "set_size" && source === "claude" ? gentle(e, doc, message) : e));
  const exclusions = ofKind(planned, "set_exclusions");
  // Claude's own exclusions count; it can't lift one the person has not talked about.
  const extra = exclusions.flatMap((e) => e.add).filter((x) => !(deaf && x.what === "voice") && (foreign || x.what !== "button" || BUTTON.test(message)) && (foreign || x.what !== "motion" || MOVES.test(message)) && !(b.quiet && NOISE.includes(x.what)) && !byModel.some((e) => e.add.some((f) => asked(b).includes(f) && ruledOutBy(f, [x.what]))) && !b.exclude.some((y) => y.what === x.what) && !b.allow.includes(x.what) && !(NOISE.includes(x.what) && (QUIET.test(message) || b.exclude.some((y) => NOISE.includes(y.what)) || (b.exclude.length > 0 && !HUSH.test(message)))) && !(x.what === "voice" && !TALK.test(message)) && (NEGATES.test(message) || !asked(b).some((f) => ruledOutBy(f, [x.what]))));
  // "Let it beep": the model may lift what the person talks about now, as long as they don't say no to anything.
  const spokenOf = (x: ExclusionId): boolean => asked(b).some((f) => ruledOutBy(f, [x])) || (x === "sound" && /\b(?:sounds?|noises?|loud\w*)\b/i.test(message));
  const lifted = NEGATES.test(message) || !LETS.test(message) || /\?\s*$/.test(message) || said.kind !== "request" ? [] : exclusions.flatMap((e) => e.remove).filter((x) => had.includes(x) && spokenOf(x) && !b.allow.includes(x));
  b.allow = [...b.allow, ...lifted];
  const stated: SaidBrief = { ...b, exclude: [...b.exclude, ...extra.map((x) => ({ what: x.what, said: x.said ?? message.slice(0, 300) }))] };
  const now = (): ExclusionId[] => uniq([...had.filter((x) => !stated.allow.includes(x)), ...stated.exclude.map((e) => e.what)]);

  let add = uniq(byModel.flatMap((e) => e.add)).filter(allowed);
  if (lifted.length) add = uniq([...add, ...asked(b).filter((f) => ruledOutBy(f, lifted))]);
  let remove = KEEP.test(message.replace(/’/g, "'")) ? [] : uniq(ofKind(planned, "set_features").flatMap((e) => e.remove));
  // Without the Reminders feature the ones that stay would have nothing to run on.
  if (kept.length) remove = remove.filter((f) => f !== "reminders");
  const rules = change || !aboutRules ? [] : [...theirs, ...(first || b.schedules.length ? [] : ofKind(planned, "remove_rule"))];
  const printers = b.printer || b.answers.printerAccess === "none" || b.answers.printerAccess === "service" ? [] : ofKind(planned, "set_printer");
  const named = asked(b).filter((f) => !(deaf && f === "voice") && !ruledOutBy(f, extra.map((x) => x.what)));
  let blocked: FeatureId[] = [];
  const louder: Edit[] = [];

  if (first) {
    if (!planned.length && !b.schedules.length) return { edits: [], brief: b };
    // A planner that proposed no feature at all has lost what the words name.
    if (!add.length) add = mapPromptRules(text).features.filter(allowed);
    // One it left out is put back.
    else if (source === "claude") add = uniq([...add, ...named.filter((f) => !(f === "reminders" && b.schedules.length))]);
    const quiet = now().some((x) => x === "sound" || x === "buzzer" || x === "button");
    // The button and the alarm that come along with Reminders are not asked for by themselves.
    if (b.schedules.length && quiet) add = add.filter((f) => (f !== "dismiss-button" && f !== "alarm-sound" && f !== "reminders") || (f !== "reminders" && named.includes(f)));
    const want = wantedFeatures(add, stated);
    add = want.features;
    blocked = want.blocked.filter((f) => named.includes(f) && !(f === "reminders" && b.schedules.length));
  } else {
    if (change) {
      // "remove the stretch reminder" is about the rule, not about the Reminders feature
      // and "move it to 5" is no wish for a bot that moves.
      add = add.filter((f) => f !== "reminders" && (f !== "nod" || NODS.test(message)));
      remove = remove.filter((f) => f !== "reminders");
    }
    // "Say the reminder out loud" is about the message there is, not the Reminders feature and what comes along with it.
    if (THE_ONE.test(message) && rulesNow.some((r) => r.do.some((a) => a.kind === "message"))) add = add.filter((f) => f !== "reminders" && (named.includes(f) || (f !== "dismiss-button" && f !== "alarm-sound")));
    // "Keep it until I dismiss it": what holds a message on the screen is the button.
    if (b.untilDismissed && !b.schedules.length && doc.behavior?.rules.length) add = uniq([...add, "dismiss-button"]);
    const wanted = add.filter((f) => named.includes(f) && !stated.exclude.some((e) => ruledOutBy(f, [e.what])));
    const { remove: lift, keep } = lifts(wanted, now());
    if (lift.length) {
      stated.allow = uniq([...stated.allow, ...lift]);
      stated.exclude = [...stated.exclude, ...keep.map((what) => ({ what, said: "" }))];
    }
    const after = now();
    // "With sound, please": the messages there are get it too.
    if (wanted.includes("alarm-sound") && (lift.length || b.allow.includes("sound")) && !change && !b.schedules.length)
      for (const r of rulesNow) if (r.do.some((a) => a.kind === "message") && !r.do.some((a) => a.kind === "sound")) louder.push({ kind: "set_rule", id: r.id, on: r.on, when: r.when, do: [...r.do, { kind: "sound", sound: "alarm" }] });
    if (b.schedules.length && scheduleNeeds(b, after).length < 3) add = add.filter((f) => !["reminders", "dismiss-button", "alarm-sound"].includes(f));
    // What a planner added by itself and the person has ruled out is dropped without a word; what they named is explained.
    const { dropped } = resolveFeatures(add, after);
    add = add.filter((f) => named.includes(f) || !dropped.some((d) => d.id === f));
    // What came along with the wanted feature and is ruled out goes quietly too.
    add = add.filter((f) => !ruledOutBy(f, after) || stated.exclude.every((e) => !ruledOutBy(f, [e.what])));
  }

  // "Put an emoji on the reminder": the messages there are get one.
  if (wantsEmoji && !first && !change && !b.schedules.length && !theirs.length) {
    const about = rulesNow.filter((r) => messageOf(r) && !splitEmoji(messageOf(r)!).arts.length);
    const words = message.toLowerCase();
    const meant = about.filter((r) => (messageOf(r)!.toLowerCase().match(/[a-z]{4,}/g) ?? []).some((w) => words.includes(w)));
    for (const r of meant.length && /\b(?:the|my|that)\b/i.test(message) ? meant : about) {
      const text = withEmoji(messageOf(r)!, typed);
      if (text !== messageOf(r)) louder.push({ kind: "set_rule", id: r.id, on: r.on, when: r.when, do: r.do.map((a) => (a.kind === "message" ? { ...a, text } : a)) });
    }
  }

  // The features named that are there already, when nothing else about them changes.
  const onNow = doc.features.filter((f) => f.enabled).map((f) => f.id);
  const already = first || change || b.schedules.length || louder.length ? [] : named.filter((f) => onNow.includes(f) && !remove.includes(f) && uniq([...byModel.flatMap((e) => e.add), ...(ASKS_FOR.test(message) ? named : [])]).includes(f));

  // A timed message does only what its rule says, so a bot that nods has to be told to nod for it.
  const nods = !now().includes("motion") && !remove.includes("nod") && (add.includes("nod") || onNow.includes("nod"));
  for (const s of b.schedules) s.also = [...(s.also ?? []).filter((a) => a.kind !== "nod"), ...(nods ? [{ kind: "nod" as const }] : [])];
  if (!first && add.includes("nod") && !onNow.includes("nod") && nods)
    for (const r of rulesNow) {
      if (kept.includes(r)) continue;
      const moved = change?.edits.find((e): e is Of<"set_rule"> => (e.kind === "set_rule" || e.kind === "remove_rule") && e.id === r.id);
      if (moved) {
        // The change of this rule carries the nod: a second edit from how it was would undo the change.
        if (moved.kind === "set_rule" && moved.do.length <= 3 && !moved.do.some((a) => a.kind === "nod")) moved.do = [...moved.do, { kind: "nod" }];
        continue;
      }
      const at = louder.find((e) => e.kind === "set_rule" && e.id === r.id);
      const does = at?.kind === "set_rule" ? at.do : r.do;
      if (r.when.kind === "startup" || does.length > 3 || does.some((a) => a.kind === "nod")) continue;
      if (at) louder.splice(louder.indexOf(at), 1);
      louder.push({ kind: "set_rule", id: r.id, on: r.on, when: r.when, do: [...does, { kind: "nod" }] });
    }

  const [exclusion, ...rest] = split(briefEdits(stated, had, first ? "described" : "chat").map((e) => (first ? e : sameRule(e, rulesNow))));
  // An amount the person typed is the budget, whatever a planner made of it.
  const budget: Edit[] = !first && typeof b.answers.budgetUsd === "number" ? [{ kind: "set_budget", usd: b.answers.budgetUsd }] : [];
  const features: Edit[] = add.length || remove.length || blocked.length ? [{ kind: "set_features", add: uniq([...add, ...blocked]), remove }] : [];
  // The body the person started from stays, unless the words name another: "rounded-cube" is only what a planner falls back to.
  // A planner that only asked back has lost the body the words name.
  const bodyNamed = first && !other.some((e) => e.kind === "set_body" && e.styleId !== "rounded-cube") ? mapPromptRules(text).styleId : "rounded-cube";
  const spoken: Edit[] = bodyNamed === "rounded-cube" ? [] : [{ kind: "set_body", styleId: bodyNamed }];
  const bodies = [...(spoken.length ? [] : other), ...spoken].filter((e) => e.kind === "set_body" && !(first && keepsBody(message, doc, e.styleId)));
  // "A purple TV": the first description names the plastic too. The words in a reminder don't.
  const plastic = first && !other.some((e) => e.kind === "set_color") ? hexIn(b.rest) : null;
  const theirName = ofKind(planned, "rename").at(-1)?.name;
  // A name nobody asked for is a label: the design makes a short one from what it does.
  const name = b.name ?? (theirName && (source === "rules" || foreign || asksForName(message) || AGREES.test(message)) && !(foreign && !b.name && !asksForName(message) && !(theirName.length <= 24 && whole.indexOf(theirName) > 0)) ? theirName : null);
  const wishes = uniq(ofKind(planned, "cannot").flatMap((e) => e.wishes));
  const painted = ofKind(planned, "set_color").at(-1)?.hex;
  if ((TWO_TONE.test(message) || new Set(plasticsIn(b.rest).map((p) => p.plastic)).size > 1) && (painted || plastic)) notes.push(`The whole body is printed in one colour, so I chose ${colourName(painted ?? plastic!)}.`);
  const money = whole.match(EURO)?.[0];
  if (money && typeof b.answers.budgetUsd !== "number") {
    const usd = ofKind(planned, "set_budget").at(-1)?.usd;
    notes.push(usd ? `I count in US dollars, so I took ${money} as about $${Math.round(usd)}.` : `I count in US dollars: tell me what ${money} is in dollars and I'll keep to it.`);
  }
  const colour: Edit[] = plastic ? [{ kind: "set_color", hex: plastic }] : [];
  // "Nods" and "loud please" beside timed messages are no reminders of their own.
  b.untimed = b.untimed.filter((x) => !featuresNamed(x).length && !/^\W*(?:loud(?:ly)?|please|quiet(?:ly)?|silent(?:ly)?|thanks|thank\s+you)\b/i.test(x));
  if (kept.length && change) notes.push(staysText(kept));
  const spared = (e: Edit): boolean => (e.kind === "set_rule" || e.kind === "remove_rule") && kept.some((r) => r.id === e.id);
  return {
    brief: b,
    ...(already.length ? { already } : {}),
    ...(notes.length ? { notes } : {}),
    edits: [
      ...exclusion,
      ...(first ? bodies : []),
      ...colour,
      ...features,
      ...other.filter((e) => !(first && e.kind === "set_body")),
      ...(change ? change.edits : []),
      ...louder,
      ...rules.map((e) => (e.kind === "set_rule" && !e.origin ? { ...e, origin: first ? ("described" as const) : ("chat" as const), ...(source === "claude" ? { said: message.slice(0, 300) } : {}) } : e)),
      ...rest,
      ...printers,
      ...budget,
      ...(name ? [{ kind: "rename" as const, name }] : []),
      ...(wishes.length ? [{ kind: "cannot" as const, wishes }] : []),
    ].filter((e) => !spared(e)),
  };
}

const ASKS_EMOJI = /\bemojis?\b/i;
/** The message with the emoji the person showed or named, or else one that goes with it. */
function withEmoji(text: string, typed: string): string {
  if (splitEmoji(text).arts.length) return text;
  const sign = splitEmoji(emojiFromWords(typed)).arts[0]?.char ?? emojiFor(text);
  return sign && cutText(`${sign} ${text}`, 47) === `${sign} ${text}` ? `${sign} ${text}` : text;
}
/** A message with an emoji, for a time that has the same message without it: a change of that rule, not a second one. */
function sameRule(e: Edit, rules: Rule[]): Edit {
  if (e.kind !== "set_rule" || e.id !== undefined) return e;
  const text = messageOf(e) ?? "";
  if (!splitEmoji(text).arts.length) return e;
  const words = (s: string): string[] => wordsOnly(s).toLowerCase().match(/[a-z]{4,}/g) ?? [];
  const mine = words(text);
  const was = rules.find((r) => e.when.kind === "at" && r.when.kind === "at" && r.when.time === e.when.time && (!mine.length || words(messageOf(r) ?? "").some((w) => mine.includes(w))));
  if (!was) return e;
  return { ...e, id: was.id, on: was.on || e.on, do: [{ kind: "message", text: mine.length ? text : cutText(`${text} ${wordsOnly(messageOf(was) ?? "")}`, 47) }, ...was.do.filter((a) => a.kind !== "message")] };
}

const THE_ONE = /\b(?:the|that|this|my)\s+(?:reminder|message|alert)\b/i;
const AND_ADD = /[,;]?\s*\b(?:and|also|plus)\s+(?:also\s+)?add\s+(?:(?:a|an|another|one)\s+)*(?:(?:reminder|message|alert)\s+(?:to|for|about)\s+)?([\w' ]+?)\s*(?:\b(?:one|reminder|message|alert)\b\s*)?(\b(?:at|every)\b.*)$/i;
const ASKS_FOR = /\b(?:add|give|include|want|need|make\s+it|put|have|with)\b/i;
/** "A bit taller" is 10 mm at most, whatever number a model picks. A size in figures is the person's own. */
function gentle(e: Of<"set_size">, doc: ProjectDoc, message: string): Edit {
  if (!A_BIT.test(message) || /\d/.test(message) || !SIZE_PARAMS.includes(e.param)) return e;
  const [now, most] = [doc.shell.params[e.param], e.param === "faceScale" ? 0.15 : 10];
  return { ...e, value: Math.min(now + most, Math.max(now - most, e.value)) };
}

/** The exclusions apart from the rest: they come first, so nothing that is ruled out is ever fitted on the way. */
function split(edits: Edit[]): [Edit[], ...Edit[]] {
  return [edits.filter((e) => e.kind === "set_exclusions"), ...edits.filter((e) => e.kind !== "set_exclusions")];
}
