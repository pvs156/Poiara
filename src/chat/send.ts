/** The chat orchestrator (browser only): sends a message, applies the reply's edits to the open design, confirm and undo. */
import { useProject } from "@/model/store";
import { isBuilt } from "@/model/upgradeScreen";
import { fitIssuesFor } from "@/geometry/fit";
import type { ChatTurn } from "@/ai/chatPrompt";
import { applyEdits, needsConfirm, parseEdits, restore, snapshotOf, type Edit, type Snapshot } from "./edits";
import { chatRules } from "./rules";
import { designSummary } from "./summary";
import { useChat, type ChatMessage } from "./store";

export const OFFLINE_NOTE = "Working offline — I understand simple commands like *add a speaker* or *make it wider*.";
export const BUILT_CONFIRM = "This bot is already built. Changing this swaps parts you've already wired. Go ahead?";
export const LEFT_AS_IS = "OK, I left it as it is.";
/** For a reply that only changed things. */
export const DEFAULT_REPLY = "Done.";
/** Replaces the reply's own text when every change in it was refused. */
export const COULDNT = "I couldn't do that:";
const couldnt = (refused: string[]) => `${COULDNT} ${refused.join(" ")}`;
const MAX_TURNS = 12;

/** `renamed`: the reply changed the name, so undo puts the old one back (otherwise a later hand rename stays). */
type UndoEntry = { snapshot: Snapshot; rev: number; designId: string; renamed: boolean };
/** In memory only: snapshots are gone after a reload. */
const undos = new Map<string, UndoEntry>();
/** Designs that have shown the offline note since the page loaded. */
const offlineShown = new Set<string>();

const newId = () => crypto.randomUUID();
const project = () => useProject.getState();
const nameOf = (designId: string): string | null => project().designs.find((d) => d.id === designId)?.name ?? null;

export function undoFor(undoId: string): { snapshot: Snapshot; rev: number } | undefined {
  const e = undos.get(undoId);
  return e && { snapshot: e.snapshot, rev: e.rev };
}

/** Only while that design is open and nothing has changed it since the reply. */
export function canUndo(undoId: string): boolean {
  const e = undos.get(undoId);
  return Boolean(e && e.designId === project().openId && e.rev === project().rev);
}

export function undo(undoId: string): void {
  if (!canUndo(undoId)) return;
  const { snapshot, designId, renamed } = undos.get(undoId)!;
  undos.delete(undoId);
  const s = project();
  s.replace(restore(s.project, snapshot));
  if (!renamed || nameOf(designId) === snapshot.name) return;
  if (snapshot.name !== null) s.rename(designId, snapshot.name);
  else {
    // the design had no name before: put that back (rename only takes non-empty names)
    const now = project();
    now.apply({ openId: now.openId, designs: now.designs.map((d) => (d.id === designId ? { ...d, name: null, updatedAt: new Date().toISOString(), dirty: true } : d)) });
  }
}

/** Step 5: snapshot, one `set` (so `rev` moves once), the undo entry, and the reply with its notes. When the edits
 * change nothing, just the reply and any notes (a refusal's reason): no `set`, no Undo. */
function applyAndReply(designId: string, text: string, edits: Edit[]): void {
  const replyOnly = () => useChat.getState().push(designId, { id: newId(), role: "assistant", text });
  if (!edits.length) return replyOnly();
  const s = project();
  const snapshot = snapshotOf(s.project, nameOf(designId));
  const { doc, notes, refused, name } = applyEdits(s.project, edits);
  const renamed = name !== undefined && name !== snapshot.name;
  const extras = { ...(notes.length ? { notes } : {}), ...(refused.length ? { refused } : {}) };
  if (!renamed && JSON.stringify(snapshotOf(doc, snapshot.name)) === JSON.stringify(snapshot)) {
    // nothing changed: nothing to undo. When that's because changes were refused, say so, whatever the reply said.
    if (!notes.length && !refused.length) return replyOnly();
    useChat.getState().push(designId, { id: newId(), role: "assistant", text: refused.length ? couldnt(refused) : text, ...extras });
    return;
  }
  const { prompt, features, parts, pins, shell, firmware } = doc;
  s.set({ prompt, features, parts, pins, shell, firmware });
  if (renamed) s.rename(designId, name);
  const undoId = newId();
  undos.set(undoId, { snapshot, rev: project().rev, designId, renamed });
  useChat.getState().push(designId, { id: newId(), role: "assistant", text, ...extras, undoId });
}

/** Applies the reply, or asks first when the design is built and the edits would change its parts, body or size. */
function handleReply(designId: string, reply: string, edits: Edit[]): void {
  const text = reply.trim() || DEFAULT_REPLY;
  if (project().openId !== designId) {
    // the person switched designs while waiting: don't change the one now open
    useChat.getState().push(designId, { id: newId(), role: "assistant", text });
    return;
  }
  if (edits.length && needsConfirm(project().project, edits)) {
    const ask = reply.trim() ? `${reply.trim()}\n\n${BUILT_CONFIRM}` : BUILT_CONFIRM;
    useChat.getState().push(designId, { id: newId(), role: "assistant", text: ask, pending: { edits } });
    return;
  }
  applyAndReply(designId, text, edits);
}

/** The offline note, once per design per page load. */
function noteOffline(designId: string): void {
  if (offlineShown.has(designId)) return;
  offlineShown.add(designId);
  useChat.getState().push(designId, { id: newId(), role: "system", text: OFFLINE_NOTE });
}

/** `rules`: the server answered with its own rules (no Claude key, or past the daily limit). */
async function askServer(turns: ChatTurn[]): Promise<{ reply: string; edits: Edit[]; rules: boolean } | null> {
  const { project: doc } = project();
  const summary = designSummary(doc, fitIssuesFor(doc));
  try {
    const r = await fetch("/api/chat", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ turns, summary, built: isBuilt(doc), doc }) });
    if (r.status !== 200) return null;
    const body = (await r.json()) as { reply?: unknown; edits?: unknown; source?: unknown };
    return { reply: typeof body.reply === "string" ? body.reply : "", edits: Array.isArray(body.edits) ? parseEdits(body.edits).edits : [], rules: body.source === "rules" };
  } catch {
    return null;
  }
}

export async function sendChat(text: string): Promise<void> {
  const message = text.trim();
  if (!message) return;
  const designId = project().openId;
  const chat = useChat.getState();
  chat.push(designId, { id: newId(), role: "user", text: message });

  const turns: ChatTurn[] = (useChat.getState().byDesign[designId] ?? [])
    .filter((m): m is ChatMessage & { role: "user" | "assistant" } => m.role !== "system")
    .slice(-MAX_TURNS)
    .map((m) => ({ role: m.role, text: m.text }));

  const answer = await askServer(turns);
  if (answer) {
    if (answer.rules) noteOffline(designId);
    return handleReply(designId, answer.reply, answer.edits);
  }

  noteOffline(designId);
  const local = chatRules(message, project().project);
  handleReply(designId, local.reply, local.edits);
}

/** The person's answer to a built-design confirm. Answers once; only on the design it belongs to, while it's open. */
export function confirmPending(messageId: string, yes: boolean): void {
  const designId = project().openId;
  const msg = useChat.getState().byDesign[designId]?.find((m) => m.id === messageId);
  if (!msg?.pending) return;
  const { edits } = msg.pending;
  useChat.getState().update(designId, messageId, { pending: undefined });
  if (yes) applyAndReply(designId, DEFAULT_REPLY, edits);
  else useChat.getState().push(designId, { id: newId(), role: "assistant", text: LEFT_AS_IS });
}
