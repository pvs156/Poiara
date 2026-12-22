/**
 * The requirements summary: what the bot should do, the questions, honest conflicts, and what saving changes. Pure.
 * Saving emits edits only for the behaviours that changed. Sizes, colour and everything else are never recomputed.
 */
import { FEATURES } from "@/catalog/features";
import { getPart } from "@/catalog/parts";
import { partSpec, type PartSpec } from "@/catalog/partSpecs";
import type { Edit } from "@/chat/edits";
import { allowanceOf, allowanceText, type Allowance } from "@/cost/allowance";
import { withExtra, withPrinting } from "@/cost/edit";
import { estimateCost, formatUsd } from "@/cost/estimate";
import type { CostEstimate, CostInput } from "@/cost/types";
import { deriveFor } from "@/derive/design";
import { STYLES } from "@/geometry/styles";
import type { OwnedItem } from "@/inventory/types";
import { FEATURE_IDS, type FeatureId, type PartId, type StyleId } from "@/model/ids";
import type { ProjectDoc } from "@/model/project";
import type { Costs } from "@/model/v1/costs";
import { ALTERNATIVES, alternativeSource, TOPICS, type Choice } from "./clarify";
import { openDraft, type IntakeDraft, type Mark } from "./draft";
import { ANSWER_KEYS, type AnswerKey, type Answers } from "./extract";

/* ---------- What it should do ---------- */

export type Wants = { must: FeatureId[]; nice: FeatureId[] };

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
const inOrder = (ids: Iterable<FeatureId>): FeatureId[] => {
  const s = new Set(ids);
  return FEATURE_IDS.filter((id) => s.has(id));
};
const enabledIn = (doc: ProjectDoc): FeatureId[] => inOrder(doc.features.filter((f) => f.enabled).map((f) => f.id));
export const allWants = (w: Wants): FeatureId[] => inOrder([...w.must, ...w.nice]);

/** The body the card is about: the design's own once it has parts, the one the sentence named before that. */
export const styleFor = (doc: ProjectDoc, draft: IntakeDraft): StyleId => (doc.parts.length ? doc.shell.styleId : (draft.styleId ?? doc.shell.styleId));

/**
 * The design's own behaviours (or, on an emptied design, the stored ones) with the card's marks on top. What a
 * behaviour depends on comes with it, at least as important as the behaviour itself.
 */
export function wantsOf(doc: ProjectDoc, draft: IntakeDraft): Wants {
  const rank = new Map<FeatureId, Mark>();
  const live = enabledIn(doc);
  const nice = doc.intake?.nice ?? [];
  if (live.length) for (const id of live) rank.set(id, nice.includes(id) ? "nice" : "must");
  else if (!draft.choice) {
    for (const id of nice) rank.set(id, "nice");
    for (const id of doc.intake?.must ?? []) rank.set(id, "must");
  }
  for (const [id, mark] of Object.entries(draft.marks) as [FeatureId, Mark][]) rank.set(id, mark);
  const cannot = STYLES[styleFor(doc, draft)].unavailable;
  const out: Partial<Record<FeatureId, "must" | "nice">> = {};
  const add = (id: FeatureId, mark: "must" | "nice") => {
    if (cannot[id] || out[id] === "must" || out[id] === mark) return;
    out[id] = mark;
    for (const d of FEATURES[id].dependsOn ?? []) add(d, mark);
  };
  for (const [id, mark] of rank) if (mark !== "out") add(id, mark);
  return { must: FEATURE_IDS.filter((id) => out[id] === "must"), nice: FEATURE_IDS.filter((id) => out[id] === "nice") };
}

/** Which of the wanted behaviours need this one. */
export const neededBy = (id: FeatureId, wants: Wants): FeatureId[] => allWants(wants).filter((x) => (FEATURES[x].dependsOn ?? []).includes(id));

/** Behaviours that could still be added on this body. */
export const addable = (doc: ProjectDoc, draft: IntakeDraft): FeatureId[] => {
  const have = allWants(wantsOf(doc, draft));
  return FEATURE_IDS.filter((id) => !have.includes(id) && !STYLES[styleFor(doc, draft)].unavailable[id]);
};

/** The choices a card offers before the summary; none on a card over an existing design. */
export function choicesOf(draft: IntakeDraft): Choice[] {
  if (draft.why === "unsupported") return ALTERNATIVES;
  if (draft.why === "ambiguous") return TOPICS.find((t) => t.id === draft.topic)?.choices ?? ALTERNATIVES;
  return [];
}

export function pickChoice(draft: IntakeDraft, id: string): IntakeDraft {
  const choice = choicesOf(draft).find((c) => c.id === id);
  if (!choice) return draft;
  const from = alternativeSource(id) ?? { must: choice.must, nice: choice.nice };
  const marks: IntakeDraft["marks"] = {};
  for (const f of from.nice) marks[f] = "nice";
  for (const f of from.must) marks[f] = "must";
  // A body the person named wins over the library's.
  const named = draft.styleId && draft.styleId !== "rounded-cube";
  return { ...draft, choice: id, marks, ...(from.styleId && !named ? { styleId: from.styleId } : {}) };
}

/**
 * What a saved card keeps: enough to build the same bot again should its parts be undone. The answers are not among
 * them: they are stored with the design, and Undo leaves them there.
 */
export function savedDraft(draft: IntakeDraft, doc: ProjectDoc): IntakeDraft {
  const wants = wantsOf(doc, openDraft());
  const marks: IntakeDraft["marks"] = {};
  for (const id of wants.nice) marks[id] = "nice";
  for (const id of wants.must) marks[id] = "must";
  return { ...draft, stage: "done", marks, answers: {}, styleId: doc.shell.styleId, unsupported: doc.unsupported };
}

/** "Change them" on a saved card: the design as it is now, or, once its parts are gone, the card as it was saved. */
export const reopenedDraft = (draft: IntakeDraft, doc: ProjectDoc): IntakeDraft => (doc.parts.length ? openDraft() : { ...draft, stage: "open" });

/* ---------- The questions ---------- */

type Option = { value: string | number; label: string };
export type Question = { key: AnswerKey; ask: string; /** The answered row's name. */ short: string; many?: boolean; options: Option[] };

export const QUESTIONS: Question[] = [
  { key: "budgetUsd", short: "Budget", ask: "What would you like to spend on parts?", options: [40, 60, 80, 120].map((n) => ({ value: n, label: `Up to $${n}` })) },
  { key: "skill", short: "Experience", ask: "Have you built something like this before?", options: [{ value: "new", label: "New to this" }, { value: "some", label: "A little" }, { value: "confident", label: "Yes, often" }] },
  {
    key: "tools",
    short: "Tools",
    ask: "Which tools do you have?",
    many: true,
    options: [
      { value: "screwdriver", label: "Small screwdriver" },
      { value: "wire-cutters", label: "Wire cutters" },
      { value: "usb-cable", label: "USB-C data cable" },
      { value: "computer", label: "Computer with Chrome or Edge" },
    ],
  },
  { key: "ownsParts", short: "Parts you own", ask: "Do you already own some of the parts?", options: [{ value: "yes", label: "Yes, some" }, { value: "no", label: "No" }] },
  { key: "printerAccess", short: "3D printer", ask: "How will you print the body?", options: [{ value: "own", label: "My own printer" }, { value: "service", label: "A print service" }, { value: "none", label: "No way yet" }] },
  { key: "wifi", short: "Wi-Fi", ask: "Is there Wi-Fi where the bot will sit?", options: [{ value: "yes", label: "Yes" }, { value: "restricted", label: "Yes, with a sign-in page" }, { value: "no", label: "No" }] },
  { key: "canSolder", short: "Soldering", ask: "Can you solder?", options: [{ value: "yes", label: "Yes" }, { value: "no", label: "No" }] },
];

/** "$40", or "$37.50" when there are cents. */
const dollars = (usd: number): string => formatUsd(usd * 100).replace(/\.00$/, "");

export function answerText(key: AnswerKey, value: Answers[AnswerKey]): string {
  if (value === undefined) return "";
  if (value === "unknown") return "Not sure";
  if (typeof value === "number") return `Up to ${dollars(value)}`;
  const label = (v: string) => QUESTIONS.find((q) => q.key === key)!.options.find((o) => o.value === v)?.label ?? v;
  if (Array.isArray(value)) return value.length ? value.map(label).join(", ") : "None yet";
  return label(value);
}

/** The design's stored answers with the card's own on top. A missing one has not been asked yet. */
export function answersOf(doc: ProjectDoc, draft: IntakeDraft): Answers {
  const out: Answers = {};
  for (const k of ANSWER_KEYS) {
    const v = draft.answers[k] ?? doc.intake?.[k];
    if (v !== undefined) Object.assign(out, { [k]: v });
  }
  return out;
}

/* ---------- The printer and the tools ---------- */

/** What the build guide asks for, by the tool answer that covers it. `extra`: the same thing in the cost panel's list. */
const GUIDE_TOOLS: { value: string; name: string; extra?: string }[] = [
  { value: "screwdriver", name: "a small Phillips screwdriver", extra: "screwdriver" },
  { value: "wire-cutters", name: "flush cutters or pliers" },
  { value: "usb-cable", name: "a USB-C data cable", extra: "usb-data-cable" },
  { value: "computer", name: "a computer with Chrome or Edge" },
];

/** The design's costs with the printer and tools answers that were just changed filled in. The rest stays as it is. */
export function costsWith(doc: ProjectDoc, answers: Answers): Costs | undefined {
  const { printerAccess, tools } = answers;
  let costs = doc.costs;
  if (printerAccess === "own" || printerAccess === "service") costs = withPrinting(costs, printerAccess);
  if (!Array.isArray(tools)) return costs;
  const before = doc.intake?.tools;
  for (const { value, extra } of GUIDE_TOOLS) {
    const has = tools.includes(value);
    if (extra && (has || (Array.isArray(before) && before.includes(value)))) costs = withExtra(costs, extra, has);
  }
  return costs;
}

/* ---------- Conflicts ---------- */

export type Conflict = { id: "wifi" | "budget" | "solder" | "printer" | "tools" | "refused"; text: string };
type Deps = { inventory?: OwnedItem[]; cost?: (input: CostInput) => CostEstimate; spec?: (id: PartId) => PartSpec | null };

const list = (xs: string[]): string => (xs.length <= 1 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
/** What needs a network, as it reads in a sentence. */
const ONLINE: Partial<Record<FeatureId, string>> = { clock: "the clock", reminders: "reminders", speech: "speaking out loud", voice: "voice commands" };
const needWifi = (ids: FeatureId[], why: string): string => {
  const who = list(ids.map((id) => ONLINE[id]!));
  return `${who[0].toUpperCase()}${who.slice(1)} ${ids.length > 1 || ids[0] === "reminders" || ids[0] === "voice" ? "need" : "needs"} Wi-Fi ${why}`;
};

/** The design with these behaviours, for pricing and checking only. `refusals` says why it can't be made. */
function candidate(doc: ProjectDoc, features: FeatureId[], styleId: StyleId): { doc: ProjectDoc; refusals: string[] } {
  if (doc.parts.length && same(features, enabledIn(doc))) return { doc, refusals: [] };
  const base: ProjectDoc = doc.parts.length ? doc : { ...doc, shell: { styleId, params: { ...STYLES[styleId].defaults } } };
  const change = deriveFor(base, features, styleId);
  return { doc: { ...base, ...change.patch }, refusals: change.refusals };
}

export function conflictsFor(doc: ProjectDoc, draft: IntakeDraft, deps: Deps = {}): Conflict[] {
  const { inventory = [], cost = estimateCost, spec = partSpec } = deps;
  const wants = wantsOf(doc, draft);
  const features = allWants(wants);
  if (!features.length) return [];
  const answers = answersOf(doc, draft);
  const styleId = styleFor(doc, draft);
  const out: Conflict[] = [];

  const made = candidate(doc, features, styleId);
  if (made.refusals.length) return [{ id: "refused", text: `These won't go together: ${made.refusals.join(" ")}` }];

  const timed = features.filter((f) => f === "clock" || f === "reminders");
  const served = features.filter((f) => f === "speech" || f === "voice");
  const needs = [
    ...(timed.length ? [needWifi(timed, "to keep time")] : []),
    ...(served.length ? [needWifi(served, "to reach Poiara's server")] : []),
  ];
  if (needs.length && answers.wifi === "no") out.push({ id: "wifi", text: `${needs.join(". ")}. Without it, that won't work.` });
  if (needs.length && answers.wifi === "restricted") out.push({ id: "wifi", text: `${needs.join(". ")}. The bot joins with a network name and password, so a network with a sign-in page may not let it on.` });

  const priceOf = (d: ProjectDoc) => cost({ doc: d, inventory, pieceVolumesMm3: null });
  if (typeof answers.budgetUsd === "number") {
    const est = priceOf(made.doc);
    const allowance = allowanceOf(est, answers.budgetUsd);
    if (allowance.kind === "over") {
      const saves = wants.nice.flatMap((id) => {
        if (neededBy(id, wants).length) return [];
        const without = candidate(doc, features.filter((f) => f !== id), styleId);
        // a design with no behaviours is no design: nothing to price
        const cents = features.length > 1 && !without.refusals.length ? est.remainingCents - priceOf(without.doc).remainingCents : 0;
        return cents > 0 ? [`${FEATURES[id].name} would save about ${formatUsd(cents)}`] : [];
      });
      out.push({
        id: "budget",
        text: `${allowanceText(allowance)} ${saves.length ? `Leaving out ${list(saves)}.` : "Nothing here marked Nice to have would lower it."}`,
      });
    }
  }

  if (answers.skill === "new" || answers.canSolder === "no") {
    const by = (level: PartSpec["solder"]) => made.doc.parts.filter((l) => spec(l.partId)?.solder === level).map((l) => getPart(l.partId).name);
    const who = answers.canSolder === "no" ? "You can't solder" : "You're new to this";
    const may = by("may-need");
    const must = by("needs");
    if (must.length) out.push({ id: "solder", text: `${who}, and the ${list(must)} ${must.length > 1 ? "need" : "needs"} soldering.` });
    else if (may.length) out.push({ id: "solder", text: `${who}, and the ${list(may)} may need soldering. Look for a listing with the pins already fitted.` });
  }

  if (answers.printerAccess === "none") out.push({ id: "printer", text: "You have no way to print the body yet. A print service can make it from the STL files in the build pack." });
  const { tools } = answers;
  const missing = Array.isArray(tools) ? GUIDE_TOOLS.filter((t) => !tools.includes(t.value)).map((t) => t.name) : [];
  if (missing.length) out.push({ id: "tools", text: `The build guide also asks for ${list(missing)}.` });
  return out;
}

/** What the card's design leaves of the budget, or null: no budget, or nothing that can be priced. Over it, `conflictsFor` says so. */
export function allowanceFor(doc: ProjectDoc, draft: IntakeDraft, { inventory = [], cost = estimateCost }: Deps = {}): Allowance | null {
  const { budgetUsd } = answersOf(doc, draft);
  const features = allWants(wantsOf(doc, draft));
  if (typeof budgetUsd !== "number" || !features.length) return null;
  const made = candidate(doc, features, styleFor(doc, draft));
  return made.refusals.length ? null : allowanceOf(cost({ doc: made.doc, inventory, pieceVolumesMm3: null }), budgetUsd);
}

/* ---------- Saving ---------- */

export type SavePlan =
  | { kind: "unchanged" }
  | {
      kind: "save";
      edits: Edit[];
      /** Only the answers that changed. */
      answers: Answers;
      wants: Wants;
      choice?: string;
      /** Only on a design with no parts yet. */
      unsupported?: string[];
      prompt?: string;
    };

/** Compares the card with the design. Only what the person changed on the card is in the plan. */
export function planSave(doc: ProjectDoc, draft: IntakeDraft): SavePlan {
  const wants = wantsOf(doc, draft);
  const features = allWants(wants);
  const live = enabledIn(doc);
  const empty = !doc.parts.length;
  const add = features.filter((f) => !live.includes(f));
  const remove = live.filter((f) => !features.includes(f));
  const edits: Edit[] = add.length || remove.length ? [{ kind: "set_features", add, remove }] : [];
  if (empty && edits.length) edits.unshift({ kind: "set_body", styleId: styleFor(doc, draft) });

  const answers: Answers = {};
  for (const k of ANSWER_KEYS) if (draft.answers[k] !== undefined && !same(draft.answers[k], doc.intake?.[k])) Object.assign(answers, { [k]: draft.answers[k] });

  const picked = choicesOf(draft).find((c) => c.id === draft.choice);
  const unsupported = draft.unsupported && !same(draft.unsupported, doc.unsupported) ? draft.unsupported : undefined;
  const sameWants = same(wants, wantsOf(doc, { ...draft, marks: {}, choice: undefined }));
  if (!edits.length && !Object.keys(answers).length && sameWants && !unsupported) return { kind: "unchanged" };

  // The description, and so the name: the person's own sentence, or what the bot is when that sentence can't be built.
  const said = doc.prompt.trim();
  const prompt = !empty || !draft.sentence ? undefined : draft.why === "unsupported" ? (!said || said === draft.sentence ? picked?.label : undefined) : said ? undefined : draft.sentence;
  return { kind: "save", edits, answers, wants, ...(picked ? { choice: picked.label } : {}), ...(unsupported ? { unsupported } : {}), ...(prompt ? { prompt } : {}) };
}
