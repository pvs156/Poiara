import { fewBlanks } from "@/intake/blanks";
import { FEATURES } from "@/catalog/features";
import { mapPromptRules, withDependencies } from "@/ai/mapPrompt";
import { STYLES } from "@/geometry/styles";
import { askWhich, clarify, explainUnsupported } from "@/intake/clarify";
import { readBrief } from "@/intake/brief";
import { answerFor, readMessage } from "@/intake/message";
import { featuresNamed } from "@/intake/words";
import { FEATURE_IDS, type FeatureId, type StyleId } from "@/model/ids";
import { hexIn } from "@/model/plastics";
import type { ProjectDoc } from "@/model/project";
import { readName } from "@/intake/name";
import { fixSpelling, notEnglish, ONLY_ENGLISH } from "@/intake/spelling";
import { factAnswer } from "./facts";
import { readKept } from "./kept";
import { isPraise, YOURE_WELCOME } from "./talk";
import type { Edit, SizeParam } from "@/chat/edits";

/** For what the word rules make nothing of: a request, a question, another language. */
export const OFFLINE_ANSWER = "I didn't get that one. Try it in other words, such as \"make it blue\", \"add a face\" or \"remind me to stretch at 3 pm\".";
export const OFFLINE_QUESTION = "I can't answer that one right now. Ask me about the cost, the parts, the size, printing, power, Wi-Fi or building it.";

/** Something to be told, and no time for it. */
const NO_TIME = "What time? Say it with one, such as \"remind me to stretch at 3 pm\" or \"at 9 pm on weekdays\".";
const TO_TELL = /\bremind\s+(?:me|us|him|her|them|my)\b|\b(?:tell|alert)\s+(?:me|us|him|her|them)\s+(?:when|to)\b/i;

/** Named alone. With "dark" or "navy" before them, `hexIn` knows them. */
const COLORS: Record<string, string> = { red: "#ef4444", orange: "#f97316", yellow: "#eab308", green: "#22c55e", blue: "#3b82f6", purple: "#a855f7", pink: "#ec4899", white: "#ffffff", black: "#111111", grey: "#9ca3af", gray: "#9ca3af" };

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
  rounder: [["cornerRadius"], STEP],
  softer: [["cornerRadius"], STEP],
  curvier: [["cornerRadius"], STEP],
  boxier: [["cornerRadius"], -STEP],
  squarer: [["cornerRadius"], -STEP],
};

const NEGATIVE = new Set(["no", "not", "without", "remove", "drop", "delete", "disable", "lose", "ditch", "skip", "stop", "kill", "don't", "dont", "never", "rid", "off"]);
const POSITIVE = new Set(["add", "include", "with", "enable", "give", "want", "need", "get", "plus", "also", "have", "keep"]);
const QUESTION = new Set(["what", "why", "how", "when", "where", "which", "who", "does", "do", "is", "are", "can", "could", "should", "explain", "tell"]);
const SWITCH = new Set(["make", "switch", "change", "use", "go", "turn", "set", "try"]);

/** "Make it nod", "let it beep". */
const LETS = /\b(?:make|let|have)\s+(?:it|him|her)\b/i;
const SMALLEST = /\bas\s+(?:small|tiny|little)\s+as\s+(?:possible|it\s+gets|you\s+can)\b|\b(?:the\s+)?smallest\b/i;
const NOT_TV = /\b(?:don't|do\s+not|not)\s+(?:like|want|love)\s+(?:the|this|that)\s+(?:retro\s+)?(?:tv|telly|retro)\b/i;

const words = (s: string): string[] => s.toLowerCase().match(/[a-z0-9'-]+/g) ?? [];

const STYLE_WORD = "(?:retro|tv|television|vintage|crt|pod|pods|classic|cube|rounded)";
const SWITCH_RE = `(?:${[...SWITCH].join("|")})`;
const BODY_SWITCH = new RegExp(`^${SWITCH_RE}\\s+(?:(?:it|me|to|into|a|an|the)\\s+)*(${STYLE_WORD}(?:\\s+${STYLE_WORD})*)(?:\\s+(?:body|shape|style))?$`);
const BODY_BARE = new RegExp(`^(${STYLE_WORD}(?:\\s+${STYLE_WORD})*)$`);
const COLOR_WORD = "((?:(?:dark|light|navy|bright)\\s+)?(?:red|orange|yellow|green|blue|purple|violet|lilac|pink|white|cream|black|grey|gray|navy|teal|turquoise|brown|beige|mint|lavender|gold|silver|maroon))";
const COLOR_SWITCH = new RegExp(`^(?:(?:${[...SWITCH].join("|")}|paint|colou?r)\\s+(?:(?:it|to|the|my|bot|robot|case|body|shell|a|nice|please)\\s+)*)?${COLOR_WORD}(?:\\s+(?:please|instead|now))?$`);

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

const list = (xs: string[]): string => (xs.length <= 1 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

const clausesOf = (text: string): string[][] => text.split(/,|;|\band\b|\.|\balso\b|\bbut\b/i).map(words).filter((c) => c.length);

/** Simple commands for when no AI is available: same word-matching style as mapPromptRules. */
export function chatRules(typed: string, doc: ProjectDoc): { reply: string; edits: Edit[]; source: "rules" } {
  const message = fewBlanks(typed);
  const offline = { reply: OFFLINE_ANSWER, edits: [] as Edit[], source: "rules" as const };

  if (notEnglish(message)) return { ...offline, reply: ONLY_ENGLISH };
  if (doc.parts.length === 0) {
    const said = readMessage(message);
    const fact = said.kind === "question" ? factAnswer(message, doc) : null;
    if (fact) return { ...offline, reply: fact };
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

  if (isPraise(message)) return { ...offline, reply: YOURE_WELCOME };
  // "Keep Water plants": a reminder that stays is no wish for a part.
  const { name, rest: unnamed } = readName(readKept(fixSpelling(message.trim()), doc.behavior?.rules ?? []).orders || message.trim());
  const text = unnamed.trim();
  const all = words(text);
  const renamed: Edit[] = name ? [{ kind: "rename", name }] : [];
  if (name && !all.length) return { reply: `Renamed it to "${name}".`, edits: renamed, source: "rules" };
  if (!all.length) return offline;

  if (text.endsWith("?") || QUESTION.has(all[0])) {
    // "Can you add a face?" asks for one; anything else is answered from the facts, or not at all.
    const please = text.match(/^(?:can|could|would|will)\s+(?:you|we|it)\s+(?:please\s+)?(?=add|make|give|remove|change|turn|set|switch|paint)(.*?)\??$/i);
    const asked = please && chatRules(please[1], doc);
    if (asked && asked.edits.length) return asked;
    return { ...offline, reply: factAnswer(message, doc) ?? OFFLINE_QUESTION, edits: renamed };
  }

  const edits: Edit[] = [...renamed];
  const said: string[] = name ? [`calling it ${name}`] : [];

  const add = new Set<FeatureId>();
  const remove = new Set<FeatureId>();
  const clauses = clausesOf(text);
  let mode: "add" | "remove" | undefined;
  // What a reminder says is not asked of the robot: "remind me to turn off the lights at 11 pm" turns nothing off.
  const brief = readBrief(text);
  const about = brief.schedules.length ? brief.rest.replace(/\b(?:that\s+)?(?:remind|tell|alert)\s+me(?:\s+(?:to|about|of|that))?|\bsays?\s*$/gi, " ") : text;
  for (const clause of clausesOf(about)) {
    if (clause.some((x) => NEGATIVE.has(x))) mode = "remove";
    else if (clause.some((x) => POSITIVE.has(x)) || LETS.test(clause.join(" "))) mode = "add";
    const ids = featuresNamed(clause.join(" "));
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

  if (SMALLEST.test(text)) {
    for (const param of ["width", "depth", "height"] as const) edits.push({ kind: "set_size", param, value: 1 });
    said.push("making it as small as it goes");
  }
  if (NOT_TV.test(text) && doc.shell.styleId === "retro-tv") {
    edits.push({ kind: "set_body", styleId: "rounded-cube" });
    said.push("switching to the Rounded cube body");
    return { reply: `Okay, ${list(said)}.`, edits, source: "rules" };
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
    edits.push({ kind: "set_color", hex: COLORS[color] ?? hexIn(color)! });
    said.push(`colouring it ${color}`);
  }

  // "I don't have a 3D printer", "add a camera": nothing to change, but there is something true to say.
  if (!edits.length) return { ...offline, reply: TO_TELL.test(text) && !brief.schedules.length ? NO_TIME : ((/\bremind/i.test(text) ? null : factAnswer(message, doc)) ?? OFFLINE_ANSWER) };
  const sentence = list(said);
  return { reply: `Okay, ${sentence}.`, edits, source: "rules" };
}
