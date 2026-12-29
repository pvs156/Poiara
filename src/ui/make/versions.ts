/**
 * The numbered versions in the chat. The design as it is right after each change is saved in History, and the message
 * keeps that version's id: so it can be gone back to at any time, also after the page was loaded again.
 */
import { useChat, type ChatMessage } from "@/chat/store";
import type { HistoryState, Version } from "@/history/types";
import { canonical, sameDesign } from "@/history/version";
import type { ProjectDoc } from "@/model/project";
import { openSource } from "@/model/designs";
import { useProject } from "@/model/store";
import { saveAuto, versionsOf } from "@/stores/history";
import { canUndo } from "@/chat/send";

const savedAs = (designId: string, m: ChatMessage) => versionsOf(designId).find((v) => v.id === m.versionId);

/** Brings the open design's cards up to date with it: saves the newest change, and marks what is no longer in the design. */
export function keepVersions(): void {
  const s = useProject.getState();
  const { openId, project } = s;
  const { update } = useChat.getState();
  const changes = (useChat.getState().byDesign[openId] ?? []).filter((m) => m.undoId);
  const newest = changes[changes.length - 1];
  if (!newest) return;
  // Only while the design is just what the change made of it.
  if (!newest.versionId && canUndo(newest.undoId!)) {
    const there = versionsOf(openId)[0];
    const id = there && sameDesign(there.snapshot, project) ? there.id : saveAuto(openSource(s), `Version ${changes.length}`);
    if (id) update(openId, newest.id, { versionId: id });
    return;
  }
  const shown = changes.findLastIndex((m) => {
    const v = savedAs(openId, m);
    return !!v && sameDesign(v.snapshot, project);
  });
  // Emptied again: nothing of them is left.
  if (shown < 0 && project.parts.length) return;
  changes.forEach((m, i) => {
    const undone = i > shown || (i < shown && !!m.undone);
    if (!!m.undone !== undone) update(openId, m.id, { undone });
  });
}

/** The version a message made, when its rules are not those of the design on show. `saved`: null when it is no longer kept. */
export type Past = { name: string; saved: Version | null };

const rulesOf = (d: Pick<ProjectDoc, "behavior">) => canonical(d.behavior ?? { rules: [] });

/**
 * For each message: null when its buttons are right for the design on show. That is told from the designs alone: which
 * version a design was made from can't be known for sure after Undo, going back and changes by hand.
 */
export function pastOf(messages: ChatMessage[], designId: string, project: ProjectDoc, data: HistoryState): (Past | null)[] {
  const list = versionsOf(designId, data);
  const now = rulesOf(project);
  const last = messages.findLast((m) => m.undoId);
  let n = 0;
  return messages.map((m) => {
    if (!m.undoId) return null; // a reply that made no version is about the design on show
    n++;
    const saved = list.find((v) => v.id === m.versionId) ?? null;
    // The newest one may not be saved, as when the browser refused: it fits while nothing has changed since.
    const current = saved ? rulesOf(saved.snapshot) === now : m === last && canUndo(m.undoId);
    return current ? null : { name: `Version ${n}`, saved };
  });
}
