/** What the first sentence asks for. Pure. */
import type { MapResult } from "@/ai/mapPrompt";
import type { FeatureId, StyleId } from "@/model/ids";
import { clarify, TIMER, type Ambiguity } from "./clarify";
import { statedAnswers, type Answers } from "./extract";
import { asksSomething, namesTimer, strayParts, topicIn } from "./words";

export type Intent = {
  features: FeatureId[];
  /** In the person's words. */
  unsupported: string[];
  /** Set when the sentence could mean several things Poiara can do. */
  ambiguity: Ambiguity | null;
  answers: Answers;
  styleId: StyleId;
};

const MAX_UNSUPPORTED = 20;
const MAX_CHARS = 200;

function tidy(list: string[]): string[] {
  const seen = new Set<string>();
  return list
    .map((u) => u.trim().slice(0, MAX_CHARS))
    .filter((u) => u && !seen.has(u.toLowerCase()) && seen.add(u.toLowerCase()))
    .slice(0, MAX_UNSUPPORTED);
}

/** In an ambiguous sentence the topic itself is what the card asks about; a timer or anything else is still left out. */
function besideTopic(clause: string): string[] {
  if (!topicIn(clause)) return [clause];
  const onlyTimer = topicIn(clause) === "timer";
  return [...strayParts(clause).filter((p) => !namesTimer(p)), ...(namesTimer(clause) ? [onlyTimer ? clause : TIMER] : [])];
}

/** `map` is the mapper's answer (Claude's or the rules'). The clarify table is read first and wins over it. */
export function readIntent(prompt: string, map: MapResult): Intent {
  const { answers } = statedAnswers(prompt);
  const ambiguity = clarify(prompt);
  // A limit the person stated ("under $40") is an answer, not a feature Poiara lacks.
  const asked = map.unsupported.filter((u) => asksSomething(statedAnswers(u).rest));
  return {
    features: ambiguity ? [] : map.features,
    unsupported: tidy(ambiguity ? asked.flatMap(besideTopic) : asked),
    ambiguity,
    answers,
    styleId: map.styleId,
  };
}
