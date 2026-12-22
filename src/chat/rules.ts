import { FEATURES } from "@/catalog/features";
import { mapPromptRules, withDependencies } from "@/ai/mapPrompt";
import { STYLES } from "@/geometry/styles";
import { askWhich, clarify, explainUnsupported } from "@/intake/clarify";
import { answerFor, readMessage } from "@/intake/message";
import { FEATURE_IDS, type FeatureId, type StyleId } from "@/model/ids";
import type { ProjectDoc } from "@/model/project";
import type { Edit, SizeParam } from "@/chat/edits";

export const OFFLINE_ANSWER = "I can't answer questions while I'm offline. The Wiring, Code and Build guide tabs explain each step.";

const COLORS: Record<string, string> = {
  red: "#ef4444",
  orange: "#f97316",
  yellow: "#eab308",
  green: "#22c55e",
  blue: "#3b82f6",
  purple: "#a855f7",
  pink: "#ec4899",
  white: "#ffffff",
  black: "#111111",
  grey: "#9ca3af",
  gray: "#9ca3af",
};

const STEP = 5;
const SIZE_WORDS: Record<string, [SizeParam[], number]> = {
  wider: [["width"], STEP],
  narrower: [["width"], -STEP],
  taller: [["height"], STEP],
  shorter: [["height"], -STEP],
  deeper: [["depth"], STEP],
  bigger: [["width", "depth", "height"], STEP],
  larger: [["width", "depth", "height"], STEP],
  smaller: [["width", "depth", "height"], -STEP],
};

const NEGATIVE = new Set(["no", "not", "without", "remove", "drop", "delete", "disable", "lose", "ditch", "skip", "stop", "kill", "don't", "dont", "never", "rid", "off"]);
const POSITIVE = new Set(["add", "include", "with", "enable", "give", "want", "need", "get", "plus", "also", "have"]);
const QUESTION = new Set(["what", "why", "how", "when", "where", "which", "who", "does", "do", "is", "are", "can", "could", "should", "explain", "tell"]);
const SWITCH = new Set(["make", "switch", "change", "use", "go", "turn", "set", "try"]);

const words = (s: string): string[] => s.toLowerCase().match(/[a-z0-9'-]+/g) ?? [];

const STYLE_WORD = "(?:retro|tv|television|vintage|crt|pod|pods|classic|cube|rounded)";
const SWITCH_RE = `(?:${[...SWITCH].join("|")})`;
const BODY_SWITCH = new RegExp(`^${SWITCH_RE}\\s+(?:(?:it|me|to|into|a|an|the)\\s+)*(${STYLE_WORD}(?:\\s+${STYLE_WORD})*)(?:\\s+(?:body|shape|style))?$`);
const BODY_BARE = new RegExp(`^(${STYLE_WORD}(?:\\s+${STYLE_WORD})*)$`);
const COLOR_WORD = `(${Object.keys(COLORS).join("|")})`;
const COLOR_SWITCH = new RegExp(`^(?:(?:${[...SWITCH].join("|")}|paint|colou?r)\\s+(?:(?:it|to|the|my|bot|robot|case|body|shell)\\s+)*)?${COLOR_WORD}$`);

/** A body is named only as the whole clause: "pod", "switch to pod", "make it a retro tv". */
function bodyIn(clause: string[]): StyleId | undefined {
  const m = clause.join(" ").match(BODY_SWITCH) ?? clause.join(" ").match(BODY_BARE);
  if (!m) return undefined;
  const w = m[1].split(" ");
  return w.some((x) => ["pod", "pods"].includes(x)) ? "pod" : w.some((x) => ["retro", "tv", "television", "vintage", "crt"].includes(x)) ? "retro-tv" : "rounded-cube";
}

/** A colour counts only as the whole clause: "blue", "make it blue", "colour it green". */
function colorIn(clause: string[]): string | undefined {
  return clause.join(" ").match(COLOR_SWITCH)?.[1];
}

function featuresIn(clause: string[]): FeatureId[] {
  return FEATURE_IDS.filter((id) => FEATURES[id].keywords.some((k) => clause.some((x) => x === k || x.startsWith(k))));
}

const list = (xs: string[]): string => (xs.length <= 1 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/** Simple commands for when no AI is available: same word-matching style as mapPromptRules. */
export function chatRules(message: string, doc: ProjectDoc): { reply: string; edits: Edit[]; source: "rules" } {
  const offline = { reply: OFFLINE_ANSWER, edits: [] as Edit[], source: "rules" as const };

  if (doc.parts.length === 0) {
    const said = readMessage(message);
    if (said.kind !== "request") return { ...offline, reply: answerFor(said) };
    const m = mapPromptRules(said.text);
    const unclear = clarify(said.text);
    if (unclear) return { ...offline, reply: askWhich(unclear) };
    if (m.features.length === 0 && m.unsupported.length > 0) return { ...offline, reply: explainUnsupported(m.unsupported) };
    const names = m.features.map((f) => FEATURES[f].name.toLowerCase());
    const reply = `Started a ${STYLES[m.styleId].name} body${names.length ? ` with: ${list(names)}` : ""}.${m.unsupported.length ? ` I couldn't do: ${list(m.unsupported)}.` : ""}`;
    const edits: Edit[] = [{ kind: "set_body", styleId: m.styleId }, ...(m.features.length ? [{ kind: "set_features" as const, add: m.features, remove: [] }] : [])];
    return { reply, edits, source: "rules" };
  }

  const text = message.trim();
  const all = words(text);
  if (!all.length) return offline;

  const rename = text.match(/\b(?:call it|name it|rename (?:it )?(?:to )?|rename to)\s+(.+)$/i);
  if (rename) {
    const name = rename[1].trim().replace(/[.!?\s]+$/, "").slice(0, 60);
    if (name) return { reply: `Renamed it to "${name}".`, edits: [{ kind: "rename", name }], source: "rules" };
  }

  if (text.endsWith("?") || QUESTION.has(all[0])) return offline;

  const edits: Edit[] = [];
  const said: string[] = [];

  const add = new Set<FeatureId>();
  const remove = new Set<FeatureId>();
  const clauses = text.split(/,|;|\band\b|\.|\balso\b|\bbut\b/i).map(words).filter((c) => c.length);
  let mode: "add" | "remove" | undefined;
  for (const clause of clauses) {
    if (clause.some((x) => NEGATIVE.has(x))) mode = "remove";
    else if (clause.some((x) => POSITIVE.has(x))) mode = "add";
    const ids = featuresIn(clause);
    if (!ids.length || !mode) continue;
    if (mode === "remove") ids.forEach((id) => remove.add(id));
    else withDependencies(ids).forEach((id) => add.add(id));
  }
  if (add.size || remove.size) {
    edits.push({ kind: "set_features", add: FEATURE_IDS.filter((id) => add.has(id) && !remove.has(id)), remove: FEATURE_IDS.filter((id) => remove.has(id)) });
    if (add.size) said.push(`adding ${list([...add].map((id) => FEATURES[id].name.toLowerCase()))}`);
    if (remove.size) said.push(`removing ${list([...remove].map((id) => FEATURES[id].name.toLowerCase()))}`);
  }

  for (const clause of clauses) {
    const style = bodyIn(clause);
    if (!style) continue;
    edits.push({ kind: "set_body", styleId: style });
    said.push(`switching to the ${STYLES[style].name} body`);
  }

  for (const w of all) {
    const s = SIZE_WORDS[w];
    if (!s) continue;
    for (const param of s[0]) edits.push({ kind: "set_size", param, value: doc.shell.params[param] + s[1] });
    said.push(`making it ${w}`);
  }

  for (const clause of clauses) {
    const color = colorIn(clause);
    if (!color) continue;
    edits.push({ kind: "set_color", hex: COLORS[color] });
    said.push(`colouring it ${color}`);
  }

  if (!edits.length) return offline;
  const sentence = list(said);
  return { reply: `Okay, ${sentence}.`, edits, source: "rules" };
}
