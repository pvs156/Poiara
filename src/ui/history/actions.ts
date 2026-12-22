/** What the History dialog, the Compare view and the top-bar buttons do. Owner: stream B. */
import type { AppEvents } from "@/ui/ext/events";
import type { Version } from "@/history/types";
import { INSTALL_DATE, TICKED_STEPS, recordedWith } from "@/history/recorded";
import { touchesBuild, withDesign, type PinnedKind } from "@/history/version";
import { displayName } from "@/model/designs";
import { isBuilt } from "@/model/built";
import type { ProjectDoc } from "@/model/project";
import { useProject, type UndoStep } from "@/model/store";
import { upgradeSaved } from "@/model/upgradePower";
import { restoreVersion } from "@/stores/checkpoint";
import { currentId, pin, useHistory, versionsOf } from "@/stores/history";
import { useModel, useUi } from "../state";

const UNCHANGED = "The bot on your desk stays as it is: only the design changes. Go ahead?";

const OLDER_PARTS = "It uses an older set of parts, which Poiara updates the next time you load this page.";
/** Would the next page load swap this design's parts for newer ones? */
const willUpgrade = (doc: ProjectDoc) => upgradeSaved(doc, new Date().toISOString()) !== doc;

/**
 * Undo gives back the design an opened project file replaced, and nothing else: say what doesn't come back (`lost`),
 * what stays as the file has it, and how to get a fresh start.
 */
function fileUndoQuestion(now: ProjectDoc, { design, file: lost = [] }: UndoStep): string {
  const stays = recordedWith(now);
  const guide = [stays.includes(TICKED_STEPS) && "ticked steps", stays.includes(INSTALL_DATE) && "install date"].filter(Boolean).join(" and ");
  const others = stays.filter((x) => x !== TICKED_STEPS && x !== INSTALL_DATE);
  return [
    `Undo opening the project file? Your earlier design comes back${lost.length ? `, but not what you had recorded with it: ${lost.join("; ")}` : ""}.`,
    guide && `The build guide keeps the file's ${guide}.`,
    others.length > 0 && `These also stay as they are now: ${others.join("; ")}.`,
    design.layout !== now.layout && "Its parts will be placed inside the way the file's are, so they may not fit, or not match a bot you already built.",
    willUpgrade(withDesign(now, design)) && OLDER_PARTS,
    'To get your design back as a bot of its own that isn\'t built yet, cancel, open History and use "Duplicate as new bot" on "Before opening a project file".',
  ]
    .filter(Boolean)
    .join(" ");
}

/** One step back or forward. On a built bot it asks first when the parts, wiring or body would change. */
export function stepHistory(way: "undo" | "redo"): void {
  const s = useProject.getState();
  const step = (way === "undo" ? s.past : s.future)[s.openId]?.at(-1);
  if (!step) return;
  if (way === "undo" && step.file) {
    if (!confirm(fileUndoQuestion(s.project, step))) return;
  } else if (isBuilt(s.project) && touchesBuild(s.project, step.design) && !confirm(`This bot is already built, and this ${way} changes its parts, wiring or body. ${UNCHANGED}`)) return;
  s[way]();
}

/** Restores a version, asking first on a built bot. Returns what to tell the person, or null when nothing happened. */
export function restoreAsking(v: Version): string | null {
  const s = useProject.getState();
  if (isBuilt(s.project) && !confirm(`This bot is already built. ${UNCHANGED}`)) return null;
  const before = versionsOf(s.openId)[0]?.id;
  if (!restoreVersion(v.id)) return null;
  const { project } = useProject.getState();
  const kept = versionsOf(s.openId)[0];
  const out = [`Restored "${v.label}".`];
  if (useHistory.getState().writeError) out.push("What you had couldn't be saved as a version. Use Undo to go back to it.");
  else if (kept && kept.id !== before) out.push(`What you had is saved as "${kept.label}".`);
  if (willUpgrade(project)) out.push(OLDER_PARTS);
  if (v.snapshot.layout && v.snapshot.layout !== project.layout) out.push("Its parts were placed inside in another way. To get it exactly as it was, use Duplicate as new bot.");
  return out.join(" ");
}

/** A version as a design of its own, opened on its Bot tab. */
export function duplicateVersion(v: Version): void {
  const id = useProject.getState().duplicate(v.designId, v);
  if (!id) return;
  useProject.getState().open(id);
  useUi.getState().setTab("bot");
  useModel.getState().set({ pieces: null, status: "idle" });
}

/** Pins the design an event carries (as it was when the action ran). A design deleted since is ignored. */
export function recordPinned(kind: PinnedKind, e: AppEvents["pack:downloaded"]): void {
  const id = currentId(e.designId);
  const d = useProject.getState().designs.find((x) => x.id === id);
  if (d) pin(kind, { id, name: displayName(d), doc: e.snapshot }, e.at);
}

export const usd = (cents: number) => `$${(cents / 100).toFixed(2)}`;
export const when = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "Unknown time" : d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
};
