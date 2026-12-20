/** Keeps this browser's designs and the account's in step. Never overwrites silently: a stale save keeps both copies. */
import { displayName, upsertDesigns, type DesignsState, type LocalDesign } from "@/model/designs";
import type { DesignsApi, RemoteDesign } from "./api";

const fromRemote = (r: RemoteDesign): LocalDesign => ({ id: r.id, name: r.name, doc: r.doc, updatedAt: r.updatedAt, baseUpdatedAt: r.updatedAt, dirty: false });

/** Saves one design with the account updatedAt it was based on. Re-ids a design whose id belongs to another account. */
export async function saveOne(d: LocalDesign, api: DesignsApi, newId: () => string): Promise<{ saved: LocalDesign; renamedFrom?: string; extra?: LocalDesign }> {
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
  const saved: LocalDesign = { ...d, id, baseUpdatedAt: res.updatedAt, dirty: false };
  const extra = res.copy ? fromRemote(await api.get(res.copy.id)) : undefined;
  return { saved, renamedFrom, extra };
}

/** On opening a design while signed in: take the account copy when it moved on and this browser has no edits. */
export async function freshen(d: LocalDesign, api: DesignsApi): Promise<LocalDesign> {
  if (d.dirty || d.baseUpdatedAt === null) return d;
  const r = await api.get(d.id);
  return r.updatedAt !== d.baseUpdatedAt ? fromRemote(r) : d;
}

/**
 * On sign-in and on page load while signed in: upload what the account lacks (as extras, never over its copies),
 * save local edits, take the account's newer copies, then add the account's other designs. The open design stays open.
 * Throws (SignedOutError among others) without touching `s`.
 */
export async function syncAll(s: DesignsState, api: DesignsApi, newId: () => string): Promise<DesignsState & { renamed: Record<string, string> }> {
  const remote = new Map((await api.list()).map((m) => [m.id, m]));
  const out: LocalDesign[] = [];
  const renamed: Record<string, string> = {};
  const save = async (d: LocalDesign) => {
    const r = await saveOne(d, api, newId);
    out.push(r.saved);
    if (r.renamedFrom) renamed[r.renamedFrom] = r.saved.id;
    if (r.extra) out.push(r.extra);
  };
  for (const d of s.designs) {
    const m = remote.get(d.id);
    if (!m) {
      // Never edited and never saved: nothing worth uploading.
      if (!d.dirty && d.baseUpdatedAt === null) continue;
      await save({ ...d, baseUpdatedAt: null });
    } else if (d.dirty) await save(d);
    else if (m.updatedAt !== d.baseUpdatedAt) out.push(fromRemote(await api.get(d.id)));
  }
  const local = new Set(s.designs.map((d) => d.id));
  for (const m of remote.values()) if (!local.has(m.id) && !out.some((d) => d.id === m.id)) out.push(fromRemote(await api.get(m.id)));
  return { ...upsertDesigns(s, out, renamed), renamed };
}
