import { create } from "zustand";
import { persist, type PersistStorage } from "zustand/middleware";
import { addDesign, duplicateDesign, fromLegacy, initialState, openDesign, readList, removeDesign, renameDesign, sourceOf, updateOpen, type DesignsState, type LocalDesign } from "./designs";
import { ProjectDocSchema, newProject, type ProjectDoc } from "./project";
import { upgradeSaved } from "./upgradeParts";
import { layoutOf, withLayout } from "./built";
import { defaultCountry, isCountry } from "@/catalog/regions";
import { useChat } from "@/chat/store";
import { describeChange } from "@/history/change";
import { recordedWith } from "@/history/recorded";
import type { Version } from "@/history/types";
import { isEmptyDesign, restoreInto, sameDesign, versionsInUse, withDesign } from "@/history/version";
import { DESIGN_KEYS, designSnapshot, type DesignSnapshot } from "./v1/revision";
import { moveDevices } from "@/stores/devices";
import { KEPT_LIST, keepRaw, keptText, useKept } from "@/stores/keep";
import { currentId, forgetHistory, moveHistory, saveBefore, saveMakingRoom, versionsOf, within } from "@/stores/history";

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
/** Unbuilt designs made from the older parts move to the ones bots are made from now
 * (saved, synced, or from another tab). Each one is kept as a version first. A design that `isHere` already is left
 * alone: an older version the person restored stays until the next page load. */
const withScreens = (s: DesignsState, isHere: (d: LocalDesign) => boolean = () => false): DesignsState => {
  const now = nowIso();
  const designs = s.designs.map((d) => {
    if (isHere(d)) return d;
    const doc = upgradeSaved(d.doc, now);
    if (doc === d.doc) return d;
    saveBefore(sourceOf(d), "Before Poiara updated its parts", false);
    return { ...d, doc };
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
const prepare = (s: DesignsState, isHere?: (d: LocalDesign) => boolean): DesignsState => withLayouts(withScreens(withRegions(s), isHere));
const openDoc = (s: DesignsState) => (s.designs.find((d) => d.id === s.openId) ?? s.designs[0]).doc;

/** Where a step came from, when it wasn't an edit of the design. */
type From = {
  /** Someone else's work replaced the design (the account's copy, another tab): undoing it saves that work under this label. */
  outside?: string;
  /** A project file was opened, and replaced (or cleared) what was recorded with the design here, or its layout. Undo
   * leaves those as the file has them. In words: what the design had recorded before it. */
  file?: string[];
};
/** One step of undo or redo: the design, and the firmware status that went with it. */
export type UndoStep = From & { design: DesignSnapshot; firmware: ProjectDoc["firmware"] };
type Steps = Record<string, UndoStep[]>;
/** Undo and redo steps per design, newest last. This session only: never saved. */
type AllSteps = { past: Steps; future: Steps };
/** What a change is called and whether it is one step of a burst, where the store knows better than describeChange. */
type How = { label?: string; drag?: string | null; from?: From };
/** The most steps kept per design. */
const MAX_STEPS = 100;

type Store = DesignsState & AllSteps & {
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
  /** One step back or forward on the open design. Only the design changes: never the guide, the install, the layout or
   * anything else about the bot. False when there is no step. */
  undo: () => boolean;
  redo: () => boolean;
  /** Puts a version's design into the open design (one undo step). The caller saves what was there first: see
   * restoreVersion in src/stores/checkpoint.ts. */
  restore: (version: Pick<Version, "snapshot">) => void;
  /** Adds a copy of design `id` (or of one of its versions) without opening it. Its new id, or null. */
  duplicate: (id: string, version?: Pick<Version, "snapshot" | "designName">) => string | null;
  /** The account gave design `from` the id `to`: its versions, undo steps, robots and chat go with it. Call before `apply`. */
  followId: (from: string, to: string) => void;
  /** Records that design `id` was installed to a bot at `at` (whichever design is open by then). */
  markInstalled: (id: string, at: string) => void;
};

/** Patches that don't change the design itself: the build guide's progress, the firmware status that the Code,
 * Export and guide panels record when they mount, and the V1 fields that describe the builder, the purchase, the
 * printer and the checks. `template`, `substitutes` and `behavior` are part of the design (src/model/v1/revision.ts). */
const NON_DESIGN_KEYS: string[] = ["guide", "installedAt", "firmware", "intake", "costs", "sourcing", "printer", "measured", "sim", "commission"];

/** True while taking another tab's list, so it isn't written straight back (each tab keeps its own open design). */
let fromOtherTab = false;

/** The designs came from the legacy key: the id just given to them is not saved anywhere yet. */
let unsavedId = false;

/** The saved projects this release can't read: they go back beside the others on every save. */
let unread: unknown[] = [];
/** The saved text that isn't a list at all, until it has been copied. */
let broken: string | null = null;
/** Reads a saved list, keeping hold of what can't be read and saying so. Null when no project can be read. */
function take(raw: string): DesignsState | null {
  const list = readList(raw, newId);
  if (list.broken) broken = raw;
  else [unread, broken] = [list.unread, null];
  useKept.setState({ text: list.broken ? KEPT_LIST : keptText(unread.length) });
  return list.state;
}

/** localStorage under DESIGNS_KEY; when that is absent, the legacy single project is read once (and left in place). */
const designsStorage: PersistStorage<DesignsState> = {
  getItem: () => {
    if (typeof localStorage === "undefined") return null;
    const current = localStorage.getItem(DESIGNS_KEY);
    const saved = current ? take(current) : null;
    const state = saved ?? fromLegacy(localStorage.getItem(STORAGE_KEY), newId(), nowIso());
    unsavedId = state !== null && !saved;
    return state ? { state, version: 0 } : null;
  },
  setItem: (_name, value) => {
    if (fromOtherTab) return;
    if (!("localStorage" in globalThis)) return;
    const text = JSON.stringify(unread.length ? { ...value, state: { ...value.state, unread } } : value);
    // Full: the design itself matters more than its automatic versions, so they make room.
    saveMakingRoom(() => {
      try {
        if (broken !== null && !keepRaw(DESIGNS_KEY, broken)) return false;
        broken = null;
        localStorage.setItem(DESIGNS_KEY, text);
        return true;
      } catch {
        return false; // storage full or blocked: keep working in memory
      }
    }, value.state.designs.flatMap((d) => versionsInUse(d.doc)));
  },
  removeItem: () => localStorage.removeItem(DESIGNS_KEY),
};

export const useProject = create<Store>()(
  persist(
    (setState, get) => {
      const show = (next: DesignsState, bump = false, steps: Partial<AllSteps> = {}) =>
        setState({ designs: next.designs, openId: next.openId, project: openDoc(next), rev: get().rev + (bump ? 1 : 0), ...steps });
      const go = (raw: DesignsState, bump = false, steps?: Partial<AllSteps>) => show(withLayouts(withRegions(raw)), bump, steps);
      const cur = (): DesignsState => ({ designs: get().designs, openId: get().openId });
      const start = prepare(initialState(newId(), nowIso()));
      const openNow = () => get().designs.find((d) => d.id === get().openId) ?? get().designs[0];
      const stepOf = (doc: ProjectDoc): UndoStep => ({ design: designSnapshot(doc), firmware: doc.firmware });
      /** The burst of small steps going on (a slider drag, typing): they undo as one. */
      let burst: { id: string; key: string; at: number } | null = null;
      /**
       * Every change to a design passes here just before it happens: saves an automatic version and adds an undo step.
       * Returns `steps` with the new one, to store with the change; as they were when the design stays the same (guide ticks, purchases, …).
       * `label` and `drag` replace what describeChange says; `from` goes on the step.
       */
      const remember = (d: LocalDesign, after: ProjectDoc, how: How = {}, steps: AllSteps = { past: get().past, future: get().future }): AllSteps => {
        if (sameDesign(d.doc, after)) return steps;
        const { from, ...words } = how;
        const change = { ...describeChange(d.doc, after), ...words };
        saveBefore(sourceOf(d), change.label, change.drag !== null);
        // The first message names an empty design before it has anything in it: not a step.
        if (isEmptyDesign(d.doc) && isEmptyDesign(after) && !d.doc.prompt.trim()) return steps;
        const now = Date.now();
        const going = change.drag !== null && burst?.id === d.id && burst.key === change.drag && within(now - burst.at);
        burst = change.drag === null ? null : { id: d.id, key: change.drag, at: now };
        const { past, future } = steps;
        return {
          past: going ? past : { ...past, [d.id]: [...(past[d.id] ?? []), { ...stepOf(d.doc), ...from }].slice(-MAX_STEPS) },
          future: future[d.id]?.length ? { ...future, [d.id]: [] } : future,
        };
      };
      /** Changes the open design, remembering what it was. */
      const change = (after: ProjectDoc, bump: boolean, how?: How) => {
        const steps = remember(openNow(), after, how);
        go(updateOpen(cur(), after, nowIso()), bump, steps);
      };
      /** Takes the last step off `from`, and puts the design as it is now on `to`. */
      const step = (from: "past" | "future", to: "past" | "future"): boolean => {
        const { [from]: source, [to]: target, openId: id, project } = get();
        const last = source[id]?.at(-1);
        if (!last) return false;
        burst = null;
        const { design, firmware, ...origin } = last;
        // The work being undone was done elsewhere and may exist nowhere else once this design is saved over it.
        if (from === "past" && origin.outside) saveBefore(sourceOf(openNow()), origin.outside, false);
        const doc = { ...withDesign(project, design), firmware };
        const steps = { [from]: { ...source, [id]: source[id].slice(0, -1) }, [to]: { ...target, [id]: [...(target[id] ?? []), { ...stepOf(project), ...origin }] } };
        go(updateOpen(cur(), doc, nowIso()), true, steps);
        return true;
      };
      const without = (all: Steps, id: string): Steps => {
        const rest = { ...all };
        delete rest[id];
        return rest;
      };
      return {
        ...start,
        project: openDoc(start),
        rev: 0,
        past: {},
        future: {},
        set: (patch) => {
          const keys = Object.keys(patch);
          const design = keys.filter((k) => (DESIGN_KEYS as readonly string[]).includes(k));
          const bump = !keys.every((k) => NON_DESIGN_KEYS.includes(k));
          const after = { ...get().project, ...patch };
          // A control being dragged or typed in sets its own key and nothing else. A chat reply sets the whole design at
          // once, even when only one size differs: always a change of its own.
          if (design.length) change(after, bump, design.length > 1 ? { drag: null } : undefined);
          else go(updateOpen(cur(), after, nowIso()), bump);
        },
        // The chat's Undo puts fields back into the same doc; a project file brings a guide of its own.
        replace: (p) => {
          const { project } = get();
          const lost = recordedWith(project);
          const stays = lost.length > 0 || recordedWith(p).length > 0 || layoutOf(p) !== layoutOf(project);
          const file: How = { label: "Before opening a project file", drag: null, from: stays ? { file: lost } : {} };
          change(p, true, p.guide === project.guide ? { label: "Before undoing a chat change", drag: null } : file);
        },
        reset: (prompt = "") => change(newProject(prompt), true, { label: "Before clearing the design", drag: null }),
        undo: () => step("past", "future"),
        redo: () => step("future", "past"),
        restore: (version) => {
          const d = openNow();
          const doc = restoreInto(d.doc, version);
          burst = null;
          const { past, future } = get();
          go(updateOpen(cur(), doc, nowIso()), true, { past: { ...past, [d.id]: [...(past[d.id] ?? []), stepOf(d.doc)].slice(-MAX_STEPS) }, future: { ...future, [d.id]: [] } });
        },
        duplicate: (id, version) => {
          const copy = newId();
          const next = duplicateDesign(cur(), id, copy, nowIso(), version);
          if (!next.designs.some((d) => d.id === copy)) return null;
          go(next);
          return copy;
        },
        followId: (from, to) => {
          moveHistory(from, to);
          moveDevices(from, to);
          useChat.getState().move(from, to);
          const move = (all: Steps): Steps => (all[from] ? { ...without(all, from), [to]: all[from] } : all);
          setState({ past: move(get().past), future: move(get().future) });
        },
        newDesign: (prompt) => {
          const id = newId();
          go(addDesign(cur(), id, nowIso(), prompt));
          return id;
        },
        open: (id) => go(openDesign(cur(), id)),
        rename: (id, name) => go(renameDesign(cur(), id, name, nowIso())),
        remove: (id) => {
          go(removeDesign(cur(), id, newId(), nowIso()), false, { past: without(get().past, id), future: without(get().future, id) });
          useChat.getState().clear(id);
          forgetHistory(id);
        },
        apply: (next) => {
          const before = get().project;
          const mine = cur().designs;
          const outside: How = fromOtherTab
            ? { label: "Before a change in another tab", drag: "outside", from: { outside: "Before undoing a change from another tab" } }
            : { label: "Before taking the account's copy", drag: null, from: { outside: "Before undoing the account's copy" } };
          let steps: AllSteps = { past: get().past, future: get().future };
          for (const d of mine) {
            const theirs = next.designs.find((x) => x.id === d.id);
            if (theirs) steps = remember(d, theirs.doc, outside, steps);
            else if (!fromOtherTab) forgetHistory(d.id); // gone from the account; another tab clears its own
          }
          // Mostly this browser's own designs come back, saved or with a new id: only what is new here gets the upgrade.
          const p = prepare(next, (d) => mine.some((x) => (x.id === d.id ? sameDesign(x.doc, d.doc) : x.doc === d.doc)));
          // sync or another tab replaced the open design's contents: that counts as a change
          show(p, p.openId === get().openId && JSON.stringify(openDoc(p)) !== JSON.stringify(before), steps);
        },
        markInstalled: (installed, at) => {
          const id = currentId(installed); // the account may have given it a new one meanwhile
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

// A version was saved while reading the legacy key: save the design's new id too, or the next load would give it
// another one and leave that version behind.
if (unsavedId && versionsOf(useProject.getState().openId).length) useProject.setState({});

// Another tab saved its list: take it, keeping this tab's open design when it still exists, so neither tab's
// next save wipes designs the other one made.
// (Typed without the DOM lib: the Worker's type check compiles this file too.)
type StorageEventLike = { key: string | null; newValue: string | null };
const win = (globalThis as { window?: { addEventListener(type: "storage", fn: (e: StorageEventLike) => void): void } }).window;
if (win) {
  win.addEventListener("storage", (e) => {
    if (e.key !== DESIGNS_KEY || !e.newValue) return;
    // Nothing this release can read any more: a blank project, so that this tab doesn't write over the newer ones.
    const theirs = take(e.newValue) ?? (broken === null && unread.length ? initialState(newId(), nowIso()) : null);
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
