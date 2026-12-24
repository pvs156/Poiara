/** A short name for a design nobody has named: what it is for ("Silent stretch TV"), else what it does ("Talking clock"). Pure. */
import type { FeatureId, StyleId } from "./ids";
import type { ProjectDoc } from "./project";

const BODY: Record<StyleId, string> = { "rounded-cube": "bot", "retro-tv": "TV", pod: "Pod" };
const MAX = 40;
const SMALL = new Set("a an the to my your our of for and on in at some up out go take do have time it's its is be you i".split(" "));

/** Words a name can't end on. */
const LOOSE = new Set("a an the and or but that which who with for to of my your".split(" "));

/** The first words, never cut inside one. */
export function firstWords(text: string, max = MAX): string {
  const t = text.trim().replace(/\s+/g, " ");
  if (t.length <= max) return t;
  const cut = t.slice(0, max + 1);
  const words = (/\s/.test(cut) ? cut.replace(/\s+\S*$/, "") : t.slice(0, max)).split(" ");
  // "A clock with a face that" stops at "A clock with a face".
  while (words.length > 1 && LOOSE.has(words.at(-1)!.toLowerCase())) words.pop();
  return words.join(" ").replace(/[\s,.;:!?-]+$/, "");
}

/** What a robot has room for. */
const SHORT = 24;
/** A robot has room for 24 letters: "Silent ", these and " bot". */
const LONG = 14;

/** "Talking clock", "Reminder TV", "Friendly Pod". */
function fromWhatItDoes(doc: ProjectDoc): string {
  const on = (id: FeatureId): boolean => doc.features.some((f) => f.enabled && f.id === id);
  const body = BODY[doc.shell.styleId];
  const talks = on("speech") || on("voice");
  if (on("clock") && !on("reminders")) return `${talks ? "Talking clock" : on("face") ? "Friendly clock" : "Desk clock"}${body === "bot" ? "" : ` ${body}`}`;
  return `${talks ? "Talking" : on("reminders") ? "Reminder" : on("nod") ? "Nodding" : on("face") ? "Friendly" : on("alarm-sound") ? "Beeping" : "Little"} ${body}`;
}

export function suggestName(doc: ProjectDoc): string {
  const rule = doc.behavior?.rules.find((r) => doc.brief?.rules.some((b) => b.ruleId === r.id));
  const message = rule?.do.flatMap((a) => (a.kind === "message" ? [a.text] : []))[0];
  // "Desk clock" is a name as it is; a sentence is not.
  const typed = doc.prompt.trim();
  if (!message) return doc.parts.length && (!typed || typed.length > SHORT) ? fromWhatItDoes(doc) : firstWords(typed);
  const telling = (message.toLowerCase().match(/[\p{L}\d'-]+/gu) ?? []).filter((w) => !SMALL.has(w)).slice(0, 2);
  if (telling.join(" ").length > LONG) telling.pop();
  const about = telling.join(" ").slice(0, LONG);
  if (!about) return fromWhatItDoes(doc);
  const silent = doc.brief!.exclude.some((e) => e.what === "sound");
  const name = `${silent ? "Silent " : ""}${about} ${BODY[doc.shell.styleId]}`;
  return firstWords(name[0].toUpperCase() + name.slice(1));
}
