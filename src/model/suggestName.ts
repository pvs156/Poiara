/** A short name for a design nobody has named: "Silent stretch TV" when the request says enough, else its first words. Pure. */
import type { StyleId } from "./ids";
import type { ProjectDoc } from "./project";

const BODY: Record<StyleId, string> = { "rounded-cube": "bot", "retro-tv": "TV", pod: "Pod" };
const MAX = 40;
const SMALL = new Set("a an the to my your our of for and on in at some up out go take do have".split(" "));

/** Words a name can't end on. */
const LOOSE = new Set("a an the and or but that which who with for to of in on at by my your it is when so".split(" "));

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

export function suggestName(doc: ProjectDoc): string {
  const rule = doc.behavior?.rules.find((r) => doc.brief?.rules.some((b) => b.ruleId === r.id));
  const message = rule?.do.flatMap((a) => (a.kind === "message" ? [a.text] : []))[0];
  if (!message) return firstWords(doc.prompt);
  const about = message.toLowerCase().split(/\s+/).filter((w) => !SMALL.has(w)).slice(0, 2).join(" ") || message.toLowerCase();
  const silent = doc.brief!.exclude.some((e) => e.what === "sound");
  const name = `${silent ? "Silent " : ""}${about} ${BODY[doc.shell.styleId]}`;
  return firstWords(name[0].toUpperCase() + name.slice(1));
}
