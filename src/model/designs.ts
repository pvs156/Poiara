/** Several designs in one browser: a list plus the open one. Pure functions, no React. */
import { z } from "zod";
import { isCountry } from "@/catalog/regions";
import type { Version } from "@/history/types";
import { restoreInto } from "@/history/version";
import { suggestName } from "./suggestName";
import { ProjectDocSchema, newProject, type ProjectDoc } from "./project";

export const LocalDesignSchema = z.object({
  id: z.string(),
  /** null means "use the prompt". */
  name: z.string().nullable(),
  doc: ProjectDocSchema,
  updatedAt: z.string(),
  /** The account's updatedAt this copy was based on; null when never saved to an account. */
  baseUpdatedAt: z.string().nullable(),
  /** Changed since the last save to the account. */
  dirty: z.boolean(),
  /** The account it was last saved to or downloaded from, if any. */
  owner: z.string().nullable().optional(),
});
export type LocalDesign = z.infer<typeof LocalDesignSchema>;

export const DesignsStateSchema = z
  .object({ designs: z.array(LocalDesignSchema).min(1), openId: z.string() })
  .refine((s) => s.designs.some((d) => d.id === s.openId), { message: "open design missing" });
export type DesignsState = { designs: LocalDesign[]; openId: string };

export function displayName(d: LocalDesign): string {
  return d.name || suggestName(d.doc) || "Untitled bot";
}

/** The open design with its id and what the app calls it: what a version is taken of. */
export function openSource(s: DesignsState) {
  return sourceOf(s.designs.find((d) => d.id === s.openId) ?? s.designs[0]);
}
export const sourceOf = (d: LocalDesign) => ({ id: d.id, name: displayName(d), doc: d.doc });

const fresh = (id: string, now: string, prompt = ""): LocalDesign => ({ id, name: null, doc: newProject(prompt), updatedAt: now, baseUpdatedAt: null, dirty: false });

export function initialState(id: string, now: string, prompt?: string): DesignsState {
  return { designs: [fresh(id, now, prompt)], openId: id };
}

/** A saved doc whose region this build doesn't know loses just the region (the store fills in the browser's). */
function dropUnknownRegion(doc: unknown): unknown {
  if (!doc || typeof doc !== "object" || !("region" in doc) || isCountry((doc as { region?: unknown }).region)) return doc;
  const { region: _drop, ...rest } = doc as Record<string, unknown>;
  return rest;
}

/** Reads zustand's old `{ state: { project }, version }` value. Null when absent or not a project. */
export function fromLegacy(raw: string | null, id: string, now: string): DesignsState | null {
  if (!raw) return null;
  try {
    const parsed = ProjectDocSchema.safeParse(dropUnknownRegion((JSON.parse(raw) as { state?: { project?: unknown } })?.state?.project));
    if (!parsed.success) return null;
    return { designs: [{ id, name: null, doc: parsed.data, updatedAt: now, baseUpdatedAt: null, dirty: true }], openId: id };
  } catch {
    return null;
  }
}

export function updateOpen(s: DesignsState, doc: ProjectDoc, now: string): DesignsState {
  return { ...s, designs: s.designs.map((d) => (d.id === s.openId ? { ...d, doc, updatedAt: now, dirty: true } : d)) };
}

export function addDesign(s: DesignsState, id: string, now: string, prompt?: string): DesignsState {
  return { designs: [...s.designs, fresh(id, now, prompt)], openId: id };
}

const NAME_MAX = 80;
/** "<name> copy", then "<name> copy 2", …: the first one no design has yet. */
function copyName(s: DesignsState, name: string): string {
  const taken = new Set(s.designs.map(displayName));
  for (let n = 1; ; n++) {
    const suffix = n === 1 ? " copy" : ` copy ${n}`;
    const full = `${name.slice(0, NAME_MAX - suffix.length).trim()}${suffix}`;
    if (!taken.has(full)) return full;
  }
}

/**
 * A deep copy of design `id` as a new design at the end of the list, not opened. With `version`, the copy has that
 * version's design. It is a bot nobody has built: the guide is empty, nothing is installed, and what was ordered,
 * received, measured and checked for the first bot stays behind. The account doesn't know it yet. Returns `s` when there is no design `id`.
 */
export function duplicateDesign(s: DesignsState, id: string, newId: string, now: string, version?: Pick<Version, "snapshot" | "designName">): DesignsState {
  const from = s.designs.find((d) => d.id === id);
  if (!from) return s;
  let doc: ProjectDoc = { ...structuredClone(from.doc), guide: { completed: [], current: 0 } };
  delete doc.installedAt;
  for (const k of ["commission", "sourcing", "measured"] as const) delete doc[k];
  if (version) doc = { ...restoreInto(doc, version), layout: version.snapshot.layout ?? doc.layout };
  // The way back from a part swap is a version of the first design: the copy has no history.
  if (doc.substitutes) doc.substitutes = doc.substitutes.map(({ from: old, to, at }) => ({ from: old, to, at }));
  const name = copyName(s, version?.designName ?? displayName(from));
  return { ...s, designs: [...s.designs, { id: newId, name, doc, updatedAt: now, baseUpdatedAt: null, dirty: true }] };
}

export function openDesign(s: DesignsState, id: string): DesignsState {
  return s.designs.some((d) => d.id === id) ? { ...s, openId: id } : s;
}

export function renameDesign(s: DesignsState, id: string, name: string, now: string): DesignsState {
  const n = name.trim();
  if (n.length < 1 || n.length > 80) return s;
  return { ...s, designs: s.designs.map((d) => (d.id === id ? { ...d, name: n, updatedAt: now, dirty: true } : d)) };
}

export function removeDesign(s: DesignsState, id: string, newId: string, now: string): DesignsState {
  const designs = s.designs.filter((d) => d.id !== id);
  if (designs.length === 0) return initialState(newId, now);
  if (s.openId !== id) return { ...s, designs };
  const latest = designs.reduce((a, b) => (b.updatedAt > a.updatedAt ? b : a));
  return { designs, openId: latest.id };
}

/** Puts synced copies in place (by id), drops renamed ids, and follows a renamed open design. */
export function upsertDesigns(s: DesignsState, incoming: LocalDesign[], renamed: Record<string, string> = {}): DesignsState {
  const byId = new Map(incoming.map((d) => [d.id, d]));
  const designs = s.designs.filter((d) => !(d.id in renamed)).map((d) => byId.get(d.id) ?? d);
  for (const d of incoming) if (!designs.some((x) => x.id === d.id)) designs.push(d);
  return { designs, openId: renamed[s.openId] ?? s.openId };
}

/** What was saved: the projects this release can read, and the others just as they were. */
export type SavedList = {
  /** Null when there is no project that can be read. */
  state: DesignsState | null;
  /** Made by another release. They are saved beside `designs`, so a release that can read them brings them back. */
  unread: unknown[];
  /** The text isn't a list of projects at all. */
  broken: boolean;
};

/** Reads the saved list one project at a time: one that can't be read never costs the others. Never throws. */
export function readList(raw: string, newId: () => string = () => crypto.randomUUID()): SavedList {
  let saved: { designs?: unknown; unread?: unknown; openId?: unknown } | undefined;
  try {
    saved = (JSON.parse(raw) as { state?: typeof saved } | null)?.state;
  } catch {
    // not JSON
  }
  if (!saved || !Array.isArray(saved.designs)) return { state: null, unread: [], broken: true };
  const designs: LocalDesign[] = [];
  const unread: unknown[] = [];
  for (const d of [...saved.designs, ...(Array.isArray(saved.unread) ? saved.unread : [])]) {
    const parsed = LocalDesignSchema.safeParse(d && typeof d === "object" ? { ...d, doc: dropUnknownRegion((d as { doc?: unknown }).doc) } : d);
    if (!parsed.success) {
      if (d !== null && !unread.some((u) => sameJson(u, d))) unread.push(d);
      continue;
    }
    const twin = designs.find((x) => x.id === parsed.data.id);
    if (!twin) designs.push(parsed.data);
    // The account brought its own copy while this one couldn't be read.
    else if (!sameJson(twin.doc, parsed.data.doc)) designs.push({ ...parsed.data, id: newId(), baseUpdatedAt: null, owner: null, dirty: true });
  }
  if (!designs.length) return { state: null, unread, broken: false };
  const open = designs.find((d) => d.id === saved.openId) ?? designs.reduce((a, b) => (b.updatedAt > a.updatedAt ? b : a));
  return { state: { designs, openId: open.id }, unread, broken: false };
}
const sameJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** What the store starts from: the saved designs, else the legacy single project, else null (start fresh). Never throws. */
export function readSaved(designsRaw: string | null, legacyRaw: string | null, id: string, now: string): DesignsState | null {
  return (designsRaw ? readList(designsRaw).state : null) ?? fromLegacy(legacyRaw, id, now);
}
