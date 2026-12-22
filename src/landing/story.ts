/** The landing scroll story: pure timeline maths and chapter facts (no React, no three). */

export type ChapterId = "hero" | "shape" | "wire" | "code" | "build";

export const CHAPTERS: { id: ChapterId; word: string; n: string; title: string; body: string; /** For a body that can't nod. */ still?: { word?: string; body?: string } }[] = [
  { id: "hero", word: "NOD", n: "", title: "", body: "", still: { word: "SMILE" } },
  { id: "shape", word: "SHAPE", n: "01", title: "Shape it.", body: "Poiara sizes a printable body around the parts you need, and checks its pieces against your printer." },
  { id: "wire", word: "WIRE", n: "02", title: "Wire it.", body: "Every wire, pin to pin, shown in 3D before you touch a thing." },
  { id: "code", word: "CODE", n: "03", title: "Code it.", body: "The code is set up for your parts and installed from your browser." },
  { id: "build", word: "BUILD", n: "04", title: "Build it.", body: "Print it, put it together, and it's yours. It tells the time and nods at you.", still: { body: "Print it, put it together, and it's yours. It tells the time and smiles at you." } },
];

type Chapter = (typeof CHAPTERS)[number];
/** The big word and the text, for a body that nods or one that can't. */
export const wordOf = (c: Chapter, nods: boolean): string => (nods ? c.word : (c.still?.word ?? c.word));
export const bodyOf = (c: Chapter, nods: boolean): string => (nods ? c.body : (c.still?.body ?? c.body));

/** Where each chapter starts, as scroll progress. */
export const STARTS = [0, 0.12, 0.38, 0.58, 0.78];
/** Where each chapter has fully settled: the rail and reduced motion jump here. */
export const REST = [0, 0.33, 0.56, 0.77, 0.99];

const clamp = (x: number) => Math.min(1, Math.max(0, x));
const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
/** 0 before a, 1 after b, eased in between. */
export const seg = (p: number, a: number, b: number) => ease(clamp((p - a) / (b - a)));

export function chapterAt(p: number): number {
  let c = 0;
  STARTS.forEach((s, i) => {
    if (p >= s) c = i;
  });
  return c;
}

export type StoryState = {
  p: number;
  chapter: number;
  /** Shell pieces flown apart. */
  apart: number;
  /** Parts floated out of their mounts. */
  out: number;
  /** Shell faded to a ghost. */
  ghost: number;
  wired: number;
  /** Screen awake. */
  alive: number;
  /** Camera moved in close. */
  zoom: number;
  typed: number;
  /** Progress through the closing nod (0 and 1 both mean at rest). */
  nod: number;
};

export function storyState(rawP: number, reduced = false): StoryState {
  const chapter = chapterAt(clamp(rawP));
  const p = reduced ? REST[chapter] : clamp(rawP);
  return {
    p,
    chapter,
    // The shell closes again as it ghosts, so wiring and code happen inside a see-through bot.
    apart: seg(p, 0.12, 0.3) - seg(p, 0.36, 0.46),
    out: seg(p, 0.14, 0.3) - seg(p, 0.36, 0.46),
    ghost: seg(p, 0.36, 0.42) - seg(p, 0.8, 0.86),
    wired: seg(p, 0.42, 0.54),
    alive: seg(p, 0.6, 0.66),
    zoom: seg(p, 0.38, 0.46) - seg(p, 0.8, 0.88),
    typed: seg(p, 0.6, 0.75),
    nod: reduced ? 0 : seg(p, 0.93, 0.98),
  };
}

/** Scroll offset inside the track that puts chapter i at rest. */
export function restScroll(i: number, trackHeight: number, viewportHeight: number): number {
  return REST[i] * Math.max(0, trackHeight - viewportHeight);
}

export type FactData = { styleName: string; size: [number, number, number]; pieces: number; parts: number; wires: number; solder: string; lines: number; guideSteps: number; /** The bed its own pieces need, and its print time. */ bed: string; printTime: string; handsOn: string };

/** The small facts table beside each chapter. Real numbers only. */
export function factsFor(id: ChapterId, d: FactData): [string, string][] {
  switch (id) {
    case "shape":
      return [["Printed pieces", String(d.pieces)], ["Body", d.styleName], ["Size", `${d.size[0]} × ${d.size[1]} × ${d.size[2]} mm`]];
    case "wire":
      return [["Parts", String(d.parts)], ["Wires", String(d.wires)], ["Soldering", d.solder]];
    case "code":
      return [["Lines of code", String(d.lines)], ["Board", "ESP32-S3"], ["Install", "From Chrome or Edge"]];
    case "build":
      return [["Guide steps", String(d.guideSteps)], ["Printer bed", `At least ${d.bed}`], ["Print time", `${d.printTime}, estimate`], ["Hands-on time", d.handsOn]];
    default:
      return [];
  }
}
