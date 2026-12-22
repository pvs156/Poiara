/** Keeps this browser's designs and the account's in step. Never overwrites silently: a stale save keeps both copies. */
import { displayName, removeDesign, upsertDesigns, type DesignsState, type LocalDesign } from "@/model/designs";
import { useProject } from "@/model/store";
import type { DesignsApi, RemoteDesign } from "./api";

const fromRemote = (r: RemoteDesign, owner?: string | null): LocalDesign => ({
  id: r.id,
  name: r.name,
  doc: r.doc,
  updatedAt: r.updatedAt,
  baseUpdatedAt: r.updatedAt,
  dirty: false,
  ...(owner ? { owner } : {}),
});

/** Saves one design with the account updatedAt it was based on. Re-ids a design whose id belongs to another account. */
export async function saveOne(d: LocalDesign, api: DesignsApi, newId: () => string, owner?: string): Promise<{ saved: LocalDesign; renamedFrom?: string; extra?: LocalDesign }> {
  let id = d.id;
  let base = d.baseUpdatedAt;
  let renamedFrom: string | undefined;
  let res = await api.put(id, { name: displayName(d), doc: d.doc, baseUpdatedAt: base });
  if ("notFound" in res) {
    renamedFrom = d.id;
    id = newId();
    base = null;
    res = await api.put(id, { name: displayName(d), doc: d.doc, baseUpdatedAt: base });
    if ("notFound" in res) throw new Error("design id refused");
  }
  const saved: LocalDesign = { ...d, id, baseUpdatedAt: res.updatedAt, dirty: false, ...(owner ? { owner } : {}) };
  const extra = res.copy ? fromRemote(await api.get(res.copy.id), owner ?? d.owner) : undefined;
  return { saved, renamedFrom, extra };
}

/** On opening a design while signed in: take the account copy when it moved on and this browser has no edits. */
export async function freshen(d: LocalDesign, api: DesignsApi): Promise<LocalDesign> {
  if (d.dirty || d.baseUpdatedAt === null) return d;
  const r = await api.get(d.id);
  return r.updatedAt !== d.baseUpdatedAt ? fromRemote(r, d.owner) : d;
}

/**
 * On sign-in and on page load while signed in (`owner` is the signed-in account's id): upload what the account lacks
 * (as extras, never over its copies) — except a clean copy of this account's own design that is gone from it, which was
 * deleted on another computer and is dropped here too —
 * save local edits, take the account's newer copies, then add the account's other designs. The open design stays open.
 * Throws (SignedOutError among others) without touching `s`. A design that gets a new id keeps its saved versions
 * and undo steps: once nothing can fail any more, the live store is told the new ids, before the caller applies the result.
 */
export async function syncAll(s: DesignsState, api: DesignsApi, newId: () => string, owner?: string): Promise<DesignsState & { renamed: Record<string, string> }> {
  const remote = new Map((await api.list()).map((m) => [m.id, m]));
  const out: LocalDesign[] = [];
  const renamed: Record<string, string> = {};
  const dropped: string[] = [];
  const save = async (d: LocalDesign) => {
    const r = await saveOne(d, api, newId, owner);
    out.push(r.saved);
    if (r.renamedFrom) renamed[r.renamedFrom] = r.saved.id;
    if (r.extra) out.push(r.extra);
  };
  for (const d of s.designs) {
    const m = remote.get(d.id);
    if (!m) {
      // Never edited and never saved: nothing worth uploading.
      if (!d.dirty && d.baseUpdatedAt === null) continue;
      // Saved to this account before, unchanged here, and gone from it now: deleted on another computer.
      if (!d.dirty && owner && d.owner === owner) {
        dropped.push(d.id);
        continue;
      }
      await save({ ...d, baseUpdatedAt: null });
    } else if (d.dirty) await save(d);
    else if (m.updatedAt !== d.baseUpdatedAt) out.push(fromRemote(await api.get(d.id), owner));
    else if (owner && d.owner !== owner) out.push({ ...d, owner });
  }
  const local = new Set(s.designs.map((d) => d.id));
  for (const m of remote.values()) if (!local.has(m.id) && !out.some((d) => d.id === m.id)) out.push(fromRemote(await api.get(m.id), owner));
  let merged = upsertDesigns(s, out, renamed);
  const now = new Date().toISOString();
  for (const id of dropped) merged = removeDesign(merged, id, newId(), now);
  for (const [from, to] of Object.entries(renamed)) useProject.getState().followId(from, to);
  return { ...merged, renamed };
}
