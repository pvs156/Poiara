/** Pure design derivation: no store, no UI, so the Worker (chat) can use it too. */
import type { Rule } from "@/model/v1/behavior";
import type { FeatureId, StyleId } from "@/model/ids";
import { FEATURE_IDS } from "@/model/ids";
import type { ProjectDoc } from "@/model/project";
import { layoutOf } from "@/model/built";
import { getPart } from "@/catalog/parts";
import { isOlder } from "@/catalog/roles";
import { selectParts } from "@/derive/selectParts";
import { assignPins, hasHub } from "@/derive/assignPins";
import { budgetIssues } from "@/derive/budgets";
import { STYLES, allowedFeatures } from "@/geometry/styles";
import { fitScale } from "@/geometry/fit";
import { withDependencies } from "@/ai/mapPrompt";
import { exclusionsOf } from "@/model/v1/brief";
import { applySubstitutes } from "@/substitution/apply";

/**
 * What a feature or body change does to a design. `patch` is {} when it is refused: `refusals` then says why, word for
 * word. `note` is the growth note when the body grew to fit.
 */
export type DesignChange = { patch: Partial<ProjectDoc>; refusals: string[]; note: string | null };

const REFUSED = (refusals: string[]): DesignChange => ({ patch: {}, refusals, note: null });

/** "Body grew {pct}% to fit {part name}". */
export function growthNote(scale: number, grownFor: Parameters<typeof getPart>[0] | null): string {
  const pct = Math.max(1, Math.round((scale - 1) * 100));
  return `Body grew ${pct}% to fit ${grownFor ? getPart(grownFor).name : "its parts"}`;
}

/** Without the neck a rule keeps what else it does. One that only nods stays as it is: the checks say it can't run. */
function withoutNods({ behavior }: ProjectDoc): Pick<Partial<ProjectDoc>, "behavior"> {
  const mixed = (r: Rule) => r.do.some((a) => a.kind === "nod") && r.do.some((a) => a.kind !== "nod");
  if (!behavior?.rules.some(mixed)) return {};
  return { behavior: { ...behavior, rules: behavior.rules.map((r) => (mixed(r) ? { ...r, do: r.do.filter((a) => a.kind !== "nod") } : r)) } };
}

/**
 * Features, parts, pins and cleared firmware for this feature set in this body. Features the body can't do are left out.
 * A built ("legacy") bot from before the power hub keeps being powered from the board's own pins: its hand-written
 * layout has no spot for the hub or the USB-C input.
 */
function derived(doc: ProjectDoc, enabled: FeatureId[], styleId: StyleId): Pick<ProjectDoc, "features" | "parts" | "pins" | "firmware"> & Pick<Partial<ProjectDoc>, "behavior"> {
  const on = allowedFeatures(styleId, withDependencies(enabled, exclusionsOf(doc)));
  // A bot that was built or bought with the older board keeps it, whatever is added to it.
  const older = isOlder(doc.parts);
  const power = !(layoutOf(doc) === "legacy" && !hasHub(doc.parts));
  // A design's approved part swaps survive every re-derive.
  const parts = applySubstitutes(selectParts(on, styleId, { older, power }), doc.substitutes);
  let pins = doc.pins;
  try {
    pins = assignPins(parts);
  } catch {
    pins = [];
  }
  return {
    features: FEATURE_IDS.filter((id) => on.includes(id)).map((id) => ({ id, enabled: true })),
    parts,
    pins,
    firmware: { status: "none" as const, files: {} },
    ...(on.includes("nod") ? {} : withoutNods(doc)),
  };
}

/** Whether `after` has any part, or more of one, than `before`. */
function addsParts(before: ProjectDoc["parts"], after: ProjectDoc["parts"]): boolean {
  const count = (parts: ProjectDoc["parts"]) => {
    const m = new Map<string, number>();
    for (const l of parts) m.set(l.partId, (m.get(l.partId) ?? 0) + l.qty);
    return m;
  };
  const had = count(before);
  return [...count(after)].some(([id, n]) => n > (had.get(id) ?? 0));
}

/**
 * Checks the derived design: refused (nothing changes) when its parts are over a budget, or when a "zones" body can't
 * grow enough to fit the parts it adds. Otherwise a "zones" body grows evenly to fit, if it must. Built ("legacy") bodies never grow.
 */
function settle(doc: ProjectDoc, next: Partial<ProjectDoc> & Pick<ProjectDoc, "parts" | "shell">): DesignChange {
  const over = budgetIssues(next.parts);
  if (over.length) return REFUSED(over);
  if (layoutOf(doc) === "legacy" || !next.parts.length) return { patch: next, refusals: [], note: null };
  const { styleId, params } = next.shell;
  const fit = fitScale(styleId, next.parts, params);
  if (fit.issues.length) {
    // Too big even at the cap: refuse only what adds parts. A change that only removes always goes through, as it is,
    // and the fit warning stays up.
    if (addsParts(doc.parts, next.parts)) return REFUSED(fit.issues.map((i) => i.message));
    return { patch: next, refusals: [], note: null };
  }
  if (fit.params === params) return { patch: next, refusals: [], note: null };
  // At scale 1 only the neck gap was raised (so the head clears the body when it nods): no growth to note.
  return { patch: { ...next, shell: { styleId, params: fit.params } }, refusals: [], note: fit.scale > 1 ? growthNote(fit.scale, fit.grownFor) : null };
}

/** Recompute features, parts and pins for this feature set in this body; refused or grown as `settle` says. */
export function deriveFor(doc: ProjectDoc, enabled: FeatureId[], styleId: StyleId): DesignChange {
  const next = derived(doc, enabled, styleId);
  const shell = styleId === doc.shell.styleId ? doc.shell : { styleId, params: { ...STYLES[styleId].defaults } };
  const change = settle(doc, { ...next, shell });
  // Unchanged: the body is the caller's to set (deriveFor changes it only to make the parts fit).
  if (change.patch.shell === shell) delete change.patch.shell;
  return change;
}

/** The body changed: its defaults (the colour is kept only when the body is the same), and parts re-derived if there are any. */
export function restyle(doc: ProjectDoc, styleId: StyleId): DesignChange {
  const enabled = doc.features.filter((f) => f.enabled).map((f) => f.id);
  const shell = { styleId, params: { ...STYLES[styleId].defaults, color: doc.shell.styleId === styleId || doc.parts.length ? doc.shell.params.color : STYLES[styleId].defaults.color } };
  if (!doc.parts.length && !enabled.length) return { patch: { shell }, refusals: [], note: null };
  return settle(doc, { shell, ...derived(doc, enabled, styleId) });
}
