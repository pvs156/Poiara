/**
 * What a message changes: what a planner proposed (Claude or the rules), with everything the words themselves say put
 * back in. A planner may add to a request but can't lose an exclusion, a time or a printer from it, nor lift one. Pure.
 */
import { mapPromptRules } from "@/ai/mapPrompt";
import { resolveFeatures, ruledOutBy } from "@/derive/resolve";
import { briefEdits, readBrief, scheduleNeeds, wantedFeatures, type SaidBrief } from "@/intake/brief";
import { readMessage } from "@/intake/message";
import { featuresNamed } from "@/intake/words";
import type { FeatureId, StyleId } from "@/model/ids";
import { PLASTICS, plasticIn } from "@/model/plastics";
import type { ProjectDoc } from "@/model/project";
import { exclusionsOf, type ExclusionId } from "@/model/v1/brief";
import { everyDay, improved, known, schedulesFrom } from "./aiRules";
import type { Edit } from "./edits";
import { changesRule, ruleChange } from "./ruleChange";

export type Plan = {
  edits: Edit[];
  brief: SaidBrief;
  /** Set when a rule is meant and more than one fits: ask this, change nothing. */
  which?: string;
};

type Of<K extends Edit["kind"]> = Extract<Edit, { kind: K }>;
const ofKind = <K extends Edit["kind"]>(edits: Edit[], kind: K): Of<K>[] => edits.filter((e): e is Of<K> => e.kind === kind);
const none = (b: SaidBrief): SaidBrief => ({ ...b, exclude: [], allow: [], schedules: [], untimed: [], printer: null, answers: {}, untilDismissed: false });

/** The words that name a feature, apart from what is ruled out and what is scheduled. */
const asked = (b: SaidBrief): FeatureId[] => featuresNamed(b.rest);
/** The words that ask for the Rounded cube. */
const NAMES_CUBE = /\b(?:cube|rounded|classic)\b/i;
/** Was `read` only a default, over a body that was picked before the first message? */
export const keepsBody = (message: string, doc: ProjectDoc, read: StyleId): boolean => read === "rounded-cube" && doc.shell.styleId !== read && !NAMES_CUBE.test(message);
/** Any word a time could be told with. */
const TIMED = /\d|\b(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|half|quarter|noon|midday|midnight|mornings?|afternoons?|evenings?|nights?|lunch|dinner|breakfast|bed(?:time)?|hours?|hourly|minutes?|daily|weekly|week(?:day|end)?s?|(?:mon|tues|wednes|thurs|fri|satur|sun)days?|every|o'?clock)\b/i;
/** "Don't remove the buzzer." */
const KEEP = /\b(?:don't|do\s+not|never)\s+(?:remove|delete|drop|lose|disable|take|turn\s+off|get\s+rid)\b/i;
const AGREES = /^\W*(?:yes|yeah|yep|yup|sure|ok(?:ay)?|please|do\s+(?:it|that|so)|go\s+(?:ahead|for\s+it)|sounds\s+good|perfect|great|exactly|correct|right|the\s+(?:first|second|third|last)|both|that\s+one)\b/i;
/** Words about what the bot does by itself. A planner's rule for "make it blue" is an invention. */
const ABOUT_RULES = /\b(?:remind\w*|alert\w*|messages?|rules?|schedule\w*|show\w*|says?|display\w*|when|whenever|press\w*|tap\w*|alarm\w*|notif\w*|tell\w*|wak\w*|nudg\w*|prompt\w*|greet\w*|starts?|startup|dismiss\w*|cancel\w*)\b/i;
/** Kinds of noise. The word rules read these well: a model's extra one is more than was asked for. */
const NOISE: ExclusionId[] = ["sound", "buzzer", "voice"];
const TALK = /\b(?:voice|talk|speak|spoken|listen|hear|mic|microphone|record|eavesdrop|privacy)\w*/i;
/** "Nothing that listens to me" names a feature to refuse it. */
const NEGATES = /\b(?:no|not|nothing|never|without|nor|none|\w+n['’]t)\b/i;
/** Words about noise that rule nothing out by themselves. */
const HUSH = /\b(?:bab(?:y|ies)|sleep\w*|asleep|nois\w*|loud\w*|wak\w*|disturb\w*|hear\w*|listen\w*|talk\w*|speak\w*|voice|sounds?|beep\w*)\b/i;
const QUIET = /\b(?:silent(?:ly)?|quiet(?:ly)?|mute)\b/i;
const uniq = <T,>(xs: T[]): T[] => [...new Set(xs)];

/** Asking for something by name lifts what ruled it out. A speaker lifts "no sound", but not the beeps that went with it. */
function lifts(add: FeatureId[], excluded: ExclusionId[]): { remove: ExclusionId[]; keep: ExclusionId[] } {
  const remove = excluded.filter((x) => add.some((f) => ruledOutBy(f, [x])));
  const beeps = add.includes("alarm-sound");
  const keep: ExclusionId[] = remove.includes("sound") ? (beeps ? (excluded.includes("voice") ? [] : ["voice"]) : excluded.includes("buzzer") ? [] : ["buzzer"]) : [];
  return { remove, keep };
}

export function planEdits(message: string, doc: ProjectDoc, planned: Edit[], source: "claude" | "rules" = "rules"): Plan {
  const said = readMessage(message);
  const first = !doc.parts.length;
  // A question names things without asking for them. "Yes, please" agrees to what a planner offered, and says nothing by itself.
  if (said.kind === "question") return { edits: [], brief: none(readBrief(message)) };
  const text = said.kind === "request" ? said.text : message;
  const b = said.kind === "request" ? { ...readBrief(text) } : none(readBrief(message));
  const rulesNow = doc.behavior?.rules ?? [];
  const changes = !first && rulesNow.length > 0 && changesRule(message);
  const change = first || (b.schedules.length && !changes) ? null : ruleChange(message, rulesNow);
  // "Move the reminder to stretch to 4 pm" reads like a new one, and isn't.
  if (change) [b.schedules, b.untimed] = [[], []];
  if (change && "which" in change) return { edits: [], brief: b, which: change.which };

  // A rule nobody gave a time for is an invention.
  const aboutRules = AGREES.test(message) || ABOUT_RULES.test(message) || TIMED.test(b.rest) || rulesNow.some((r) => r.do.some((a) => a.kind === "message" && message.toLowerCase().includes(a.text.toLowerCase())));
  let theirs = b.schedules.length ? [] : ofKind(planned, "set_rule").filter((e) => e.id !== undefined || (e.when.kind !== "at" && e.when.kind !== "every") || TIMED.test(b.rest)).map(everyDay);
  const heard = b.schedules;
  if (source === "claude" && !change) {
    if (b.schedules.length) b.schedules = improved(b.schedules, ofKind(planned, "set_rule"), message);
    else if (aboutRules && !AGREES.test(message)) ({ schedules: b.schedules, others: theirs } = schedulesFrom(theirs, message));
  }
  if (b.schedules.length && rulesNow.length) b.schedules = known(b.schedules, heard, rulesNow);

  const had = exclusionsOf(doc);
  const other = planned.filter((e) => !(e.kind === "set_budget" && typeof b.answers.budgetUsd === "number") && !["set_exclusions", "set_features", "set_rule", "remove_rule", "set_printer"].includes(e.kind));
  const exclusions = ofKind(planned, "set_exclusions");
  // Claude's own exclusions count; it can't lift one the person has not talked about.
  const extra = exclusions.flatMap((e) => e.add).filter((x) => !b.exclude.some((y) => y.what === x.what) && !b.allow.includes(x.what) && !(NOISE.includes(x.what) && (QUIET.test(message) || b.exclude.some((y) => NOISE.includes(y.what)) || (b.exclude.length > 0 && !HUSH.test(message)))) && !(x.what === "voice" && !TALK.test(message)) && (NEGATES.test(message) || !asked(b).some((f) => ruledOutBy(f, [x.what]))));
  const stated: SaidBrief = { ...b, exclude: [...b.exclude, ...extra.map((x) => ({ what: x.what, said: x.said ?? message.slice(0, 300) }))] };
  const now = (): ExclusionId[] => uniq([...had.filter((x) => !stated.allow.includes(x)), ...stated.exclude.map((e) => e.what)]);

  let add = uniq(ofKind(planned, "set_features").flatMap((e) => e.add));
  let remove = KEEP.test(message.replace(/’/g, "'")) ? [] : uniq(ofKind(planned, "set_features").flatMap((e) => e.remove));
  const rules = change || !aboutRules ? [] : [...theirs, ...(first || b.schedules.length ? [] : ofKind(planned, "remove_rule"))];
  const printers = b.printer || b.answers.printerAccess === "none" || b.answers.printerAccess === "service" ? [] : ofKind(planned, "set_printer");
  const named = asked(b).filter((f) => !ruledOutBy(f, extra.map((x) => x.what)));
  let blocked: FeatureId[] = [];
  const louder: Edit[] = [];

  if (first) {
    if (!planned.length && !b.schedules.length) return { edits: [], brief: b };
    // A planner that proposed no feature at all has lost what the words name.
    if (!add.length) add = mapPromptRules(text).features;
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
      add = add.filter((f) => f !== "reminders");
      remove = remove.filter((f) => f !== "reminders");
    }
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

  const [exclusion, ...rest] = split(briefEdits(stated, had, first ? "described" : "chat"));
  // An amount the person typed is the budget, whatever a planner made of it.
  const budget: Edit[] = !first && typeof b.answers.budgetUsd === "number" ? [{ kind: "set_budget", usd: b.answers.budgetUsd }] : [];
  const features: Edit[] = add.length || remove.length || blocked.length ? [{ kind: "set_features", add: uniq([...add, ...blocked]), remove }] : [];
  // The body the person started from stays, unless the words name another: "rounded-cube" is only what a planner falls back to.
  // A planner that only asked back has lost the body the words name.
  const bodyNamed = first && !other.some((e) => e.kind === "set_body") ? mapPromptRules(text).styleId : "rounded-cube";
  const spoken: Edit[] = bodyNamed === "rounded-cube" ? [] : [{ kind: "set_body", styleId: bodyNamed }];
  const bodies = [...spoken, ...other].filter((e) => e.kind === "set_body" && !(first && keepsBody(message, doc, e.styleId)));
  // "A purple TV": the first description names the plastic too. The words in a reminder don't.
  const plastic = first && !other.some((e) => e.kind === "set_color") ? plasticIn(b.rest) : null;
  const colour: Edit[] = plastic ? [{ kind: "set_color", hex: PLASTICS[plastic] }] : [];
  return {
    brief: b,
    edits: [
      ...exclusion,
      ...(first ? bodies : []),
      ...colour,
      ...features,
      ...other.filter((e) => !(first && e.kind === "set_body")),
      ...(change ? change.edits : louder),
      ...rules.map((e) => (e.kind === "set_rule" && !e.origin ? { ...e, origin: first ? ("described" as const) : ("chat" as const), ...(source === "claude" ? { said: message.slice(0, 300) } : {}) } : e)),
      ...rest,
      ...printers,
      ...budget,
    ],
  };
}

/** The exclusions apart from the rest: they come first, so nothing that is ruled out is ever fitted on the way. */
function split(edits: Edit[]): [Edit[], ...Edit[]] {
  return [edits.filter((e) => e.kind === "set_exclusions"), ...edits.filter((e) => e.kind !== "set_exclusions")];
}
