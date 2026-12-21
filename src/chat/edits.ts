import { z } from "zod";
import { FEATURE_IDS, STYLE_IDS, type FeatureId, type StyleId } from "@/model/ids";
import type { ProjectDoc, ShellParams } from "@/model/project";
import { FEATURES } from "@/catalog/features";
import { STYLES } from "@/geometry/styles";
import { minimumsFor, roundMm } from "@/geometry/fit";
import { isBuilt, layoutOf } from "@/model/built";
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
  z.object({ kind: z.literal("rename"), name: z.string().trim().min(1, "a name needs 1 to 60 characters").max(60, "a name needs 1 to 60 characters") }),
]);
export type Edit = z.infer<typeof EditSchema>;

/** Keeps the valid edits; each dropped one gets a short reason. Nothing outside the five edits gets through. */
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

/**
 * Applies the edits in order, without touching `doc`. `name` is set when a rename was applied (the name lives outside
 * the doc). `refused` holds the reasons, word for word, for feature or body changes that were refused (and changed
 * nothing); `notes` only says what changed.
 */
export function applyEdits(doc: ProjectDoc, edits: Edit[]): { doc: ProjectDoc; notes: string[]; refused: string[]; name?: string } {
  let d = structuredClone(doc);
  const notes: string[] = [];
  const refused: string[] = [];
  let name: string | undefined;
  for (const e of edits) {
    if (e.kind === "set_features") {
      const before = enabledIds(d);
      const want = FEATURE_IDS.filter((id) => (before.includes(id) || e.add.includes(id)) && !e.remove.includes(id));
      // asking for what is already on changes nothing (re-deriving could swap a built bot's parts)
      if (want.length === before.length && want.every((id) => before.includes(id))) continue;
      const change = deriveFor(d, want, d.shell.styleId);
      if (change.refusals.length) {
        // refused: nothing changes, and the note says why
        refused.push(...change.refusals);
        continue;
      }
      d = { ...d, ...change.patch };
      const after = enabledIds(d);
      for (const id of after) if (!before.includes(id)) notes.push(`added ${FEATURES[id].name}`);
      for (const id of before) if (!after.includes(id)) notes.push(`removed ${FEATURES[id].name}`);
      for (const id of e.add) if (!after.includes(id) && !before.includes(id)) notes.push(`${FEATURES[id].name} isn't possible on a ${STYLES[d.shell.styleId].name}`);
      if (change.note) notes.push(change.note);
    } else if (e.kind === "set_body") {
      if (e.styleId === d.shell.styleId) continue;
      const change = restyle(d, e.styleId);
      if (change.refusals.length) {
        refused.push(...change.refusals);
        continue;
      }
      d = { ...d, ...change.patch };
      notes.push(`Body → ${STYLES[e.styleId].name}`);
      if (change.note) notes.push(change.note);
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
      notes.push(`color ${e.hex}`);
    } else {
      name = e.name;
      notes.push(`name → ${name}`);
    }
  }
  return { doc: d, notes, refused, ...(name !== undefined ? { name } : {}) };
}

const STRUCTURAL: Edit["kind"][] = ["set_features", "set_body", "set_size"];
const structureOf = (d: ProjectDoc) => JSON.stringify([d.features, d.parts, d.pins, d.shell]);

/** A built design needs the user's yes before its features, parts, pins or shell actually change (colour aside). */
export function needsConfirm(doc: ProjectDoc, edits: Edit[]): boolean {
  if (!isBuilt(doc)) return false;
  const structural = edits.filter((e) => STRUCTURAL.includes(e.kind));
  return structural.length > 0 && structureOf(applyEdits(doc, structural).doc) !== structureOf(doc);
}

/** What undo puts back. The design's name lives outside the doc, so the caller passes it in. */
export type Snapshot = Pick<ProjectDoc, "prompt" | "features" | "parts" | "pins" | "shell" | "firmware"> & { name: string | null };

export function snapshotOf(doc: ProjectDoc, name: string | null = null): Snapshot {
  const { prompt, features, parts, pins, shell, firmware } = structuredClone(doc);
  return { name, prompt, features, parts, pins, shell, firmware };
}

/** The doc with the snapshot's fields back in place. The snapshot's `name` is for the caller to restore. */
export function restore(doc: ProjectDoc, s: Snapshot): ProjectDoc {
  const { name: _name, ...rest } = structuredClone(s);
  return { ...doc, ...rest };
}
