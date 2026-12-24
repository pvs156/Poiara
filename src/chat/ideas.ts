/**
 * What to offer when a request changed nothing: a wish too vague to act on ("make it more fun"), or one a planner only
 * said it had done. Each idea is tried on the design first, so a button is never a dead end. Pure.
 */
import { messageOf } from "@/behavior/say";
import { buttonOf } from "@/catalog/roles";
import type { FeatureId } from "@/model/ids";
import { colourName, hexIn, PLASTICS } from "@/model/plastics";
import type { ProjectDoc } from "@/model/project";
import { exclusionsOf } from "@/model/v1/brief";
import { applyEdits, freeTimeFor, type Edit, type SizeParam } from "./edits";

export type IdeaId = "again" | "alarm" | "aloud" | "blue" | "face" | "keep" | "rounder" | "silent" | "smaller" | "bigger" | "yellow";
export type IdeaAction = { kind: "idea"; idea: IdeaId; label: string };

/** `say`: after "I could". */
const IDEAS: Record<IdeaId, { label: string; say: string }> = {
  again: { label: "Repeat the message", say: "show the message again a few minutes later" },
  alarm: { label: "Add an alarm sound", say: "add an alarm sound" },
  aloud: { label: "Say it out loud", say: "have it say its messages out loud" },
  blue: { label: "Make it blue", say: "make it a calm blue" },
  face: { label: "Add a face", say: "give it an animated face" },
  keep: { label: "Keep messages up", say: "keep each message on the screen until someone presses a button" },
  rounder: { label: "Rounder corners", say: "make its corners rounder" },
  silent: { label: "Make it silent", say: "make it silent" },
  smaller: { label: "Make it smaller", say: "make it smaller" },
  bigger: { label: "Make it bigger", say: "make it bigger" },
  yellow: { label: "Make it yellow", say: "make it a bright yellow" },
};

/** What a vague wish is about, and what helps with it, best first. */
const ABOUT: [RegExp, IdeaId[]][] = [
  [/\b(?:calm\w*|gentl\w*|soft\w*|relax\w*|sooth\w*|peace\w*|co[sz]y|subtle|less\s+(?:loud|noisy|annoying|busy)|quiet\w*)\b/i, ["silent", "blue", "rounder"]],
  [/\b(?:notic\w*|deaf|hear\w*|loud\w*|miss(?:es|ed|ing)?|see|sight|visible|spot|obvious|attention|clearer|reliab\w*)\b/i, ["aloud", "alarm", "keep", "again", "yellow"]],
  [/\b(?:small\w*|compact|tiny|narrow\w*|space|portable|cramped)\b/i, ["smaller"]],
  [/\b(?:big\w*|larg\w*|chunk\w*)\b/i, ["bigger"]],
  [/\b(?:fun\w*|cute\w*|personality|friendl\w*|playful|alive|lively|character|kids?|child\w*|happ\w*|silly)\b/i, ["face", "yellow", "aloud", "rounder"]],
];
const ANY: IdeaId[] = ["face", "rounder", "yellow", "smaller", "blue", "bigger"];
/** What a wish to be noticed is met with already. */
const NOTICED: FeatureId[] = ["speech", "alarm-sound"];
const MOST = 2;

const size = (doc: ProjectDoc, by: number, ...params: SizeParam[]): Edit[] => params.map((param) => ({ kind: "set_size", param, value: doc.shell.params[param] + by }));
const paint = (doc: ProjectDoc, hex: string): Edit[] => (colourName(doc.shell.params.color) === colourName(hex) ? [] : [{ kind: "set_color", hex }]);
const feature = (doc: ProjectDoc, id: FeatureId): Edit[] => (doc.features.some((f) => f.id === id && f.enabled) ? [] : [{ kind: "set_features", add: [id], remove: [] }]);

function propose(idea: IdeaId, doc: ProjectDoc): Edit[] {
  const live = (doc.behavior?.rules ?? []).filter((r) => r.on && messageOf(r));
  switch (idea) {
    case "again": {
      const rule = live.find((r) => r.when.kind === "at");
      if (rule?.when.kind !== "at" || live.filter((r) => messageOf(r) === messageOf(rule)).length > 1) return [];
      // Moved as a rule of its own: the one there is stays where it is.
      const time = freeTimeFor(doc, { ...rule, id: "again" });
      return time ? [{ kind: "set_rule", on: true, when: { ...rule.when, time }, do: rule.do }] : [];
    }
    case "alarm":
      return live.flatMap((r): Edit[] => (r.do.length > 3 || r.do.some((a) => a.kind === "sound") ? [] : [{ kind: "set_rule", id: r.id, on: true, when: r.when, do: [...r.do, { kind: "sound", sound: "alarm" }] }]));
    case "aloud":
      return live.some((r) => r.when.kind !== "startup") ? feature(doc, "speech") : [];
    case "keep":
      return live.length && !buttonOf(doc.parts) ? feature(doc, "dismiss-button") : [];
    case "face":
      return feature(doc, "face");
    case "silent":
      return exclusionsOf(doc).includes("sound") || !doc.features.some((f) => f.enabled && (f.id === "speech" || f.id === "alarm-sound")) ? [] : [{ kind: "set_exclusions", add: [{ what: "sound" }], remove: [], origin: "chat" }];
    case "rounder":
      return size(doc, 5, "cornerRadius");
    case "smaller":
      return size(doc, -10, "width", "depth", "height");
    case "bigger":
      return size(doc, 10, "width", "depth", "height");
    case "yellow":
      return paint(doc, PLASTICS.yellow);
    case "blue":
      return paint(doc, PLASTICS.blue);
  }
}

/** The edits of an idea on this design as it is now, or null when it would do nothing here, or not be allowed. */
export function ideaEdits(idea: IdeaId, doc: ProjectDoc): Edit[] | null {
  if (!doc.parts.length) return null;
  const edits = propose(idea, doc);
  if (!edits.length) return null;
  const { doc: next, refused } = applyEdits(doc, edits);
  if (refused.length) return null;
  const [a, b] = [doc.shell.params, next.shell.params];
  // Half a millimetre is no change anyone would see.
  if (edits.every((e) => e.kind === "set_size") && !edits.some((e) => e.kind === "set_size" && Math.abs(a[e.param] - b[e.param]) >= 2)) return null;
  return edits;
}

const either = (xs: string[]): string => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} or ${xs[xs.length - 1]}`);

export type Offer = { /** What it has already that helps with this. */ has: FeatureId[]; text: string; actions: IdeaAction[] };
/** What could be done about a wish that changed nothing. */
export function offerFor(message: string, doc: ProjectDoc): Offer {
  const about = ABOUT.find(([re]) => re.test(message))?.[1] ?? [];
  const works = (ids: IdeaId[]): IdeaId[] => ids.filter((id) => ideaEdits(id, doc));
  // What fits the wish. Only when nothing does, or it is about nothing in particular, what suits any robot.
  const fit = works(about);
  // Never the opposite of what was asked for.
  const ids = (fit.length ? fit : works(ANY.filter((id) => !(id === "smaller" && about.includes("bigger")) && !(id === "bigger" && about.includes("smaller"))))).slice(0, MOST);
  const on = doc.features.filter((f) => f.enabled).map((f) => f.id);
  return {
    has: about.includes("again") ? NOTICED.filter((id) => on.includes(id)) : [],
    text: ids.length ? `I could ${either(ids.map((id) => IDEAS[id].say))}. ${ids.length > 1 ? "Which would you like?" : "Shall I?"}` : "",
    actions: ids.map((idea) => ({ kind: "idea", idea, label: IDEAS[idea].label })),
  };
}

/** Said when what was asked for by name is so already, or "". */
export function soAlready(message: string, doc: ProjectDoc, edits: Edit[]): string {
  const { color } = doc.shell.params;
  if (edits.some((e) => e.kind === "set_color") && hexIn(message)) return `It is ${colourName(color)} already.`;
  return edits.some((e) => e.kind === "set_rule") ? "It already does that." : "";
}
