import { FEATURES } from "@/catalog/features";
import { STYLES } from "@/geometry/styles";
import { FEATURE_IDS, STYLE_IDS, type FeatureId, type StyleId } from "@/model/ids";

export type MapResult = {
  features: FeatureId[];
  unsupported: string[];
  styleId: StyleId;
  source: "claude" | "rules";
};

const FILLER = new Set(
  "a an the i my me want need would like some something that which who with for to of on in it its is be and or desk robot bot little small tiny cute friendly gadget device thing build make which gives give show shows can could also few other things".split(
    " ",
  ),
);

function words(s: string): string[] {
  return s.toLowerCase().match(/[a-z0-9'-]+/g) ?? [];
}

export function withDependencies(ids: FeatureId[]): FeatureId[] {
  const out = new Set<FeatureId>(ids);
  let grew = true;
  while (grew) {
    grew = false;
    for (const id of [...out])
      for (const d of FEATURES[id].dependsOn ?? [])
        if (!out.has(d)) {
          out.add(d);
          grew = true;
        }
  }
  return FEATURE_IDS.filter((id) => out.has(id));
}

function styleFrom(prompt: string): StyleId {
  const w = words(prompt);
  if (w.some((x) => ["pod", "pods"].includes(x))) return "pod";
  if (w.some((x) => ["retro", "tv", "television", "vintage", "crt"].includes(x))) return "retro-tv";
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
  const clauses = prompt
    .split(/,|;|\band\b|\.|\balso\b/i)
    .map((c) => c.trim())
    .filter(Boolean);
  const found = new Set<FeatureId>();
  const unsupported: string[] = [];
  for (const clause of clauses) {
    const w = words(clause);
    let hit = false;
    for (const id of FEATURE_IDS)
      if (FEATURES[id].keywords.some((k) => w.some((x) => x === k || x.startsWith(k)))) {
        found.add(id);
        hit = true;
      }
    const meaningful = w.filter((x) => !FILLER.has(x) && !["style", "styled", "looks", "look", "retro", "tv", "vintage", "shaped", "pod"].includes(x));
    if (!hit && meaningful.length > 0) unsupported.push(clause);
  }
  return fitToStyle({ features: withDependencies([...found]), unsupported, styleId: styleFrom(prompt), source: "rules" });
}

/** Minimal surface of client.messages used here; lets tests pass a fake. */
export type MessagesLike = { create: (req: Record<string, unknown>, opts?: { timeout?: number; maxRetries?: number }) => Promise<unknown> };

const SYSTEM = `You map a person's description of a small desk gadget onto a fixed feature catalog.
Catalog ids: ${FEATURE_IDS.map((id) => `${id} (${FEATURES[id].name}: ${FEATURES[id].description})`).join("; ")}.
Style ids: rounded-cube (soft modern cube), retro-tv (little vintage TV), pod (one soft block with a big colour screen; it cannot nod).
Return only catalog ids in "features". Put each requested capability the catalog cannot do, in the person's words, in "unsupported". Pick the style that best fits the words; default rounded-cube.`;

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

/** Browser entry: asks the server route, which uses Claude when credentials exist. */
export async function mapPrompt(prompt: string): Promise<MapResult> {
  try {
    const r = await fetch("/api/map", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ prompt }) });
    if (!r.ok) throw new Error(String(r.status));
    return (await r.json()) as MapResult;
  } catch {
    return mapPromptRules(prompt);
  }
}
