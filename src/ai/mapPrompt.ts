import { fewBlanks } from "@/intake/blanks";
import { z } from "zod";
import { FEATURES } from "@/catalog/features";
import { STYLES } from "@/geometry/styles";
import { resolveFeatures } from "@/derive/resolve";
import { readBrief } from "@/intake/brief";
import { dropDenied, featuresNamed, leftOut, remindsOf, startsAnew, wantsSomeone, words } from "@/intake/words";
import { FEATURE_IDS, STYLE_IDS, type FeatureId, type StyleId } from "@/model/ids";
import type { ExclusionId } from "@/model/v1/brief";

export type MapResult = {
  features: FeatureId[];
  unsupported: string[];
  styleId: StyleId;
  source: "claude" | "rules";
};

/** The features with everything they need. With exclusions, without what they rule out. */
export const withDependencies = (ids: FeatureId[], excluded: readonly ExclusionId[] = []): FeatureId[] => resolveFeatures(ids, excluded).features;

/** "I keep forgetting everything." */
const FORGETS = /\b(?:i|i'm|we)\s+(?:\w+\s+){0,2}forget(?:ful|ting)?\b/i;
function styleFrom(prompt: string): StyleId {
  const w = words(prompt);
  if (w.some((x) => ["pod", "pods"].includes(x))) return "pod";
  if (w.some((x) => ["retro", "tv", "telly", "television", "vintage", "crt"].includes(x)) || /\b(?:(?:19)?[5-8]0'?s|old[\s-]?(?:school|fashioned|style|stuff|timey)|antique|nostalgi\w*)\b/i.test(prompt)) return "retro-tv";
  // One square block. The Pod can't nod, so a bot that does stays a cube.
  if (/\b(?:square|squarish|boxy|box[\s-]shaped|(?:one|single)[\s-](?:solid\s+|soft\s+)?(?:block|piece|box))\b/i.test(prompt) && !/\b(?:cube|rounded|nod\w*|tilt\w*)\b/i.test(prompt)) return "pod";
  return "rounded-cube";
}

/** Features the style can't do move to `unsupported`, with the style's words for why. */
function fitToStyle(r: MapResult): MapResult {
  const why = STYLES[r.styleId].unavailable;
  const dropped = r.features.filter((f) => why[f]);
  if (!dropped.length) return r;
  return { ...r, features: r.features.filter((f) => !why[f]), unsupported: [...r.unsupported, ...dropped.map((f) => why[f]!)] };
}

export function mapPromptRules(prompt: string): MapResult {
  // "Under $40", "no Wi-Fi", "silent" and "I have an A1 mini" are read on their own, not as something to build.
  const bits = dropDenied(readBrief(fewBlanks(prompt)).rest).split(/(,|;|\band\b|[.?!]|\balso\b)/i);
  const found = new Set<FeatureId>();
  const unsupported: string[] = [];
  /** While "remind me to …, … and …" goes on: its items are reminders, not things to build. */
  let list: "to" | "of" | null = null;
  bits.forEach((bit, i) => {
    if (i % 2) {
      if (/[;.?!]|also/i.test(bit)) list = null;
      return;
    }
    const clause = bit.trim();
    if (!clause) return;
    featuresNamed(clause).forEach((id) => found.add(id));
    if (list && !startsAnew(clause, list)) return;
    list = remindsOf(clause);
    unsupported.push(...leftOut(clause));
  });
  if (!found.size && FORGETS.test(prompt)) return fitToStyle({ features: withDependencies(["reminders"]), unsupported: [], styleId: styleFrom(prompt), source: "rules" });
  // Company, a gift, a friend: a face to look at, when nothing else is named.
  if (!found.size && wantsSomeone(prompt) && !unsupported.some((u) => !wantsSomeone(u))) return fitToStyle({ features: withDependencies(["face"]), unsupported: [], styleId: styleFrom(prompt), source: "rules" });
  return fitToStyle({ features: withDependencies([...found]), unsupported, styleId: styleFrom(prompt), source: "rules" });
}

/** Minimal surface of client.messages used here; lets tests pass a fake. */
export type MessagesLike = { create: (req: Record<string, unknown>, opts?: { timeout?: number; maxRetries?: number }) => Promise<unknown> };

const SYSTEM = `You map a person's description of a small desk gadget onto a fixed feature catalog.
Catalog ids: ${FEATURE_IDS.map((id) => `${id} (${FEATURES[id].name}: ${FEATURES[id].description})`).join("; ")}.
Style ids: rounded-cube (soft modern cube), retro-tv (little vintage TV), pod (one soft block with a big colour screen; it cannot nod).
Return only catalog ids in "features". Put each requested capability the catalog cannot do, in the person's words, in "unsupported". Do not guess: when the description names no capability of the catalog (for example "help me relax"), return no features. A wish for company, a pet, a smile, a gift or a character is the face. Talking or saying things is speech; voice is only for listening to spoken questions. What the person says about themselves (budget, skill, tools, owned parts, printer, Wi-Fi, soldering), a name, a time, quiet hours and what it must not do are not capabilities: leave them out of both lists. Pick the style that best fits the words; default rounded-cube; something old or from the 70s is retro-tv.`;

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["features", "unsupported", "styleId"],
  properties: {
    features: { type: "array", items: { type: "string" } },
    unsupported: { type: "array", items: { type: "string" } },
    styleId: { type: "string", enum: [...STYLE_IDS] },
  },
};

export async function mapWithClaude(prompt: string, messages: MessagesLike): Promise<MapResult> {
  try {
    const res = (await messages.create({
      model: "claude-opus-5-5",
      max_tokens: 2000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA } },
      system: SYSTEM,
      messages: [{ role: "user", content: prompt }],
    })) as { stop_reason: string; content: { type: string; text?: string }[] };
    if (res.stop_reason !== "end_turn") return mapPromptRules(prompt);
    const text = res.content.find((b) => b.type === "text")?.text;
    if (!text) return mapPromptRules(prompt);
    const raw = JSON.parse(text) as { features: string[]; unsupported: string[]; styleId: string };
    const known = raw.features.filter((f): f is FeatureId => (FEATURE_IDS as readonly string[]).includes(f));
    const unknown = raw.features.filter((f) => !(FEATURE_IDS as readonly string[]).includes(f));
    const styleId = (STYLE_IDS as readonly string[]).includes(raw.styleId) ? (raw.styleId as StyleId) : "rounded-cube";
    return fitToStyle({ features: withDependencies(known), unsupported: [...raw.unsupported, ...unknown], styleId, source: "claude" });
  } catch {
    return mapPromptRules(prompt);
  }
}

const MapResultSchema = z.object({ features: z.array(z.enum(FEATURE_IDS)), unsupported: z.array(z.string()), styleId: z.enum(STYLE_IDS), source: z.enum(["claude", "rules"]) });
/** Longer than this and the rules answer, so a slow server never holds up a first message. */
const MAP_TIMEOUT_MS = 8000;

/** Browser entry: asks the server route, which uses Claude when credentials exist. Falls back to the rules. */
export async function mapPrompt(prompt: string): Promise<MapResult> {
  try {
    const r = await fetch("/api/map", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ prompt }), signal: AbortSignal.timeout(MAP_TIMEOUT_MS) });
    if (!r.ok) throw new Error(String(r.status));
    return MapResultSchema.parse(await r.json());
  } catch {
    return mapPromptRules(prompt);
  }
}
