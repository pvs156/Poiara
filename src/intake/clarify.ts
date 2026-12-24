/**
 * Curated answers to vague and unsupported requests. Pure. Every choice is built only from features in the catalogue.
 * The table is read before any AI guess, so "help me focus" is never turned into a clock without asking.
 */
import { TEMPLATES, type Template } from "@/catalog/templates";
import type { FeatureId, StyleId } from "@/model/ids";
import { notEnglish, ONLY_ENGLISH } from "./spelling";
import { dropDenied, featuresNamed, TIMER_NAME, topicIn, type TopicId } from "./words";

export type Choice = { id: string; label: string; detail: string; must: FeatureId[]; nice: FeatureId[] };
export type Topic = { id: TopicId; /** Finishes "There are a few ways to …". */ way: string; choices: Choice[] };
export type Ambiguity = { topic: TopicId; choices: Choice[]; notYet: string };

export const TIMER = TIMER_NAME;
/** Shown on every ambiguous card. */
export const TIMER_NOT_YET = "Not available yet: a countdown or pomodoro timer.";

const reminders = (topic: TopicId, label: string, detail: string): Choice => ({ id: `${topic}.reminders`, label, detail, must: ["reminders"], nice: [] });
const bigClock = (topic: TopicId): Choice => ({ id: `${topic}.clock`, label: "A big clock to keep time in view", detail: "The time on a colour screen, with a face that blinks.", must: ["clock"], nice: ["face"] });
const both = (topic: TopicId, label: string): Choice => ({ id: `${topic}.both`, label, detail: "The same reminders, plus an animated face with blinking eyes.", must: ["clock", "reminders"], nice: ["face"] });
const BEEPS = "Shows the time, and beeps with your message. Press the button to dismiss it.";

export const TOPICS: Topic[] = [
  { id: "break", way: "help with breaks", choices: [reminders("break", "Break reminders at times you set", BEEPS), bigClock("break"), both("break", "A clock with break reminders")] },
  { id: "water", way: "help you drink more water", choices: [reminders("water", "Drink reminders at times you set", BEEPS), both("water", "A clock with drink reminders")] },
  { id: "stretch", way: "help you stretch", choices: [reminders("stretch", "Stretch reminders at times you set", BEEPS), both("stretch", "A clock with stretch reminders")] },
  { id: "study", way: "help you study", choices: [reminders("study", "Break reminders at times you set", BEEPS), bigClock("study"), both("study", "A clock with break reminders")] },
  { id: "focus", way: "help you focus", choices: [reminders("focus", "Break reminders at times you set", BEEPS), bigClock("focus"), both("focus", "A clock with break reminders")] },
  { id: "morning", way: "help with your mornings", choices: [reminders("morning", "A morning alert at a time you set", BEEPS), bigClock("morning"), both("morning", "A clock with a morning alert")] },
  { id: "timer", way: "keep track of time", choices: [reminders("timer", "Reminders at times you set", BEEPS), bigClock("timer"), both("timer", "A clock with reminders")] },
];

/** The topic's choices, or null when the sentence is about none of them or already names a feature. */
export function clarify(sentence: string): Ambiguity | null {
  const wanted = dropDenied(sentence);
  const topic = topicIn(wanted);
  if (!topic || featuresNamed(wanted).length) return null;
  return { topic, choices: TOPICS.find((t) => t.id === topic)!.choices, notYet: TIMER_NOT_YET };
}

/** The question an ambiguous sentence is answered with. */
export const waysTo = (topic: TopicId): string => `There are a few ways to ${TOPICS.find((t) => t.id === topic)!.way}`;

/** The same question with the choices in the text, for a reply that has no card. */
export function askWhich({ topic, choices }: Ambiguity): string {
  const labels = choices.map((c) => c.label[0].toLowerCase() + c.label.slice(1));
  return `${waysTo(topic)}: ${labels.slice(0, -1).join(", ")} or ${labels[labels.length - 1]}. Which is closest?`;
}

/** What to offer when nothing in the sentence can be built. The ids of the first two are the library's template ids. */
export const ALTERNATIVES: Choice[] = [
  { id: "desk-clock", label: "A desk clock", detail: "Keeps time over Wi-Fi on a colour screen.", must: ["clock"], nice: ["face"] },
  { id: "reminder-bot", label: "A reminder bot", detail: "Beeps and shows your reminders. A button dismisses them.", must: ["reminders"], nice: ["face"] },
  { id: "animated-face", label: "An animated face", detail: "Blinking eyes that keep you company. Needs no Wi-Fi.", must: ["face"], nice: [] },
];

/** What an alternative is made of: the library template of the same id when there is one, its own list otherwise. */
export function alternativeSource(id: string, templates: Template[] = TEMPLATES): { styleId?: StyleId; must: FeatureId[]; nice: FeatureId[] } | null {
  const own = ALTERNATIVES.find((a) => a.id === id);
  if (!own) return null;
  const t = templates.find((x) => x.id === id);
  if (!t) return { styleId: undefined, must: own.must, nice: own.nice };
  return { styleId: t.styleId, must: own.must, nice: t.features.filter((f) => !own.must.includes(f)) };
}

export const CAN_BUILD = "Poiara builds small desk bots that can show the time, remind you, blink an animated face, beep, nod, speak and take voice commands.";

const quoted = (xs: string[]): string => {
  const q = xs.map((x) => `"${x}"`);
  return q.length <= 1 ? (q[0] ?? "") : `${q.slice(0, -1).join(", ")} and ${q[q.length - 1]}`;
};

export const cantBuild = (unsupported: string[]): string => `Poiara can't build ${quoted(unsupported)} yet.`;

/** Why nothing was built, in plain words. */
export function explainUnsupported(unsupported: string[]): string {
  if (notEnglish(unsupported.join(" "))) return ONLY_ENGLISH;
  return unsupported.length ? `${cantBuild(unsupported)} ${CAN_BUILD}` : `Tell me what it should do. ${CAN_BUILD}`;
}
