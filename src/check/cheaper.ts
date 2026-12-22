/**
 * Cheaper versions of a design that is over its budget: the same bot with some features left out. Pure.
 * Each version is made the way unticking features makes it (`deriveFor`), so its price is the price you get.
 */
import { FEATURES } from "@/catalog/features";
import { estimateCost } from "@/cost/estimate";
import type { CostInput } from "@/cost/types";
import { deriveFor } from "@/derive/design";
import { fitScale } from "@/geometry/fit";
import { layoutOf } from "@/model/built";
import { FEATURE_IDS, type FeatureId } from "@/model/ids";
import type { ProjectDoc } from "@/model/project";
import { budgetState, type PriceFn } from "./budget";

/** `totalCents` is what is left to pay for this version. */
export type Variant = { features: FeatureId[]; lost: FeatureId[]; totalCents: number };
/** `cheapest` is set only when no version fits the budget. */
export type Cheaper = { variants: Variant[]; cheapest: Variant | null };

export const MAX_VARIANTS = 2;
/** All eight features on: 2^8 subsets. */
const MAX_SUBSETS = 256;

const enabledOf = (doc: ProjectDoc): FeatureId[] => FEATURE_IDS.filter((id) => doc.features.some((f) => f.id === id && f.enabled));
const isClosed = (set: FeatureId[]) => set.every((f) => (FEATURES[f].dependsOn ?? []).every((need) => set.includes(need) || FEATURES[f].canDoWithout?.includes(need)));

/** The non-empty subsets of `on`, without `on` itself, in which every feature has the ones it depends on. */
function subsets(on: FeatureId[]): FeatureId[][] {
  const out: FeatureId[][] = [];
  const count = Math.min(2 ** on.length, MAX_SUBSETS);
  for (let bits = 1; bits < count; bits++) {
    const set = on.filter((_, i) => bits & (1 << i));
    if (set.length < on.length && isClosed(set)) out.push(set);
  }
  return out;
}

/**
 * The design in a body that already has room for its parts. A price depends on the parts and not on the body, and
 * working out the growth again for every version would take seconds when the body is too small.
 */
function withRoom(doc: ProjectDoc): ProjectDoc {
  if (layoutOf(doc) === "legacy") return doc;
  const { styleId, params } = doc.shell;
  const fit = fitScale(styleId, doc.parts, params);
  return fit.issues.length || fit.params === params ? doc : { ...doc, shell: { styleId, params: fit.params } };
}

/**
 * Up to two versions within the budget that keep the most features (then the most "must have" ones, then the lowest
 * price). A version that loses more than another without costing less is not offered.
 */
export function cheaperVariants(input: CostInput, price: PriceFn = estimateCost): Cheaper {
  const { doc } = input;
  const budget = budgetState(input, price);
  if (budget.kind !== "over") return { variants: [], cheapest: null };
  const on = enabledOf(doc);
  const roomy = withRoom(doc);
  const all: Variant[] = [];
  for (const set of subsets(on)) {
    const change = deriveFor(roomy, set, doc.shell.styleId);
    if (change.refusals.length || !change.patch.features) continue;
    const next = { ...doc, ...change.patch };
    const features = enabledOf(next);
    all.push({ features, lost: on.filter((f) => !features.includes(f)), totalCents: price({ ...input, doc: next }).remainingCents });
  }
  const must = doc.intake?.must ?? [];
  const musts = (v: Variant) => v.features.filter((f) => must.includes(f)).length;
  const ranked = all.filter((v) => v.totalCents <= budget.budgetCents).sort((a, b) => b.features.length - a.features.length || musts(b) - musts(a) || a.totalCents - b.totalCents);
  const variants: Variant[] = [];
  for (const v of ranked) {
    if (variants.length === MAX_VARIANTS) break;
    const pointless = variants.some((x) => x.totalCents <= v.totalCents && v.features.every((f) => x.features.includes(f)));
    // Asked again of the design as it is: a version that would be refused is not offered.
    if (!pointless && !deriveFor(doc, v.features, doc.shell.styleId).refusals.length) variants.push(v);
  }
  if (variants.length) return { variants, cheapest: null };
  const itself: Variant = { features: on, lost: [], totalCents: budget.estimate.remainingCents };
  return { variants, cheapest: all.reduce((low, v) => (v.totalCents < low.totalCents || (v.totalCents === low.totalCents && v.features.length > low.features.length) ? v : low), itself) };
}
