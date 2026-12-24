import { z } from "zod";
import { FEATURE_IDS, STYLE_IDS, type FeatureId } from "@/model/ids";
import type { ProjectDoc, ShellParams } from "@/model/project";
import { FEATURES } from "@/catalog/features";
import { PRINTERS, printerFrom } from "@/catalog/printers";
import { ruleErrors } from "@/behavior/rules";
import { sayRule } from "@/behavior/say";
import { withPrinting } from "@/cost/edit";
import { droppedText, EXCLUSIONS, resolveFeatures } from "@/derive/resolve";
import { ActionSchema, MAX_RULES, WhenSchema, type Action, type Rule } from "@/model/v1/behavior";
import { EMPTY_BRIEF, EXCLUSION_IDS, exclusionsOf, ORIGINS, type Brief, type ExclusionId } from "@/model/v1/brief";
import { STYLES } from "@/geometry/styles";
import { minimumsFor, roundMm } from "@/geometry/fit";
import { isBuilt, layoutOf } from "@/model/built";
import { plasticOf } from "@/model/plastics";
import { deriveFor, restyle } from "@/derive/design";

/** The numeric shell sizes, and the most each can be (the Shape sliders' maxima). */
export const SIZE_PARAMS = ["width", "depth", "height", "headHeight", "neckGap", "cornerRadius", "faceScale"] as const;
export type SizeParam = (typeof SIZE_PARAMS)[number];
// Height reaches 160 like width and depth: the grown Pod default is 127 mm tall.
export const SIZE_MAX: Record<SizeParam, number> = { width: 160, depth: 160, height: 160, headHeight: 120, neckGap: 40, cornerRadius: 40, faceScale: 1.8 };

const SIZE_LABEL: Record<SizeParam, string> = { width: "width", depth: "depth", height: "height", headHeight: "head height", neckGap: "neck gap", cornerRadius: "corner radius", faceScale: "face size" };

export const EditSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("set_features"), add: z.array(z.enum(FEATURE_IDS)), remove: z.array(z.enum(FEATURE_IDS)) }),
  z.object({ kind: z.literal("set_body"), styleId: z.enum(STYLE_IDS) }),
  z.object({ kind: z.literal("set_size"), param: z.enum(SIZE_PARAMS), value: z.number().finite() }),
  z.object({ kind: z.literal("set_color"), hex: z.string().regex(/^#[0-9a-fA-F]{6}$/, "a colour is #rrggbb") }),
  z.object({
    kind: z.literal("set_exclusions"),
    add: z.array(z.object({ what: z.enum(EXCLUSION_IDS), said: z.string().max(300).optional() })),
    remove: z.array(z.enum(EXCLUSION_IDS)),
    origin: z.enum(ORIGINS).optional(),
  }),
  /** A behavior rule. With the `id` of a rule the design has, that rule is replaced; the same rule twice stays one. */
  z.object({
    kind: z.literal("set_rule"),
    id: z.string().min(1).max(40).optional(),
    on: z.boolean(),
    when: WhenSchema,
    do: z.array(ActionSchema).min(1).max(4),
    said: z.string().max(300).optional(),
    origin: z.enum(ORIGINS).optional(),
  }),
  z.object({ kind: z.literal("remove_rule"), id: z.string().min(1).max(40) }),
  /** One the person named that has no known bed size. */
  z.object({ kind: z.literal("name_printer"), name: z.string().trim().min(1).max(80) }),
  z.object({ kind: z.literal("set_printer"), presetId: z.string().refine((id) => PRINTERS.some((p) => p.id === id), "a printer from the list") }),
  z.object({ kind: z.literal("set_budget"), usd: z.number().positive().max(100000) }),
  z.object({ kind: z.literal("rename"), name: z.string().trim().min(1, "a name needs 1 to 60 characters").max(60, "a name needs 1 to 60 characters") }),
]);
export type Edit = z.infer<typeof EditSchema>;

/** Keeps the valid edits; each dropped one gets a short reason. Nothing outside the edits above gets through. */
export function parseEdits(raw: unknown[]): { edits: Edit[]; dropped: string[] } {
  const edits: Edit[] = [];
  const dropped: string[] = [];
  for (const r of raw) {
    const p = EditSchema.safeParse(r);
    if (p.success) edits.push(p.data);
    else {
      const kind = typeof r === "object" && r !== null && "kind" in r ? String((r as { kind: unknown }).kind) : "?";
      const known = EditSchema.options.some((o) => o.shape.kind.value === kind);
      dropped.push(known ? `${kind}: ${p.error.issues[0]?.message ?? "invalid"}` : `unknown edit "${kind}"`);
    }
  }
  return { edits, dropped };
}

const enabledIds = (d: ProjectDoc): FeatureId[] => d.features.filter((f) => f.enabled).map((f) => f.id);

function sizeMin(doc: ProjectDoc, param: SizeParam): number {
  if (param === "faceScale") return 0.6;
  if (param === "cornerRadius" || param === "neckGap") return 0;
  const layout = layoutOf(doc);
  const m = minimumsFor(doc.shell.styleId, doc.parts, doc.shell.params, layout)[param];
  if (m === undefined) return 0;
  // "zones" minimums are already on the sliders' half-millimetre grid; the hand-written ones round up.
  return layout === "zones" ? m : Math.ceil(m);
}

/** A brief with nothing in it is left out of the design. */
const tidyBrief = (b: Brief): Brief | undefined => (b.exclude.length || b.rules.length || b.blocked.length || b.printerName ? b : undefined);

/** Whether this bot may do this, given what was ruled out. A speaker still rings when only the buzzer is ruled out. */
const allowedAction = (a: Action, excluded: readonly ExclusionId[], speaker: boolean): boolean =>
  a.kind === "sound" ? !excluded.includes("sound") && (speaker || !excluded.includes("buzzer")) : a.kind === "nod" ? !excluded.includes("motion") : true;

/** The same rule gives the same id, so a request that is sent twice makes one rule. */
function ruleIdFor(when: Rule["when"], actions: Action[], taken: Set<string>): string {
  let h = 0x811c9dc5;
  for (const c of JSON.stringify([when, actions])) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193) >>> 0;
  for (; ; h++) {
    const id = `r${(h % 36 ** 6).toString(36).padStart(6, "0")}`;
    if (!taken.has(id)) return id;
  }
}
const messageOf = (r: Pick<Rule, "do">): string => r.do.flatMap((a) => (a.kind === "message" ? [a.text.trim().toLowerCase()] : [])).join("|");
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** The features a rule needs that the design doesn't have yet. */
function featuresFor(rule: Pick<Rule, "when" | "do">, on: FeatureId[]): FeatureId[] {
  const need = new Set<FeatureId>();
  const { kind } = rule.when;
  if (kind === "at" || kind === "every") need.add("clock");
  if (kind === "button") need.add("dismiss-button");
  if (kind === "reminder") need.add("reminders");
  for (const a of rule.do) {
    if (a.kind === "sound" && !on.includes("speech")) need.add("alarm-sound");
    if (a.kind === "nod") need.add("nod");
    if ((a.kind === "message" || a.kind === "happy") && !on.some((f) => f === "clock" || f === "face" || f === "reminders")) need.add("clock");
  }
  return [...need].filter((f) => !on.includes(f));
}

/**
 * Applies the edits in order, without touching `doc`. `name` is set when a rename was applied (the name lives outside
 * the doc). `refused` holds the reasons, word for word, for feature or body changes that were refused (and changed
 * nothing); `notes` only says what changed; `because` says why something else went with a change; `grown` is the note
 * that the body grew.
 */
export function applyEdits(doc: ProjectDoc, edits: Edit[]): { doc: ProjectDoc; notes: string[]; refused: string[]; because: string[]; grown: string | null; name?: string } {
  let d = structuredClone(doc);
  const notes: string[] = [];
  const refused: string[] = [];
  const because: string[] = [];
  let grown: string | null = null;
  let name: string | undefined;
  /** Re-derives for these features and says what came and went. False when it was refused. */
  const derive = (want: FeatureId[]): boolean => {
    const before = enabledIds(d);
    const change = deriveFor(d, want, d.shell.styleId);
    if (change.refusals.length) {
      refused.push(...change.refusals);
      return false;
    }
    d = { ...d, ...change.patch };
    const after = enabledIds(d);
    for (const id of after) if (!before.includes(id)) notes.push(`added ${FEATURES[id].name}`);
    for (const id of before) if (!after.includes(id)) notes.push(`removed ${FEATURES[id].name}`);
    if (change.note) notes.push((grown = change.note));
    return true;
  };
  const setBrief = (patch: Partial<Brief>) => {
    d = { ...d, brief: tidyBrief({ ...EMPTY_BRIEF, ...d.brief, ...patch }) };
  };
  const exclude = (add: { what: ExclusionId; said?: string }[], remove: ExclusionId[], origin: Brief["exclude"][number]["origin"]): void => {
    const had = d;
    const old = d.brief?.exclude ?? [];
    const next = [...old.filter((x) => !remove.includes(x.what)), ...add.filter((a) => !old.some((x) => x.what === a.what)).map((a) => ({ what: a.what, origin, ...(a.said ? { said: a.said } : {}) }))];
    if (same(next, old)) return;
    const now = next.map((x) => x.what);
    const on = enabledIds(d);
    const wanted = [...new Set([...on, ...(d.brief?.blocked ?? [])])];
    const { features, dropped } = resolveFeatures(wanted, now);
    if (on.length && !features.length) {
      refused.push(`With ${add.map((a) => EXCLUSIONS[a.what].name).join(" and ")} there would be nothing left for this bot to do. ${dropped.filter((x) => x.needs).map(droppedText).join(" ")}`.trim());
      return;
    }
    setBrief({ exclude: next, blocked: (d.brief?.blocked ?? []).filter((id) => !features.includes(id)) });
    if (on.length && !same(features, on) && !derive(features)) {
      d = had;
      return;
    }
    because.push(...dropped.filter((x) => x.needs && on.includes(x.id)).map(droppedText));
    if (!d.behavior?.rules.length) return;
    const speaker = d.parts.some((l) => l.partId === "amp-max98357a");
    const rules = d.behavior.rules.map((r) => {
      const left = r.do.filter((a) => allowedAction(a, now, speaker));
      return left.length === r.do.length ? r : left.length ? { ...r, do: left } : { ...r, on: false };
    });
    if (!same(rules, d.behavior.rules)) d = { ...d, behavior: { ...d.behavior, rules } };
  };
  for (const e of edits) {
    if (e.kind === "set_exclusions") exclude(e.add, e.remove, e.origin ?? "chat");
    else if (e.kind === "set_rule") {
      const had = d;
      const on = enabledIds(d);
      const excluded = exclusionsOf(d);
      const speaker = on.includes("speech");
      const actions = e.do.filter((a) => allowedAction(a, excluded, speaker));
      if (!actions.length) {
        refused.push(`That rule would only ${e.do.some((a) => a.kind === "nod") ? "move" : "make a sound"}, and you asked for ${excluded.filter((x) => e.do.some((a) => !allowedAction(a, [x], speaker))).map((x) => EXCLUSIONS[x].name).join(" and ")}.`);
        continue;
      }
      const rules = d.behavior?.rules ?? [];
      const at = e.id ? rules.findIndex((r) => r.id === e.id) : rules.findIndex((r) => same(r.when, e.when) && messageOf(r) === messageOf({ do: actions }));
      if (e.id && at < 0) {
        refused.push("That rule isn't in this design any more.");
        continue;
      }
      if (at < 0 && rules.length >= MAX_RULES) {
        refused.push(`${MAX_RULES} rules is the most a bot holds. Remove one to add another.`);
        continue;
      }
      const rule: Rule = { id: at >= 0 ? rules[at].id : ruleIdFor(e.when, actions, new Set(rules.map((r) => r.id))), on: e.on, when: e.when, do: actions };
      if (at >= 0 && same(rule, rules[at])) continue;
      const missing = featuresFor(rule, on);
      if (missing.length) {
        const { dropped } = resolveFeatures([...on, ...missing], excluded);
        const lost = dropped.filter((x) => missing.includes(x.id));
        if (lost.length) {
          refused.push(...lost.map(droppedText));
          continue;
        }
        if (!derive([...on, ...missing])) continue;
      }
      d = { ...d, behavior: { ...d.behavior, rules: at >= 0 ? rules.map((r, i) => (i === at ? rule : r)) : [...rules, rule] } };
      const wrong = rule.on ? ruleErrors(d).find((x) => x.ruleId === rule.id) : undefined;
      if (wrong) {
        const draft: Rule = { ...rule, on: false };
        // A new one that clashes with another is kept, switched off, so what was asked for isn't lost.
        if (at >= 0 || rules.some((r) => same({ ...r, id: "", on: false }, { ...draft, id: "" }))) {
          d = had;
          refused.push(wrong.message);
          continue;
        }
        d = { ...d, behavior: { ...d.behavior, rules: [...rules, draft] } };
        refused.push(`I saved ${sayRule(draft)} switched off. ${wrong.message}`);
      }
      if (e.said || e.origin) {
        const asked = d.brief?.rules ?? [];
        setBrief({ rules: [...asked.filter((r) => r.ruleId !== rule.id), { ruleId: rule.id, origin: e.origin ?? "chat", ...(e.said ? { said: e.said } : {}) }] });
      }
    } else if (e.kind === "remove_rule") {
      const rules = d.behavior?.rules ?? [];
      if (!rules.some((r) => r.id === e.id)) continue;
      d = { ...d, behavior: { ...d.behavior, rules: rules.filter((r) => r.id !== e.id) } };
      if (d.brief) setBrief({ rules: d.brief.rules.filter((r) => r.ruleId !== e.id) });
    } else if (e.kind === "name_printer") {
      if (d.brief?.printerName !== e.name) d = { ...d, printer: undefined, intake: { ...d.intake, printerAccess: "own" }, brief: { ...EMPTY_BRIEF, ...d.brief, printerName: e.name } };
    } else if (e.kind === "set_printer") {
      const printer = printerFrom(e.presetId, d.printer);
      if (same(printer, d.printer) && d.intake?.printerAccess === "own") continue;
      d = { ...d, printer, intake: { ...d.intake, printerAccess: "own" }, costs: withPrinting(d.costs, "own") };
    } else if (e.kind === "set_budget") {
      if (d.intake?.budgetUsd !== e.usd) d = { ...d, intake: { ...d.intake, budgetUsd: e.usd } };
    } else if (e.kind === "set_features") {
      const before = enabledIds(d);
      const want = FEATURE_IDS.filter((id) => (before.includes(id) || e.add.includes(id)) && !e.remove.includes(id));
      // asking for what is already on changes nothing (re-deriving could swap a built bot's parts)
      if (want.length === before.length && want.every((id) => before.includes(id))) continue;
      const excluded = exclusionsOf(d);
      const no = e.add.filter((id) => !before.includes(id) && !e.remove.includes(id)).flatMap((id) => resolveFeatures([id], excluded).dropped);
      if (no.length) {
        refused.push(...no.map(droppedText));
        // On a design that is being described, what was asked for and ruled out in one breath stays an open question.
        if (!d.parts.length) setBrief({ blocked: [...new Set([...(d.brief?.blocked ?? []), ...no.map((x) => x.id)])] });
      }
      const possible = want.filter((id) => !no.some((x) => x.id === id));
      if (!possible.length && no.length) continue;
      if (possible.length === before.length && possible.every((id) => before.includes(id))) continue;
      if (!derive(possible)) continue;
      const after = enabledIds(d);
      for (const id of e.add) if (!after.includes(id) && !before.includes(id) && !no.some((x) => x.id === id)) refused.push(`${FEATURES[id].name} isn't possible on a ${STYLES[d.shell.styleId].name}.`);
      // Something else brings it back. A default it can do without is ruled out for good; a real need is said.
      for (const id of e.remove.filter((x) => before.includes(x) && after.includes(x))) {
        const by = after.filter((x) => (FEATURES[x].dependsOn ?? []).includes(id));
        if (id === "alarm-sound" && by.every((x) => FEATURES[x].canDoWithout?.includes(id))) exclude([{ what: "buzzer" }], [], "chat");
        else refused.push(`${FEATURES[id].name} stays: ${by.map((x) => FEATURES[x].name).join(" and ")} ${by.length > 1 ? "need" : "needs"} it.`);
      }
    } else if (e.kind === "set_body") {
      if (e.styleId === d.shell.styleId) continue;
      const change = restyle(d, e.styleId);
      if (change.refusals.length) {
        refused.push(...change.refusals);
        continue;
      }
      d = { ...d, ...change.patch };
      notes.push(`Body → ${STYLES[e.styleId].name}`);
      if (change.note) notes.push((grown = change.note));
    } else if (e.kind === "set_size") {
      const max = SIZE_MAX[e.param];
      const min = sizeMin(d, e.param);
      const value = Math.min(max, Math.max(min, e.value));
      const old = d.shell.params[e.param];
      if (value === old) continue;
      const label = SIZE_LABEL[e.param];
      if (value !== e.value) notes.push(`${label} ${e.value} → ${value} (${value === max ? "the most" : "the least"} it can be)`);
      else if (value !== old) notes.push(`${label} ${e.param === "faceScale" ? old : roundMm(old)} → ${value}`);
      d = { ...d, shell: { ...d.shell, params: { ...d.shell.params, [e.param]: value } as ShellParams } };
    } else if (e.kind === "set_color") {
      d = { ...d, shell: { ...d.shell, params: { ...d.shell.params, color: e.hex } } };
      notes.push(`color ${plasticOf(e.hex) ?? e.hex}`);
    } else {
      name = e.name;
      notes.push(`name → ${name}`);
    }
  }
  return { doc: d, notes, refused, because, grown, ...(name !== undefined ? { name } : {}) };
}

const STRUCTURAL: Edit["kind"][] = ["set_features", "set_body", "set_size", "set_exclusions", "set_rule", "remove_rule"];
const structureOf = (d: ProjectDoc) => JSON.stringify([d.features, d.parts, d.pins, d.shell]);

/** A built design needs the user's yes before its features, parts, pins or shell actually change (colour aside). */
export function needsConfirm(doc: ProjectDoc, edits: Edit[]): boolean {
  if (!isBuilt(doc)) return false;
  const structural = edits.filter((e) => STRUCTURAL.includes(e.kind));
  return structural.length > 0 && structureOf(applyEdits(doc, structural).doc) !== structureOf(doc);
}

/** What an edit can change, besides the name. */
const EDITED = ["prompt", "features", "parts", "pins", "shell", "firmware", "behavior", "brief"] as const;
/** The same, for what is not the design itself: put back only when the reply changed it, so later answers stay. */
const EDITED_TOO = ["intake", "printer", "costs"] as const;
export const EDITED_KEYS = [...EDITED, ...EDITED_TOO];

/** What undo puts back. The design's name lives outside the doc, so the caller passes it in. */
export type Snapshot = Pick<ProjectDoc, (typeof EDITED)[number]> & Partial<Pick<ProjectDoc, (typeof EDITED_TOO)[number]>> & { name: string | null };

/** `after`: the design once the edits were applied, to tell which of its side fields they changed. */
export function snapshotOf(doc: ProjectDoc, name: string | null = null, after?: ProjectDoc): Snapshot {
  const keys = [...EDITED, ...EDITED_TOO.filter((k) => after && !same(doc[k], after[k]))];
  return { name, ...structuredClone(Object.fromEntries(keys.map((k) => [k, doc[k]]))) } as Snapshot;
}

/** The doc with the snapshot's fields back in place. The snapshot's `name` is for the caller to restore. */
export function restore(doc: ProjectDoc, s: Snapshot): ProjectDoc {
  const { name: _name, ...rest } = structuredClone(s);
  return { ...doc, ...rest };
}
