/** The chat orchestrator (browser only): sends a message, applies the reply's edits to the open design, confirm and undo. */
import { useProject } from "@/model/store";
import { isBuilt } from "@/model/upgradeScreen";
import { fitIssuesFor } from "@/geometry/fit";
import type { ChatTurn } from "@/ai/chatPrompt";
import { mapPrompt, mapPromptRules } from "@/ai/mapPrompt";
import { restyle } from "@/derive/design";
import { explainUnsupported, TOPICS } from "@/intake/clarify";
import { gatedDraft, openDraft, type IntakeDraft } from "@/intake/draft";
import { readIntent, type Intent } from "@/intake/intent";
import { allWants, planSave, wantsOf, type Wants } from "@/intake/summary";
import { FEATURES } from "@/catalog/features";
import { DEFAULT_SHELL_PARAMS, type ProjectDoc } from "@/model/project";
import { checkpoint } from "@/stores/checkpoint";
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
/** A first message whose design was closed before it could be read. */
export const SWITCHED = "You opened another bot before I could start this one. Send your message again.";
const MAX_TURNS = 12;

/** `renamed`: the reply changed the name, so undo puts the old one back (otherwise a later hand rename stays).
 * `unsupported`: what the design listed as left out before the reply. */
type UndoEntry = { snapshot: Snapshot; rev: number; designId: string; renamed: boolean; unsupported: string[] };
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
  const { snapshot, designId, renamed, unsupported } = undos.get(undoId)!;
  undos.delete(undoId);
  const s = project();
  s.replace({ ...restore(s.project, snapshot), unsupported });
  if (!renamed || nameOf(designId) === snapshot.name) return;
  if (snapshot.name !== null) s.rename(designId, snapshot.name);
  else {
    // the design had no name before: put that back (rename only takes non-empty names)
    const now = project();
    now.apply({ openId: now.openId, designs: now.designs.map((d) => (d.id === designId ? { ...d, name: null, updatedAt: new Date().toISOString(), dirty: true } : d)) });
  }
}

const sameJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** What goes into the design with a reply's edits, in the same `set`. */
type Extra = {
  patch?: Partial<ProjectDoc>;
  /** Write the patch even when the edits change nothing. */
  always?: boolean;
  /** Put "Check this build fits you" under the reply, once the design has parts. */
  offer?: boolean;
};

/** Step 5: snapshot, one `set` (so `rev` moves once), the undo entry, and the reply with its notes. When the edits
 * change nothing, just the reply and any notes (a refusal's reason): no Undo. */
function applyAndReply(designId: string, text: string, edits: Edit[], { patch = {}, always = false, offer = false }: Extra = {}): void {
  const s = project();
  const changed = Object.fromEntries(Object.entries(patch).filter(([k, v]) => !sameJson(v, s.project[k as keyof ProjectDoc])));
  const say = (m: Partial<ChatMessage>) =>
    useChat.getState().push(designId, { id: newId(), role: "assistant", text, ...m, ...(offer && project().project.parts.length ? { intake: openDraft("offer") } : {}) });
  const nothing = (m: Partial<ChatMessage> = {}) => {
    if (always && Object.keys(changed).length) s.set(changed);
    say(m);
  };
  if (!edits.length) return nothing();
  const snapshot = snapshotOf(s.project, nameOf(designId));
  const { unsupported } = s.project;
  const { doc, notes, refused, name } = applyEdits(s.project, edits);
  const renamed = name !== undefined && name !== snapshot.name;
  const extras = { ...(notes.length ? { notes } : {}), ...(refused.length ? { refused } : {}) };
  // nothing changed: nothing to undo. When that's because changes were refused, say so, whatever the reply said.
  if (!renamed && sameJson(snapshotOf(doc, snapshot.name), snapshot)) return nothing({ ...(refused.length ? { text: couldnt(refused) } : {}), ...extras });
  const { prompt, features, parts, pins, shell, firmware } = doc;
  s.set({ prompt, features, parts, pins, shell, firmware, ...changed });
  if (renamed) s.rename(designId, name);
  const undoId = newId();
  undos.set(undoId, { snapshot, rev: project().rev, designId, renamed, unsupported });
  say({ ...extras, undoId });
}

/** Applies the reply, or asks first when the design is built and the edits would change its parts, body or size. */
function handleReply(designId: string, reply: string, edits: Edit[], extra?: Extra): void {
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
  applyAndReply(designId, text, edits, extra);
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

/** Asks for a reply to the design's last message and applies it. */
async function answerChat(designId: string, message: string, extra?: () => Promise<Extra>): Promise<void> {
  const turns: ChatTurn[] = (useChat.getState().byDesign[designId] ?? [])
    .filter((m): m is ChatMessage & { role: "user" | "assistant" } => m.role !== "system")
    .slice(-MAX_TURNS)
    .map((m) => ({ role: m.role, text: m.text }));

  const answer = await askServer(turns);
  const more = await extra?.();
  if (answer) {
    if (answer.rules) noteOffline(designId);
    return handleReply(designId, answer.reply, answer.edits, more);
  }

  noteOffline(designId);
  const local = chatRules(message, project().project);
  handleReply(designId, local.reply, local.edits, more);
}

const say = (designId: string, role: "user" | "assistant", text: string, intake?: IntakeDraft) => useChat.getState().push(designId, { id: newId(), role, text, ...(intake ? { intake } : {}) });

export async function sendChat(text: string): Promise<void> {
  const message = text.trim();
  if (!message) return;
  const designId = project().openId;
  say(designId, "user", message);
  await answerChat(designId, message);
}

/** The person's answer to a built-design confirm. Answers once; only on the design it belongs to, while it's open. */
export function confirmPending(messageId: string, yes: boolean): void {
  const designId = project().openId;
  const msg = useChat.getState().byDesign[designId]?.find((m) => m.id === messageId);
  if (!msg?.pending) return;
  const { edits, wants } = msg.pending;
  useChat.getState().update(designId, messageId, { pending: undefined });
  if (!yes) return say(designId, "assistant", LEFT_AS_IS);
  if (wants) checkpoint("before-regeneration", CHECKPOINT_LABEL);
  applyAndReply(designId, DEFAULT_REPLY, edits, wants ? { patch: { intake: { ...project().project.intake, ...wants } } } : {});
}

/* ---------- The first message, and the requirements card ---------- */

const CHECKPOINT_LABEL = "Before changing the requirements";
/** A card that came before any parts, on a message that built nothing. */
const gated = (m: ChatMessage): boolean => Boolean(m.intake && m.intake.why !== "fit");

/** No parts, and nothing has been built or answered in the chat yet (a requirements card doesn't count). */
export function isFirstMessage(): boolean {
  const s = project();
  return !s.project.parts.length && (useChat.getState().byDesign[s.openId] ?? []).every((m) => m.role !== "assistant" || gated(m) || m.text === SWITCHED);
}

const cardText = (intent: Intent): string =>
  intent.ambiguity ? `There are a few ways to ${TOPICS.find((t) => t.id === intent.ambiguity!.topic)!.way}. Which is closest?` : `${explainUnsupported(intent.unsupported)} You could start from one of these:`;

/**
 * The first message on an empty design. When the sentence could mean several things, or nothing in it can be built, a
 * requirements card comes first: no parts, no body. Otherwise the design starts from its body's own sizes, takes the
 * sentence as its description (and so its name) unless it has one, and is built at once.
 */
export async function startChat(text: string): Promise<void> {
  const message = text.trim();
  if (!message) return;
  const designId = project().openId;
  // an earlier card is answered by describing the bot again
  let previous: string | undefined;
  for (const m of useChat.getState().byDesign[designId] ?? [])
    if (m.intake && gated(m) && m.intake.stage !== "replaced") {
      previous = m.intake.sentence;
      useChat.getState().update(designId, m.id, { intake: { ...m.intake, stage: "replaced" } });
    }
  say(designId, "user", message);

  const rules = mapPromptRules(message);
  let intent = readIntent(message, rules);
  // A sentence the rules understand whole isn't held up: Claude's reading of it (for what is left out) comes with the reply.
  const clean = !intent.ambiguity && intent.features.length > 0 && !intent.unsupported.length;
  const mapped = intent.ambiguity ? Promise.resolve(rules) : mapPrompt(message);
  if (!clean) intent = readIntent(message, await mapped);

  const s = project();
  if (s.openId !== designId) return say(designId, "assistant", SWITCHED);
  const said = s.project.prompt.trim();
  const unnamed = !said || said === previous;

  if (!intent.features.length) {
    // Kept as the description so the bot can be found again in My bots; an ambiguous one is named once it is chosen.
    // The set also saves a design that has never been changed: without it a reload would lose the card with its design.
    s.set(!intent.ambiguity && unnamed ? { prompt: message } : {});
    return say(designId, "assistant", cardText(intent), gatedDraft(intent, message));
  }

  const stated = Object.keys(intent.answers).length ? { intake: { ...s.project.intake, ...intent.answers } } : {};
  s.set({ ...(unnamed ? { prompt: message } : {}), ...restyle(s.project, s.project.shell.styleId).patch, ...stated });
  await answerChat(designId, message, async () => ({ patch: { unsupported: readIntent(message, await mapped).unsupported }, always: true, offer: true }));
}

export type RequirementsResult = { status: "applied" | "asked" | "saved" | "unchanged" } | { status: "refused"; reasons: string[] };

/**
 * Saves a requirements card on the open design: only what was changed on it. "applied": the design changed. "asked":
 * it is built, so the chat asks first. "saved": only answers changed. "refused": nothing was saved.
 */
export function saveRequirements(draft: IntakeDraft): RequirementsResult {
  const s = project();
  const designId = s.openId;
  const plan = planSave(s.project, draft);
  if (plan.kind === "unchanged") return { status: "unchanged" };
  const { edits, answers, wants, choice, unsupported, prompt } = plan;
  const hadParts = s.project.parts.length > 0;
  const confirmedAt = new Date().toISOString();
  const intakeWith = (w: Wants) => ({ ...s.project.intake, ...answers, ...w, ...(choice ? { choice } : {}), confirmedAt });

  if (!edits.length) {
    s.set({ intake: intakeWith(wants), ...(unsupported ? { unsupported } : {}) });
    return { status: "saved" };
  }

  // A design that was never started takes its body's own sizes first, as a first message does.
  const start = !hadParts && sameJson(s.project.shell.params, DEFAULT_SHELL_PARAMS) ? restyle(s.project, s.project.shell.styleId).patch : {};
  const { refused } = applyEdits({ ...s.project, ...start }, edits);
  if (refused.length) return { status: "refused", reasons: refused };

  if (needsConfirm(s.project, edits)) {
    // The answers are the person's own and are kept either way; the behaviours wait for the yes.
    s.set({ intake: intakeWith(wantsOf(s.project, openDraft())) });
    useChat.getState().push(designId, { id: newId(), role: "assistant", text: BUILT_CONFIRM, pending: { edits, wants } });
    return { status: "asked" };
  }

  if (hadParts) checkpoint("before-regeneration", CHECKPOINT_LABEL);
  if (Object.keys(start).length) s.set(start);
  const text = hadParts ? DEFAULT_REPLY : `I picked the parts for: ${allWants(wants).map((f) => FEATURES[f].name.toLowerCase()).join(", ")}.`;
  applyAndReply(designId, text, edits, { patch: { intake: intakeWith(wants), ...(unsupported ? { unsupported } : {}), ...(prompt ? { prompt } : {}) } });
  return { status: "applied" };
}
