import { create } from "zustand";
import { persist, type PersistStorage } from "zustand/middleware";
import { addDesign, initialState, openDesign, readSaved, removeDesign, renameDesign, updateOpen, type DesignsState } from "./designs";
import { ProjectDocSchema, newProject, type ProjectDoc } from "./project";
import { upgradeSaved } from "./upgradePower";
import { withLayout } from "./built";
import { defaultCountry, isCountry } from "@/catalog/regions";
import { useChat } from "@/chat/store";

/** The legacy single-project key: read once, when DESIGNS_KEY is absent, and left in place. */
export const STORAGE_KEY = "poiara.project.v1";
export const DESIGNS_KEY = "poiara.designs.v1";

export function exportProjectJson(p: ProjectDoc): string {
  return JSON.stringify(p, null, 2);
}

export function importProjectJson(s: string): ProjectDoc {
  let raw: unknown;
  try {
    raw = JSON.parse(s);
  } catch {
    throw new Error("This file is not a Poiara project (it isn't valid JSON).");
  }
  const parsed = ProjectDocSchema.safeParse(raw);
  if (!parsed.success) throw new Error("This file is not a Poiara project (fields are missing or wrong).");
  return upgradeSaved(parsed.data, new Date().toISOString());
}

/** The browser's country, for projects that don't have one yet (new, imported, or saved before regions). */
function withRegion(p: ProjectDoc): ProjectDoc {
  if (isCountry(p.region)) return p; // persisted storage isn't schema-checked: replace codes this build doesn't know
  const language = typeof navigator === "undefined" ? "" : (navigator.language ?? "");
  return { ...p, region: defaultCountry(language) };
}

const newId = () => crypto.randomUUID();
const nowIso = () => new Date().toISOString();
/** Every design gets a region (new, imported, synced or saved before regions). */
const withRegions = (s: DesignsState): DesignsState =>
  s.designs.every((d) => isCountry(d.doc.region)) ? s : { ...s, designs: s.designs.map((d) => (isCountry(d.doc.region) ? d : { ...d, doc: withRegion(d.doc) })) };
/** Unbuilt designs with an older screen move to the 2.4-inch one, and ones from before the power hub move to it
 * (saved, synced, or from another tab). */
const withScreens = (s: DesignsState): DesignsState => {
  const now = nowIso();
  const designs = s.designs.map((d) => {
    const doc = upgradeSaved(d.doc, now);
    return doc === d.doc ? d : { ...d, doc };
  });
  return designs.every((d, i) => d === s.designs[i]) ? s : { ...s, designs };
};
/** Every design records its layout once: "legacy" if it is built when first seen, "zones" otherwise. A recorded
 * layout is never changed, so ticking or unticking guide steps can't move parts. */
const withLayouts = (s: DesignsState): DesignsState =>
  s.designs.every((d) => d.doc.layout) ? s : { ...s, designs: s.designs.map((d) => (d.doc.layout ? d : { ...d, doc: withLayout(d.doc) })) };
/** What every list goes through on its way in from outside (saved, synced, another tab). Edits only fill in regions
 * and missing layouts: upgrading on every edit would move a design to the new screen mid-guide (unticking a step, say).
 * The screen upgrade runs before the layout is recorded, so an upgraded design is placed by zones. */
const prepare = (s: DesignsState): DesignsState => withLayouts(withScreens(withRegions(s)));
const openDoc = (s: DesignsState) => (s.designs.find((d) => d.id === s.openId) ?? s.designs[0]).doc;

type Store = DesignsState & {
  /** Always the open design's doc. */
  project: ProjectDoc;
  /** Counts changes to the open design (not saved): chat Undo is offered only while this hasn't moved. Guide-only
   * patches (`guide`, `installedAt`), firmware-status patches, renames and switching designs don't count. */
  rev: number;
  set: (patch: Partial<ProjectDoc>) => void;
  replace: (p: ProjectDoc) => void;
  /** Clears the open design in place. */
  reset: (prompt?: string) => void;
  /** Adds a fresh design, opens it, and returns its id. */
  newDesign: (prompt?: string) => string;
  open: (id: string) => void;
  rename: (id: string, name: string) => void;
  remove: (id: string) => void;
  /** Replaces the whole list (used by account sync). */
  apply: (next: DesignsState) => void;
  /** Records that design `id` was installed to a bot at `at` (whichever design is open by then). */
  markInstalled: (id: string, at: string) => void;
};

/** Patches that don't change the design itself: the build guide's progress, the firmware status that the Code,
 * Export and guide panels record when they mount, and the V1 fields that describe the builder, the purchase, the
 * printer and the checks. `template`, `substitutes` and `behavior` are part of the design (src/model/v1/revision.ts). */
const NON_DESIGN_KEYS: string[] = ["guide", "installedAt", "firmware", "intake", "costs", "sourcing", "printer", "measured", "sim", "commission"];

/** True while taking another tab's list, so it isn't written straight back (each tab keeps its own open design). */
let fromOtherTab = false;

/** localStorage under DESIGNS_KEY; when that is absent, the legacy single project is read once (and left in place). */
const designsStorage: PersistStorage<DesignsState> = {
  getItem: () => {
    if (typeof localStorage === "undefined") return null;
    const state = readSaved(localStorage.getItem(DESIGNS_KEY), localStorage.getItem(STORAGE_KEY), newId(), nowIso());
    return state ? { state, version: 0 } : null;
  },
  setItem: (_name, value) => {
    if (fromOtherTab) return;
    try {
      localStorage.setItem(DESIGNS_KEY, JSON.stringify(value));
    } catch {
      // storage full or blocked: keep working in memory
    }
  },
  removeItem: () => localStorage.removeItem(DESIGNS_KEY),
};

export const useProject = create<Store>()(
  persist(
    (setState, get) => {
      const show = (next: DesignsState, bump = false) =>
        setState({ designs: next.designs, openId: next.openId, project: openDoc(next), rev: get().rev + (bump ? 1 : 0) });
      const go = (raw: DesignsState, bump = false) => show(withLayouts(withRegions(raw)), bump);
      const cur = (): DesignsState => ({ designs: get().designs, openId: get().openId });
      const start = prepare(initialState(newId(), nowIso()));
      return {
        ...start,
        project: openDoc(start),
        rev: 0,
        set: (patch) => go(updateOpen(cur(), { ...get().project, ...patch }, nowIso()), !Object.keys(patch).every((k) => NON_DESIGN_KEYS.includes(k))),
        replace: (p) => go(updateOpen(cur(), p, nowIso()), true),
        reset: (prompt = "") => go(updateOpen(cur(), newProject(prompt), nowIso()), true),
        newDesign: (prompt) => {
          const id = newId();
          go(addDesign(cur(), id, nowIso(), prompt));
          return id;
        },
        open: (id) => go(openDesign(cur(), id)),
        rename: (id, name) => go(renameDesign(cur(), id, name, nowIso())),
        remove: (id) => {
          go(removeDesign(cur(), id, newId(), nowIso()));
          useChat.getState().clear(id);
        },
        apply: (next) => {
          const before = get().project;
          const p = prepare(next);
          // sync or another tab replaced the open design's contents: that counts as a change
          show(p, p.openId === get().openId && JSON.stringify(openDoc(p)) !== JSON.stringify(before));
        },
        markInstalled: (id, at) => {
          const s = cur();
          if (!s.designs.some((d) => d.id === id)) return;
          go({ ...s, designs: s.designs.map((d) => (d.id === id ? { ...d, doc: { ...d.doc, installedAt: at }, updatedAt: at, dirty: true } : d)) });
        },
      };
    },
    {
      name: DESIGNS_KEY,
      storage: designsStorage,
      partialize: (s) => ({ designs: s.designs, openId: s.openId }),
      merge: (persisted, current) => {
        const p = persisted ? prepare(persisted as DesignsState) : undefined;
        return p ? { ...current, designs: p.designs, openId: p.openId, project: openDoc(p) } : current;
      },
    },
  ),
);

// Another tab saved its list: take it, keeping this tab's open design when it still exists, so neither tab's
// next save wipes designs the other one made.
// (Typed without the DOM lib: the Worker's type check compiles this file too.)
type StorageEventLike = { key: string | null; newValue: string | null };
const win = (globalThis as { window?: { addEventListener(type: "storage", fn: (e: StorageEventLike) => void): void } }).window;
if (win) {
  win.addEventListener("storage", (e) => {
    if (e.key !== DESIGNS_KEY || !e.newValue) return;
    const theirs = readSaved(e.newValue, null, newId(), nowIso());
    if (!theirs) return;
    const mine = useProject.getState().openId;
    fromOtherTab = true;
    try {
      useProject.getState().apply({ designs: theirs.designs, openId: theirs.designs.some((d) => d.id === mine) ? mine : theirs.openId });
    } finally {
      fromOtherTab = false;
    }
  });
}
