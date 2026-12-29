/**
 * The numbered versions in the chat. The design as it is right after each change is saved in History, and the message
 * keeps that version's id: so it can be gone back to at any time, also after the page was loaded again.
 */
import { useChat, type ChatMessage } from "@/chat/store";
import type { HistoryState, Version } from "@/history/types";
import { sameDesign } from "@/history/version";
import type { ProjectDoc } from "@/model/project";
import { openSource } from "@/model/designs";
import { useProject } from "@/model/store";
import { saveAuto, versionsOf } from "@/stores/history";
import { canUndo } from "@/chat/send";

const savedAs = (designId: string, m: ChatMessage) => versionsOf(designId).find((v) => v.id === m.versionId);

/** The first change that came after the design on show: a Redo would bring it back, or History saved it later than this design. */
function firstGone(openId: string, project: ProjectDoc, changes: ChatMessage[]): number {
  const list = versionsOf(openId);
  const here = list.findIndex((v) => sameDesign(v.snapshot, project)); // newest first
  const ahead = useProject.getState().future[openId] ?? [];
  const first = changes.findIndex((m) => {
    const at = list.findIndex((v) => v.id === m.versionId);
    return at >= 0 && (at < here || ahead.some((step) => sameDesign(step.design, list[at].snapshot)));
  });
  return first < 0 ? changes.length : first;
}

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
  // Emptied again: nothing of them is left. On show, but no version: what came after it is gone, the rest stays as it was marked.
  const gone = shown >= 0 ? shown + 1 : project.parts.length ? firstGone(openId, project, changes) : 0;
  changes.forEach((m, i) => {
    const undone = i >= gone || (i !== shown && !!m.undone);
    if (!!m.undone !== undone) update(openId, m.id, { undone });
  });
}

/** The version a message belongs to, when that is not the design on show. `saved`: null when it is no longer kept. */
export type Past = { name: string; saved: Version | null };

/** For each message: null when it is about the design on show, as every reply is that made no version. */
export function pastOf(messages: ChatMessage[], designId: string, project: ProjectDoc, data: HistoryState): (Past | null)[] {
  const list = versionsOf(designId, data);
  const changes = messages.filter((m) => m.undoId).map((m) => ({ m, saved: list.find((v) => v.id === m.versionId) ?? null }));
  const same = changes.map(({ saved }) => !!saved && sameDesign(saved.snapshot, project));
  // Changed by hand since: then it comes from the newest version that is still in it.
  const from = same.includes(true) ? -1 : changes.findLastIndex(({ m }) => !m.undone);
  let at = -1;
  return messages.map((m) => {
    if (!m.undoId) return null;
    at++;
    return same[at] || at === from ? null : { name: `Version ${at + 1}`, saved: changes[at].saved };
  });
}
