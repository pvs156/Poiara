/** What the first sentence asks for. Pure. */
import { fewBlanks } from "./blanks";
import { mapPromptRules, type MapResult } from "@/ai/mapPrompt";
import type { FeatureId, StyleId } from "@/model/ids";
import { clarify, type Ambiguity } from "./clarify";
import { readBrief, wantedFeatures } from "./brief";
import type { Answers } from "./extract";
import { readDays, readTime } from "./when";
import { asksSomething, featuresNamed, leftOut, namesTimer, topicIn } from "./words";

export type Intent = {
  features: FeatureId[];
  /** In the person's words. */
  unsupported: string[];
  /** Set when the sentence could mean several things Poiara can do. */
  ambiguity: Ambiguity | null;
  answers: Answers;
  /** Asked for by name and ruled out in the same breath. */
  blocked: FeatureId[];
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

/**
 * The list without what is about the person or about a topic the clarify table answers ("help me focus"), and with a
 * timer the sentence asks for even when the list forgot it.
 */
function honest(prompt: string, list: string[]): string[] {
  const out = list
    // A limit the person stated ("under $40") is an answer, not a feature Poiara lacks.
    .filter((u) => asksSomething(readTime(readDays(readBrief(u).rest).rest).rest))
    .flatMap((u) => (topicIn(u) && !featuresNamed(u).length ? leftOut(u) : [u]));
  return out.some(namesTimer) ? out : [...out, ...mapPromptRules(prompt).unsupported.filter(namesTimer)];
}

/** `map` is the mapper's answer (Claude's or the rules'). The clarify table is read first and wins over its features. */
export function readIntent(typed: string, map: MapResult): Intent {
  const prompt = fewBlanks(typed);
  const brief = readBrief(prompt);
  // "Help me stretch" could mean several things. "Remind me to stretch at 3 pm" says which.
  const ambiguity = brief.schedules.length ? null : clarify(prompt);
  const { features, blocked } = ambiguity ? { features: [], blocked: [] } : wantedFeatures(map.features, brief);
  const named = featuresNamed(brief.rest);
  return {
    features,
    blocked: blocked.filter((id) => named.includes(id) && !(id === "reminders" && brief.schedules.length)),
    unsupported: tidy(honest(prompt, map.unsupported)),
    ambiguity,
    answers: brief.answers,
    styleId: map.styleId,
  };
}
