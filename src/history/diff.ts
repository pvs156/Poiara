/** What differs between two versions, for the Compare view. Pure. Owner: stream B. */
import { getPart } from "@/catalog/parts";
import { STYLES } from "@/geometry/styles";
import type { FeatureId, PartId } from "@/model/ids";
import type { PartLine } from "@/model/project";
import type { DesignSnapshot } from "@/model/v1/revision";
import { ruleChanges, type RuleChange } from "./rules";
import { SIZE_NAMES, changedParams, enabledFeatures } from "./change";
import type { Version } from "./types";
import { canonical, partsCents } from "./version";

export type PartChange = { partId: PartId; name: string; change: "added" | "removed" | "changed"; fromQty: number; toQty: number; /** Today's catalogue price for one, in US cents. */ unitCents: number };
export type VersionDiff = {
  /** Nothing in the design differs. */
  same: boolean;
  parts: PartChange[];
  /** The catalogue parts totals saved with each version, in US cents. */
  fromCents: number;
  toCents: number;
  deltaCents: number;
  /** Today's catalogue gives another total for at least one side, so the totals don't add up from the unit prices. */
  pricesMoved: boolean;
  features: { added: FeatureId[]; removed: FeatureId[] };
  body: { from: string; to: string } | null;
  sizes: { label: string; from: number; to: number; unit: "mm" | "×" }[];
  colour: { from: string; to: string } | null;
  /** Connections that differ; null where that side has no such wire. */
  pins: { partId: PartId; part: string; pin: string; from: string | null; to: string | null }[];
  /** Rules by count, and whether quiet hours or the time zone differ. Null when the behavior is the same. */
  behavior: { added: number; removed: number; changed: number; settings: boolean } | null;
  /** The same rules one by one, by name. */
  rules: RuleChange[];
  /** Anything else in the design that differs, by name. */
  other: string[];
};

const quantities = (parts: PartLine[]) => {
  const m = new Map<PartId, number>();
  for (const l of parts) m.set(l.partId, (m.get(l.partId) ?? 0) + l.qty);
  return m;
};

function partChanges(from: PartLine[], to: PartLine[]): PartChange[] {
  const a = quantities(from);
  const b = quantities(to);
  return [...new Set([...b.keys(), ...a.keys()])].flatMap((partId) => {
    const fromQty = a.get(partId) ?? 0;
    const toQty = b.get(partId) ?? 0;
    if (fromQty === toQty) return [];
    const p = getPart(partId);
    return [{ partId, name: p.name, change: fromQty === 0 ? ("added" as const) : toQty === 0 ? ("removed" as const) : ("changed" as const), fromQty, toQty, unitCents: Math.round(p.price * 100) }];
  });
}

function pinChanges(from: DesignSnapshot["pins"], to: DesignSnapshot["pins"]): VersionDiff["pins"] {
  const wires = new Map<string, VersionDiff["pins"][number]>();
  const at = (p: DesignSnapshot["pins"][number]) => {
    const key = `${p.partId} ${p.partPin}`;
    if (!wires.has(key)) wires.set(key, { partId: p.partId, part: getPart(p.partId).name, pin: p.partPin, from: null, to: null });
    return wires.get(key)!;
  };
  for (const p of from) at(p).from = p.boardPin;
  for (const p of to) at(p).to = p.boardPin;
  return [...wires.values()].filter((w) => w.from !== w.to);
}

function behaviorChanges(from: DesignSnapshot["behavior"], to: DesignSnapshot["behavior"]): VersionDiff["behavior"] {
  const a = new Map((from?.rules ?? []).map((r) => [r.id, canonical(r)]));
  const b = new Map((to?.rules ?? []).map((r) => [r.id, canonical(r)]));
  const out = {
    added: [...b.keys()].filter((id) => !a.has(id)).length,
    removed: [...a.keys()].filter((id) => !b.has(id)).length,
    changed: [...b].filter(([id, r]) => a.has(id) && a.get(id) !== r).length,
    settings: canonical([from?.quietHours, from?.timeZone]) !== canonical([to?.quietHours, to?.timeZone]),
  };
  return out.added || out.removed || out.changed || out.settings ? out : null;
}

type Side = Pick<Version, "snapshot" | "partsCents">;

export function diffVersions(from: Side, to: Side): VersionDiff {
  const a = from.snapshot;
  const b = to.snapshot;
  const differs = (k: keyof DesignSnapshot) => canonical(a[k]) !== canonical(b[k]);
  const had = enabledFeatures(a);
  const has = enabledFeatures(b);
  const params = changedParams(a.shell.params, b.shell.params);
  const rest = {
    parts: partChanges(a.parts, b.parts),
    features: { added: has.filter((id) => !had.includes(id)), removed: had.filter((id) => !has.includes(id)) },
    body: a.shell.styleId === b.shell.styleId ? null : { from: STYLES[a.shell.styleId].name, to: STYLES[b.shell.styleId].name },
    sizes: params.flatMap((k) => (k === "color" ? [] : [{ label: SIZE_NAMES[k], from: a.shell.params[k] ?? 0, to: b.shell.params[k] ?? 0, unit: k === "faceScale" ? ("×" as const) : ("mm" as const) }])),
    colour: params.includes("color") ? { from: a.shell.params.color, to: b.shell.params.color } : null,
    pins: pinChanges(a.pins, b.pins),
    behavior: behaviorChanges(a.behavior, b.behavior),
    rules: ruleChanges(a.behavior?.rules, b.behavior?.rules),
    other: [
      ...(differs("prompt") ? ["Description"] : []),
      ...(differs("brief") ? ["What you asked for"] : []),
      ...(differs("template") ? ["Template"] : []),
      ...(differs("unsupported") ? ["Requests that aren't supported yet"] : []),
      ...(differs("layout") ? ["How the parts are placed inside"] : []),
    ],
  };
  const { parts, features, body, sizes, colour, pins, behavior, other } = rest;
  return {
    ...rest,
    same: !(parts.length || features.added.length || features.removed.length || body || sizes.length || colour || pins.length || behavior || other.length),
    fromCents: from.partsCents,
    toCents: to.partsCents,
    deltaCents: to.partsCents - from.partsCents,
    pricesMoved: partsCents(a.parts) !== from.partsCents || partsCents(b.parts) !== to.partsCents,
  };
}
