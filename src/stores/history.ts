/**
 * Saved versions of each design, in this browser only. Owner: stream B. Reach history only through this file.
 * Each design's versions are kept newest first. (Typed without DOM names: src/model/store.ts imports this file, and
 * the Worker's type check compiles that one.)
 */
import { create } from "zustand";
import { createLocalStore } from "./kit";
import { EMPTY_HISTORY, HistoryStateSchema, MAX_STORED_VERSIONS, type HistoryState, type Version, type VersionKind } from "@/history/types";
import { AUTO_LIMIT, capture, isEmptyDesign, prune, sameDesign, versionsInUse, type PinnedKind } from "@/history/version";
import type { ProjectDoc } from "@/model/project";
import type { DesignSnapshot } from "@/model/v1/revision";

export const HISTORY_KEY = "poiara.history.v1";
export const useHistory = createLocalStore<HistoryState>({ key: HISTORY_KEY, schema: HistoryStateSchema, initial: EMPTY_HISTORY });

/** Slider and colour drags: no new automatic version within this long of the last. */
export const COALESCE_MS = 2000;
/** The most versions a design can hold besides the automatic ones: more would not be read back. */
export const MAX_KEPT = MAX_STORED_VERSIONS - AUTO_LIMIT;
export const MAX_NAME = 80;
const FULL_ERROR = `This bot already has ${MAX_KEPT} saved versions, the most it can hold. Delete some to save another.`;
const NOT_SAVED = "Couldn't save this version: your browser's storage is full or blocked. It isn't in your history. You can try again.";

/** What happened to the designs' own storage, for the person: nothing, versions removed to make room, or not saved. */
export type StorageNotice = { kind: "removed" | "unsaved" | null; text: string | null };
export const NOTICES = {
  removed: { kind: "removed", text: "Your browser's storage is full, so Poiara removed older automatic versions to save your design. The versions you saved, exported, installed or ordered are still here." },
  unsaved: { kind: "unsaved", text: "Couldn't save your design in this browser (its storage is full or blocked). Your changes stay only until you close this tab. To keep them, save a project file on the Export tab." },
} as const satisfies Record<string, StorageNotice>;
/** Shown until the page is reloaded, or until the design is saved again. */
export const useStorageNotice = create<StorageNotice>()(() => ({ kind: null, text: null }));

export const PINNED_LABEL: Record<PinnedKind, string> = {
  printed: "Exported for printing",
  installed: "Installed on a bot",
  bought: "Parts marked as ordered",
};

/** The design a version is taken of. `name` is what the app calls it at that moment. */
export type Source = { id: string; name: string; doc: ProjectDoc | DesignSnapshot };

const NONE: Version[] = [];
export const versionsOf = (designId: string, data: HistoryState = useHistory.getState().data): Version[] => data.byDesign[designId] ?? NONE;

export function findVersion(versionId: string): Version | null {
  for (const list of Object.values(useHistory.getState().data.byDesign)) {
    const v = list?.find((x) => x.id === versionId);
    if (v) return v;
  }
  return null;
}

/** True when an age in ms is inside the window. A clock set back gives a negative age: outside. */
export const within = (ms: number) => ms >= 0 && ms < COALESCE_MS;

/** Replaces a design's versions. Returns whether the browser kept the change. */
function write(designId: string, list: Version[]): boolean {
  const { data, setData } = useHistory.getState();
  const byDesign = { ...data.byDesign };
  if (list.length) byDesign[designId] = list;
  else delete byDesign[designId];
  setData({ byDesign });
  return useHistory.getState().writeError === null;
}

function add(src: Source, kind: VersionKind, label: string, createdAt = new Date().toISOString(), keep: string[] = []): string | null {
  const list = versionsOf(src.id);
  if (kind !== "auto" && list.filter((v) => v.kind !== "auto").length >= MAX_KEPT) {
    useHistory.setState({ writeError: FULL_ERROR });
    return null;
  }
  const v = capture(src.doc, { id: crypto.randomUUID(), designId: src.id, createdAt, kind, label, designName: src.name });
  return write(src.id, prune([v, ...list], [...versionsInUse(src.doc), ...keep])) ? v.id : null;
}

/**
 * Saves a version the person named. Null when there is no name, nothing to save, or the browser refused it: then it
 * isn't in the list either, so nothing there says "Saved by you" when it wasn't.
 */
export function saveNamed(src: Source, name: string): string | null {
  const label = name.trim().slice(0, MAX_NAME);
  if (!label || isEmptyDesign(src.doc)) return null;
  const { data } = useHistory.getState();
  const id = add(src, "named", label);
  if (id === null && useHistory.getState().data !== data) useHistory.setState({ data, writeError: NOT_SAVED });
  return id;
}

/** Saves an automatic version, asked for by name (a restore, a part swap). The same one twice in a row is saved once. `keep`: versions that must not go to make room for it. */
export function saveAuto(src: Source, label: string, keep: string[] = []): string | null {
  if (isEmptyDesign(src.doc)) return null;
  const list = versionsOf(src.id);
  const newest = list[0];
  if (newest?.kind === "auto" && newest.label === label && sameDesign(newest.snapshot, src.doc))
    return useHistory.getState().writeError === null || write(src.id, list) ? newest.id : null; // after a refused write: try the same one again
  return add(src, "auto", label, undefined, keep);
}

/** The drag going on, if any, and when its last step was. */
let drag: { designId: string; at: number } | null = null;

/**
 * The model store calls this with the design as it is just before a change. `dragging`: one step of many. Whether a
 * drag gets a version is decided once, on its first step: a later step holds a design from the middle of the drag,
 * which is not what was there before it.
 */
export function saveBefore(src: Source, label: string, dragging: boolean): void {
  if (isEmptyDesign(src.doc)) return;
  const now = Date.now();
  const list = versionsOf(src.id);
  if (!dragging) drag = null;
  else {
    const going = drag?.designId === src.id && within(now - drag.at);
    const last = list.find((v) => v.kind === "auto");
    drag = { designId: src.id, at: now };
    if (going || (last !== undefined && within(now - Date.parse(last.createdAt)))) return;
  }
  if (list[0] && sameDesign(list[0].snapshot, src.doc)) return;
  add(src, "auto", label);
}

/** Pins what was exported, installed or bought: one version per revision per kind. Doing it again makes it the latest. */
export function pin(kind: PinnedKind, src: Source, at: string): void {
  const list = versionsOf(src.id);
  const fresh = capture(src.doc, { id: crypto.randomUUID(), designId: src.id, createdAt: at, kind, label: PINNED_LABEL[kind], designName: src.name });
  const old = list.find((v) => v.kind === kind && v.revision === fresh.revision);
  if (old) write(src.id, [{ ...fresh, id: old.id, label: old.label }, ...list.filter((v) => v !== old)]);
  else add(src, kind, PINNED_LABEL[kind], at);
}

/** An automatic version the person names becomes a named one, so it is never dropped. */
export function renameVersion(designId: string, id: string, name: string): void {
  const label = name.trim().slice(0, MAX_NAME);
  if (!label) return;
  write(designId, versionsOf(designId).map((v) => (v.id === id ? { ...v, label, kind: v.kind === "auto" ? "named" : v.kind } : v)));
}

export function deleteVersion(designId: string, id: string): void {
  write(designId, versionsOf(designId).filter((v) => v.id !== id));
}

export function forgetHistory(designId: string): void {
  if (versionsOf(designId).length) write(designId, []);
}

/** Ids that account sync replaced since the page loaded: an install or export that started before still finds its design. */
const moved = new Map<string, string>();
export const currentId = (designId: string): string => (moved.has(designId) ? currentId(moved.get(designId)!) : designId);

/** The design's id changed: its versions go with it. */
export function moveHistory(from: string, to: string): void {
  if (from === to) return;
  moved.set(from, to);
  const { data, setData } = useHistory.getState();
  const list = versionsOf(from);
  if (!list.length) return;
  const byDesign = { ...data.byDesign, [to]: [...list.map((v) => ({ ...v, designId: to })), ...versionsOf(to)] };
  delete byDesign[from];
  setData({ byDesign });
}

/**
 * The browser's storage is full and the designs come first: drops automatic versions, keeping each design's newest
 * `keep` and every one in `inUse` (a part swap's way back). False when there was nothing to drop, or when that didn't
 * help (then nothing is dropped).
 */
export function dropAutomatic(keep: number, inUse: string[] = []): boolean {
  const { data, setData, writeError } = useHistory.getState();
  let dropped = false;
  const byDesign = Object.fromEntries(
    Object.entries(data.byDesign).map(([id, list]) => {
      let autos = 0;
      const kept = (list ?? []).filter((v) => v.kind !== "auto" || ++autos <= keep || inUse.includes(v.id));
      if (kept.length !== list?.length) dropped = true;
      return [id, kept];
    }),
  );
  if (!dropped) return false;
  setData({ byDesign });
  if (useHistory.getState().writeError === null) return true;
  useHistory.setState({ data, writeError });
  return false;
}

/**
 * Saves the designs with `save` (true when it worked). When the storage is full, automatic versions make room: a few
 * at first, then all but those `inUse`. If that doesn't help either, every version is put back. The person is told
 * both when versions went and when the designs are not saved.
 */
export function saveMakingRoom(save: () => boolean, inUse: string[]): void {
  if (save()) {
    if (useStorageNotice.getState().kind === "unsaved") useStorageNotice.setState({ kind: null, text: null });
    return;
  }
  const { data, setData } = useHistory.getState();
  for (const keep of [5, 0]) if (dropAutomatic(keep, inUse) && save()) return useStorageNotice.setState(NOTICES.removed);
  if (useHistory.getState().data !== data) setData(data);
  useStorageNotice.setState(NOTICES.unsaved);
}

/** The newest version of a kind, or null. */
export const latestOf = (list: Version[], kind: VersionKind): Version | null => list.find((v) => v.kind === kind) ?? null;
