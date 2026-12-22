/** Word matching shared by the sentence mapper and the intake. Pure: no store, no UI. */
import { FEATURES } from "@/catalog/features";
import { FEATURE_IDS, type FeatureId } from "@/model/ids";

const set = (s: string) => new Set(s.split(" "));

export const words = (s: string): string[] => s.toLowerCase().match(/[a-z0-9'-]+/g) ?? [];

/** Words that ask for nothing on their own. */
const FILLER = set(
  "a an the i my me want need would like some something that which who with for to of on in it its is be and or desk robot bot little small tiny cute friendly gadget device thing build make which gives give show shows can could also few other things but so because please just only i'm im am i'd i'll we you your",
);
const STYLE = set("style styled looks look retro tv vintage shaped pod");
/** The noun a sentence starts from ("a small buddy that …") and loose praise or places ("looks nice on my shelf"). */
const SOFT = set(
  "buddy companion friend pal helper assistant mate box cube toy character creature gift one really very nice good great cool pretty simple easy fun big small bright modern clean lovely beautiful sits sit stands lives fits goes at by next near home office work room bedroom kitchen table shelf desktop red orange yellow green blue purple pink white black grey gray colour color coloured colored case body shell helps help keeps keep lets let",
);

/** Asking for a timer. Poiara has none, and "timer" must not be read as "time". */
const TIMER = set("timer timers pomodoro pomodoros countdown countdowns stopwatch");
const DURATION = set("time timed minute minutes min mins hour hours second seconds");

export const TOPIC_WORDS = {
  break: set("break breaks rest"),
  water: set("water hydrate hydrated hydration drink drinking thirsty"),
  stretch: set("stretch stretches stretching posture slouch slouching"),
  study: set("study studying studies homework revision revise revising exam exams"),
  focus: set("focus focused focusing concentrate concentrating concentration productive productivity distracted distraction distractions"),
  morning: set("morning mornings wake wakes waking oversleep oversleeping"),
  timer: TIMER,
} as const;
export type TopicId = keyof typeof TOPIC_WORDS;
/** "Water" here means drinking it: a sentence about plants asks for something else. */
const PLANTS = set("plant plants garden flower flowers pot soil lawn");

export const namesTimer = (clause: string): boolean => words(clause).some((w) => TIMER.has(w));

/** The first topic the text is about, a timer last (a "focus timer" is about focus). */
export function topicIn(text: string): TopicId | null {
  const w = words(text);
  const plants = w.some((x) => PLANTS.has(x));
  return (Object.keys(TOPIC_WORDS) as TopicId[]).find((t) => !(t === "water" && plants) && w.some((x) => TOPIC_WORDS[t].has(x))) ?? null;
}

/** The catalogue features the text names, by their keywords. A timer, and the minutes that go with it, is not a clock. */
export function featuresNamed(text: string): FeatureId[] {
  const all = words(text);
  const timer = all.some((x) => TIMER.has(x));
  const w = timer ? all.filter((x) => !TIMER.has(x) && !DURATION.has(x)) : all;
  return FEATURE_IDS.filter((id) => FEATURES[id].keywords.some((k) => w.some((x) => x === k || x.startsWith(k))));
}

/** Does the clause ask for anything once the filler is gone? */
export const asksSomething = (clause: string): boolean => words(clause).some((x) => !FILLER.has(x) && !STYLE.has(x));

const RELATIVE = /\b(?:that|which|who|with)\b/i;
/** The parts of a clause that name a feature somewhere which are about something else: "a clock that plays my Spotify" → "plays my Spotify". */
export function strayParts(clause: string): string[] {
  return clause
    .split(RELATIVE)
    .map((p) => p.trim())
    .filter((p) => p && !featuresNamed(p).length && (namesTimer(p) || !topicIn(p)) && words(p).some((x) => !FILLER.has(x) && !STYLE.has(x) && !SOFT.has(x)));
}
