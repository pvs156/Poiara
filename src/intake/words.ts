/** Word matching shared by the sentence mapper and the intake. Pure: no store, no UI. */
import { FEATURES } from "@/catalog/features";
import { FEATURE_IDS, type FeatureId } from "@/model/ids";

const set = (s: string) => new Set(s.split(" "));

export const words = (s: string): string[] => s.toLowerCase().match(/[a-z0-9'-]+/g) ?? [];

/** Words that ask for nothing on their own. */
const FILLER = set(
  "a an the i my me want need would like some something that which who with for to of on in it its is be and or desk robot bot little small tiny cute friendly gadget device thing build make which gives give show shows can could also few other things but so because please just only i'm im am i'd i'll we you your hi hello hey thanks",
);
const STYLE = set("style styled looks look retro tv vintage shaped pod rounded classic");
/** The noun a sentence starts from ("a small buddy that …") and loose praise or places ("looks nice on my shelf"). */
const SOFT = set(
  "buddy companion friend pal helper assistant mate pet box cube toy character creature gift one really very nice good great cool pretty simple easy fun big small bright modern clean lovely beautiful sits sit stands lives fits goes at by next near home office work room bedroom kitchen table shelf desktop red orange yellow green blue purple pink white black grey gray colour color coloured colored case body shell helps help keeps keep lets let",
);
/** People the bot is for, and everyday words around a habit ("take more breaks", "stay awake"): not things to build. */
const PEOPLE = set("grandma grandpa grandmother grandfather grandparents mum mom mother dad father parents wife husband partner son daughter kid kids child children family friends boss colleague colleagues student students people someone everyone person");
const HABIT = set(
  "take takes taking get gets getting have has had stay stays staying be being been do does make makes making go going feel feeling remember forget forgetting stop stops stopping avoid motivate motivates encourage encourages nudge nudges push pushes tell tells support supports improve improves boost boosts manage start starts starting awake up out alone more less enough better well longer harder faster often regular regularly healthy daily every each day days all early late again always while during when aid coach call intake routine routines habit habits session sessions goal goals",
);

/** How a timer is named in the "left out" list when the sentence has no words of its own for it. */
export const TIMER_NAME = "a countdown or pomodoro timer";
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

/** The endings a keyword may have ("clocks", "watches", "nodded", "talking"). A longer word is another word: a headphone is not a head. */
const inflects = (x: string, k: string): boolean => {
  if (!x.startsWith(k)) return false;
  const end = x.slice(k.length);
  return /^(?:|'?s|es|d|ed|ing)$/.test(end) || (end[0] === k[k.length - 1] && /^.(?:ed|ing)$/.test(end));
};
const keywordOf = (x: string, id: FeatureId): boolean => FEATURES[id].keywords.some((k) => inflects(x, k));

/** Keywords that only say which kind of thing is meant when one of these follows: "a mic stand" is a stand. */
const KIND_OF = set("mic mics microphone watch head face eye eyes ring tap press motion sound noise button speaker wave");
const OTHER_THING = set("stand stands holder holders charger mount dock rack hook mask lamp light lights sensor sensors fan fountain bar");
const NOISE_COLOR = set("white pink brown");
/** "motion-activated", "noise-cancelling": how something works, not what it does. */
const HOW = /-(?:\w+ed|\w+ing|like|proof|free|style)$/;

/**
 * Keywords with everyday meanings. A head is on every robot: it asks for nodding only with a word that moves it. Loud is
 * how an alarm is, unless something is said out loud. My neighbours hear things; the bot listens when it hears me.
 */
const NODS = /\b(?:nod|tilt|mov|wave|motion|turn|shak|wobbl)\w*/i;
const HEARS = /\b(?:hears?|hearing)\s+(?:me|us|my|what\s+i|voices?|commands?)\b/i;
function meant(x: string, text: string): boolean {
  if (/^heads?$/.test(x)) return NODS.test(text);
  if (/^loud(?:ly|er)?$/.test(x)) return !/\b(?:alarm|beep|ring|buzz|chime|please|wake)\w*/i.test(text);
  if (/^hear(?:s|ing)?$/.test(x)) return HEARS.test(text);
  return true;
}

function named(text: string): FeatureId[] {
  const all = words(text);
  const timer = all.some((x) => TIMER.has(x));
  const w = all.flatMap((x, i) => {
    if (timer && (TIMER.has(x) || DURATION.has(x))) return [];
    if (!meant(x, text)) return [];
    if (KIND_OF.has(x) && OTHER_THING.has(all[i + 1])) return [];
    if (x === "noise" && NOISE_COLOR.has(all[i - 1])) return [];
    if (!x.includes("-")) return [x];
    const parts = x.split("-");
    return [x, ...(HOW.test(x) ? parts.slice(-1) : parts)];
  });
  return FEATURE_IDS.filter((id) => w.some((x) => keywordOf(x, id)));
}

/** Looks, and when something happens: they name a feature only when the text asks for nothing else. */
const IN_PASSING = /\bcute\b|\bscheduled\b|\b(?:on|by)\s+(?:(?:a|the|my)\s+)?schedule\b|\b(?:on|at)\s+(?:(?:a|the|my)\s+)?(?:(?:same|right|set)\s+)?time\b|\b(?:every|each|per)\s+(?:(?:\d+|few|other|couple\s+of)\s+)?(?:hour|minute)s?\b/gi;

/**
 * The catalogue features the text names, by their keywords. A timer, and the minutes that go with it, is not a clock,
 * and "a cute lamp" or "waters my plants on schedule" asks for no face and no reminders.
 */
export function featuresNamed(text: string): FeatureId[] {
  const all = named(text);
  const rest = text.replace(IN_PASSING, " ");
  return rest === text || !all.length || named(rest).length || !asksSomething(rest) ? all : [];
}

/** Words that name something to build or do, once filler, praise, people and habits are gone. */
const contentOf = (text: string): string[] =>
  words(text.replace(/\bon track\b/gi, " ")).filter((x) => !FILLER.has(x) && !STYLE.has(x) && !SOFT.has(x) && !PEOPLE.has(x) && !HABIT.has(x));

/** Does the clause ask for anything once those are gone? */
export const asksSomething = (clause: string): boolean => contentOf(clause).length > 0;

const NEGATOR = set("without no not never neither nor don't dont doesn't doesnt won't can't cannot isn't isnt aren't arent wasn't wasnt shouldn't shouldnt");
/** May stand between "doesn't" and what it denies: "doesn't make any noise". */
const BETWEEN = set("a an the any its it to make need want have show use be too very");

/** The text without what the person says they don't want: "a clock without sound" → "a clock". */
export function dropDenied(text: string): string {
  // phones type "isn’t" with a curly apostrophe
  const tokens = [...text.matchAll(/[a-z0-9'’-]+/gi)].map((m) => ({ w: m[0].toLowerCase().replace(/’/g, "'"), at: m.index, end: m.index + m[0].length }));
  const cuts: [number, number][] = [];
  for (let i = 0; i < tokens.length; i++) {
    if (!NEGATOR.has(tokens[i].w)) continue;
    // "no lamp" denies whatever follows; "can't focus" and "don't let me forget" deny a thing only when it is a feature
    const plain = tokens[i].w === "without" || tokens[i].w === "no";
    let last = -1;
    let j = i + 1;
    for (;;) {
      while (j < tokens.length && BETWEEN.has(tokens[j].w)) j++;
      const start = j;
      while (j < tokens.length && featuresNamed(tokens[j].w).length) j++;
      if (j === start && plain && j < tokens.length && !topicIn(tokens[j].w)) j++;
      if (j === start) break;
      last = j - 1;
      if (tokens[j]?.w !== "or") break;
      j++;
    }
    if (last < 0) continue;
    cuts.push([tokens[i].at, tokens[last].end]);
    i = last;
  }
  return cuts.reduceRight((s, [from, to]) => `${s.slice(0, from)} ${s.slice(to)}`, text);
}

/* ---------- What is left out ---------- */

/** Things people ask a desk gadget to be or have, and things they ask it to do, that Poiara has no part for. */
const THINGS = set("lamp light lights camera radio fan heater thermometer sensor charger projector player printer fountain stand holder vacuum drone weather");
const ACTS = /^(?:track|measur|detect|monitor|block|count|log|sens|pour|brew|dispens|refill|fill|boil|heat|play|follow|control|send|film|record|scan|correct|analy[sz]|check|stream|sing|danc|clean|bring|fetch|carr|deliver|serv)(?:s|es|e|ed|ing|y|ies)?$/;
/** Does the text name one of those things? */
export const namesThing = (text: string): boolean => words(text).some((x) => THINGS.has(x));
/** Does the text start by asking for something to be done that Poiara has no part for? */
export const asksToDo = (text: string): boolean => ACTS.test(words(text)[0] ?? "");
/** What Poiara can't do, said in the same words as a feature it has: "a bluetooth speaker", "a clock radio". */
const EXTRA =
  /(?<!(?:\bnot|\bnon|n't)[\s-]+(?:an?\s+)?)\b(?:(?:solar|battery|batteries)(?:[\s-](?:powered|operated|run|backup))?|rechargeable|cordless|wireless|bluetooth|touch[\s-]?screen|(?:water|splash|weather)[\s-]?(?:proof|resistant)|weather|temperature|humidity|radio|projector|projection|camera|gps|lamp|heater|thermometer|sensor|charger|fountain|vacuum|drone|music|spotify|podcasts?)\b(?![\s-]+(?:styled?|looks?|shaped)\b)/gi;
/** Words with other everyday meanings ("light blue", "stand on my desk") count only right after the feature: "a clock light". */
const AFTER_FEATURE = set("light lights fan stand holder player printer");

const PERSON = set("me my i us our you your he she him her them their");
const HELP = set("help helps helping keep keeps let lets get gets make makes improve improves");
/** Topic words that are something a person does, and so take an object: "study math". */
const DOING = set("focus focusing focused concentrate concentrating study studying revise revising stretch stretching drink drinking hydrate rest wake wakes waking");
const isTopicWord = (w: string): boolean => Object.values(TOPIC_WORDS).some((t) => t.has(w));

/** Every word the text turns on is a topic word: "help me focus", but not "help me focus on my thesis". */
export const onlyTopics = (text: string): boolean => contentOf(text).every(isTopicWord);

const WANT = /^\s*(?:(?:i|we)(?:'d| would)?\s+(?:also\s+|really\s+)*(?:want|need|like|love)|(?:i'm|i am|we're)\s+looking\s+for)\b/i;
const ABOUT_ME = /^\s*(?:i|i'm|im|i've|we|we're|my|our)\b/i;
const PURPOSE = /\b(to|for|when|whenever|while|because|if|so|during|until|before|after)\b/i;
const PLACE = /\b(?:in|on|at|by|from|of|about|into|through|between|over)\b/i;

/** In words about a topic, what is asked for that is not the topic: "a morning coffee maker", but not "help me study math". */
function besideTopic(part: string): string[] {
  const out: string[] = [];
  const bits = part.replace(WANT, " ").split(PURPOSE);
  for (let i = 0; i < bits.length; i += 2) {
    const joiner = i ? bits[i - 1].toLowerCase() : "";
    const bit = bits[i].trim();
    // "for my mornings", "when I study": why it is wanted, not what
    if (!bit || (joiner && joiner !== "to") || ABOUT_ME.test(bit)) continue;
    const said = words(bit.split(PLACE)[0]);
    const content = contentOf(said.join(" ")).filter((x) => !TIMER.has(x));
    const at = said.findIndex(isTopicWord);
    if (at >= 0 && !said.some((x) => ACTS.test(x))) {
      if (DOING.has(said[at]) && (joiner === "to" || said.some((x) => PERSON.has(x)) || said.slice(0, at).some((x) => HELP.has(x)))) continue;
      // the last word says what it is: "screen breaks" are breaks, "a break room sign" is a sign
      const last = content[content.length - 1];
      if (last && isTopicWord(last)) continue;
    }
    if (content.length) out.push(bit);
  }
  return out;
}

/** In words that name a feature, what is asked for that Poiara can't do. What it is wanted for is not looked at: "a clock for my solar cabin". */
function besideFeature(part: string): string[] {
  const bits = part.replace(WANT, " ").split(PURPOSE);
  const last = bits.findIndex((b, i) => i % 2 === 0 && featuresNamed(b).length > 0);
  const out: string[] = [];
  for (let i = 0; i <= Math.max(0, last); i += 2) {
    // Two of them side by side are one: "wireless bluetooth".
    const found: { from: number; to: number }[] = [];
    for (const m of bits[i].matchAll(EXTRA)) {
      const prev = found[found.length - 1];
      if (prev && !bits[i].slice(prev.to, m.index).trim()) prev.to = m.index + m[0].length;
      else found.push({ from: m.index, to: m.index + m[0].length });
    }
    out.push(...found.map((f) => bits[i].slice(f.from, f.to)));
    const said = words(bits[i]);
    out.push(...said.filter((x, n) => n > 0 && AFTER_FEATURE.has(x) && featuresNamed(said[n - 1]).length > 0));
  }
  return out;
}

const LOOKS = /\b(?:look|looks|style|finish|vibe|feel)\s*$/i;
const BOT = set("robot bot device gadget thing buddy companion pal helper one something toy character creature tv pod");

/** The parts of a clause that are about something else than the feature or topic it names: "a clock that plays my Spotify" → "plays my Spotify". */
function strayParts(clause: string): string[] {
  const bits = clause.split(/\b(that|which|who|with)\b/i);
  const out: string[] = [];
  for (let i = 0; i < bits.length; i += 2) {
    const part = bits[i].trim();
    if (!part) continue;
    if (i && bits[i - 1].toLowerCase() === "who") {
      // "my grandma who lives alone" is about her; "a clock who plays music" is about the clock
      const before = words(bits[i - 2]).pop() ?? "";
      if (!BOT.has(before) && !featuresNamed(before).length) continue;
    }
    if (featuresNamed(part).length) {
      if (namesTimer(part)) out.push(TIMER_NAME);
      out.push(...besideFeature(part));
    } else if (topicIn(part) === "timer") out.push(part);
    else if (topicIn(part)) out.push(...besideTopic(part));
    else if (!LOOKS.test(part) && asksSomething(part)) out.push(part);
  }
  return out;
}

/** Wishes for someone, not something: they get a face to look at. */
const SOMEONE = /\b(?:company|companion(?:ship)?|lonely|loneliness|a\s+(?:pet|friend|buddy)|present\s+for|surprise\s+me|cute\s+(?:robot|bot|thing|one|little\s+\w+)|something\s+cute|cheer\s+me\s+up)\b/i;
export const wantsSomeone = (text: string): boolean => SOMEONE.test(text);
/** "My desk is so boring", "my partner bought me one": about the person's life, not a wish. Something Poiara lacks still counts. */
const aboutMe = (clause: string): boolean => (ABOUT_ME.test(clause) || /^\s*(?:because|since|so\s+(?:go|be|i)|as\s+i|(?:he|she|they)(?:'s|\s+(?:is|are|loves?|likes?|hates?|forgets?|keeps?|always|never|needs?)))\b/i.test(clause)) && !WANT.test(clause) && !words(clause).some((x) => THINGS.has(x)) && !new RegExp(EXTRA.source, "i").test(clause);

const REMIND = /\bremind(?:s|ing)?\b/i;

/** What one clause asks for that Poiara can't do, in the person's words. */
export function leftOut(clause: string): string[] {
  const remind = clause.match(REMIND);
  if (remind) {
    // What follows is what to be reminded of, whatever it is. Only "with a lamp" is about the bot again.
    const after = clause.slice(remind.index! + remind[0].length);
    return [...strayParts(clause.slice(0, remind.index)), ...after.split(/\bwith\b/i).slice(1).map((p) => p.trim()).filter((p) => namesTimer(p) || words(p).some((x) => THINGS.has(x)))];
  }
  const topic = topicIn(clause);
  if (!topic && !featuresNamed(clause).length) return asksSomething(clause) && !aboutMe(clause) ? [clause] : [];
  const out = strayParts(clause);
  // beside another topic ("help me focus with a timer") the timer goes by its full name
  return topic && topic !== "timer" && namesTimer(clause) ? [...out.filter((p) => !namesTimer(p)), TIMER_NAME] : out;
}

/** How a clause starts a list of reminders ("remind me to …", "reminds me of …"), or null. */
export function remindsOf(clause: string): "to" | "of" | null {
  const remind = clause.match(REMIND);
  const link = remind && clause.slice(remind.index! + remind[0].length).match(/\b(to|of|about|when|that|every|before|at)\b/i);
  return link ? (link[1].toLowerCase() === "to" ? "to" : "of") : null;
}

/** Words after a plural noun, which a verb's object never starts with: "meetings at work", not "plays music". */
const AFTER_NOUN = set("at on in of for with to about from before after today tomorrow tonight twice once daily weekly every each this next");

/** After "remind me to stretch", is this clause another request ("plays music", "a lamp") and not the next reminder ("drink water")? */
export function startsAnew(clause: string, list: "to" | "of"): boolean {
  const [first = "", second] = words(clause);
  if (["it", "has", "with", "that", "which"].includes(first)) return true;
  if (first === "a" || first === "an") return namesTimer(clause) || words(clause).some((x) => THINGS.has(x));
  if (list === "of" && ACTS.test(first)) return true;
  return first.length > 3 && /[^s'u]s$/.test(first) && (ACTS.test(first) || (second !== undefined && !AFTER_NOUN.has(second)));
}
