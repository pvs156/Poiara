/** The chat orchestrator (browser only): sends a message, applies the reply's edits to the open design, confirm and undo. */
import { useProject } from "@/model/store";
import { isBuilt } from "@/model/upgradeScreen";
import { fitIssuesFor } from "@/geometry/fit";
import type { ChatTurn } from "@/ai/chatPrompt";
import { mapPrompt, mapPromptRules } from "@/ai/mapPrompt";
import { restyle } from "@/derive/design";
import { cantBuild, clarify, explainUnsupported, TIMER, waysTo } from "@/intake/clarify";
import { gatedDraft, openDraft, type IntakeDraft } from "@/intake/draft";
import { readIntent, type Intent } from "@/intake/intent";
import { readTime } from "@/intake/when";
import { answerFor, readMessage, type Message } from "@/intake/message";
import { onlyTopics } from "@/intake/words";
import { allWants, conflictsFor, costsWith, planSave, wantsOf, type Wants } from "@/intake/summary";
import { FEATURES } from "@/catalog/features";
import { DEFAULT_SHELL_PARAMS, type ProjectDoc } from "@/model/project";
import { useInventory } from "@/stores/inventory";
import { checkpoint } from "@/stores/checkpoint";
import { briefEdits, readBrief } from "@/intake/brief";
import { resolveFeatures } from "@/derive/resolve";
import { exclusionsOf } from "@/model/v1/brief";
import { stillLacking } from "./aiRules";
import { applyEdits, EDITED_KEYS, needsConfirm, parseEdits, restore, snapshotOf, type Edit, type Snapshot } from "./edits";
import { actionsFor, changeReply, firstReply, honestWords, NOTHING_CHANGED, untimedText, type ChatAction, type FirstContext } from "./outcome";
import { keepsBody, planEdits } from "./plan";
import { chatRules } from "./rules";
import { designSummary } from "./summary";
import { useChat, type ChatMessage } from "./store";

export const OFFLINE_NOTE = "Working offline — I understand simple commands like *add a speaker* or *make it wider*.";
export const BUILT_CONFIRM = "This bot is already built. Changing this swaps parts you've already wired. Go ahead?";
export const LEFT_AS_IS = "OK, I left it as it is.";
/** For a planner's answer with neither words nor changes. */
export const DEFAULT_REPLY = "Done.";
/** What a bot that is already built needs after a change that touches none of its parts. */
export const SAME_HARDWARE = "Your parts, wiring and body stay the same. Install the bot's new code to put this on it.";
/** A first message whose design was closed before it could be read. */
export const SWITCHED = "You opened another bot before I could start this one. Send your message again.";
/** The same for a reply that would have changed a design with parts. */
export const SWITCHED_CHANGE = "You opened another bot before I could change this one. Send your message again.";
const MAX_TURNS = 12;
/** Longer than this and the rules answer here, so a server that hangs never locks the chat. */
const CHAT_TIMEOUT_MS = 30_000;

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
  /** Something to add under a change. */
  note?: string;
  patch?: Partial<ProjectDoc>;
  /** Write the patch even when the edits change nothing. */
  always?: boolean;
  /** Put "Check this build fits you" under the reply, once the design has parts, and say what won't work without Wi-Fi. */
  offer?: boolean;
  /** What the message said, for a reply to the first description. */
  first?: FirstContext;
  /** Claude's own words: on a design left without parts, the next message may be an answer to them. */
  talk?: boolean;
};

/** What this design can't do in a place the person said has no Wi-Fi. */
const noWifi = (doc: ProjectDoc): string | undefined => (doc.intake?.wifi === "no" ? conflictsFor(doc, openDraft()).find((c) => c.id === "wifi")?.text : undefined);

const partsOf = (d: ProjectDoc) => JSON.stringify([d.parts, d.pins, d.shell]);
const pick = (doc: ProjectDoc): Partial<ProjectDoc> => Object.fromEntries(EDITED_KEYS.map((k) => [k, doc[k]]));

/**
 * Snapshot, one `set` (so `rev` moves once), the undo entry, and the reply. The reply is written from the design
 * before and after the change, never from the planner's words: `text` is used only when there was nothing to change.
 */
function applyAndReply(designId: string, text: string, edits: Edit[], { patch = {}, always = false, offer = false, talk = false, first, note }: Extra = {}): void {
  const s = project();
  const before = s.project;
  const changed = Object.fromEntries(Object.entries(patch).filter(([k, v]) => !sameJson(v, before[k as keyof ProjectDoc])));
  const say = (m: Partial<ChatMessage>) => {
    const hasParts = project().project.parts.length > 0;
    const offline = offer && hasParts ? noWifi(project().project) : undefined;
    useChat.getState().push(designId, { id: newId(), role: "assistant", ...m, text: [m.text ?? text, offline].filter(Boolean).join("\n\n"), ...(offer && hasParts ? { intake: openDraft("offer") } : {}), ...(talk && !hasParts ? { talk } : {}) });
  };
  const nothing = (m: Partial<ChatMessage> = {}) => {
    if (always && Object.keys(changed).length) s.set(changed);
    say(m);
  };
  if (!edits.length) return nothing();
  const oldName = nameOf(designId);
  const { unsupported } = before;
  const { doc, notes, refused, because, grown, name } = applyEdits(before, edits);
  const snapshot = snapshotOf(before, oldName, doc);
  const renamed = name !== undefined && name !== oldName;
  const names = { before: oldName, after: renamed ? name : oldName };
  if (!renamed && sameJson(pick(doc), pick(before))) return nothing({ text: NOTHING_CHANGED, ...(refused.length ? { refused } : {}) });
  const edited = Object.fromEntries(EDITED_KEYS.filter((k) => !sameJson(doc[k], before[k])).map((k) => [k, doc[k]]));
  // Features go in even when they stay: a patch of the shell alone reads as a dragged slider, not as a step of its own.
  s.set({ features: doc.features, ...edited, ...changed });
  if (renamed) s.rename(designId, name);
  const undoId = newId();
  undos.set(undoId, { snapshot, rev: project().rev, designId, renamed, unsupported });
  const after = project().project;
  const same = isBuilt(before) && partsOf(before) === partsOf(after) && !sameJson(before.behavior, after.behavior) ? [SAME_HARDWARE] : [];
  const inventory = useInventory.getState().data.items;
  const told = first ? firstReply(after, { unsupported: after.unsupported, inventory, ...first }) : changeReply(before, after, { inventory, because: [...because, ...(note ? [note] : []), ...(grown ? [`${grown[0].toUpperCase()}${grown.slice(1).replace(/\.?$/, ".")}`] : []), ...same], names });
  // An open question already says what a first description ruled out.
  const not = first ? refused.filter((r) => !told.includes(r)) : refused;
  const actions = actionsFor(before, after, Boolean(first?.unknownPrinter) || (!!after.brief?.printerName && before.brief?.printerName !== after.brief.printerName));
  say({ text: told, ...(first && notes.length ? { notes } : {}), ...(not.length ? { refused: not } : {}), ...(actions.length ? { actions } : {}), undoId });
}

/** Applies the reply, or asks first when the design is built and the edits would change its parts, body or size. */
function handleReply(designId: string, reply: string, edits: Edit[], extra?: Extra): void {
  const text = reply.trim() || DEFAULT_REPLY;
  if (project().openId !== designId) {
    // the person switched designs while waiting: don't change the one now open, and don't say that this one was changed
    const hasParts = project().designs.find((d) => d.id === designId)?.doc.parts.length;
    useChat.getState().push(designId, { id: newId(), role: "assistant", text: !edits.length ? text : hasParts ? SWITCHED_CHANGE : SWITCHED });
    return;
  }
  if (edits.length && needsConfirm(project().project, edits)) {
    useChat.getState().push(designId, { id: newId(), role: "assistant", text: BUILT_CONFIRM, pending: { edits } });
    return;
  }
  applyAndReply(designId, text, edits, extra);
}

/** The reply to a message: the planner's proposal with what the words themselves say put back in (./plan). */
function respond(designId: string, message: string, reply: string, proposed: Edit[], source: "claude" | "rules", extra: Extra = {}): void {
  const s = project();
  if (s.openId !== designId) return handleReply(designId, reply, proposed, extra);
  const { project: doc } = s;
  const { edits, brief, which } = planEdits(message, doc, proposed, source);
  if (which) return handleReply(designId, which, []);
  if (!edits.length && source === "claude") {
    const request = readMessage(message).kind === "request";
    // A request the model made nothing of and asked nothing about is read by the rules.
    if (request && (!doc.parts.length || (!proposed.length && ADDS.test(message))) && !/\?\s*$/.test(reply)) {
      const local = chatRules(message, doc);
      if (local.edits.length) return respond(designId, message, local.reply, local.edits, "rules", extra);
    }
    const honest = honestWords(reply, request);
    return handleReply(designId, [honest, !honest || (request && doc.parts.length) || honest !== reply.trim() ? NOTHING_CHANGED : ""].filter(Boolean).join("\n\n"), [], extra);
  }
  const first: FirstContext | undefined =
    doc.parts.length || !edits.length
      ? undefined
      : { assumed: [...new Set(brief.schedules.flatMap((x) => (x.unclear ? [] : x.assumed)))], untimed: brief.untimed, unclear: brief.schedules.flatMap((x) => (x.unclear ? [x.unclear] : [])), ...(brief.printer && !brief.printer.presetId ? { unknownPrinter: brief.printer.name } : {}) };
  const { patch } = extra;
  const honest = patch?.unsupported ? { patch: { ...patch, unsupported: stillLacking(patch.unsupported, edits) } } : {};
  handleReply(designId, reply, edits, { ...extra, ...honest, ...(first ? { first } : { note: untimedText(brief.untimed) }) });
}

/** The edits a button under a reply makes, or none for one that only opens something. */
export function editsForAction(action: ChatAction, doc: ProjectDoc): Edit[] {
  if (action.kind === "keep-until-dismissed") return [{ kind: "set_features", add: ["dismiss-button"], remove: [] }];
  if (action.kind !== "allow") return [];
  const wanted = resolveFeatures(doc.brief?.blocked ?? [], exclusionsOf(doc)).dropped.filter((d) => d.by === action.what).map((d) => d.id);
  return [{ kind: "set_exclusions", add: [], remove: [action.what], origin: "chat" }, ...(wanted.length ? [{ kind: "set_features" as const, add: wanted, remove: [] }] : [])];
}

/** Carries out a button that changes the design. The ones that open something are the panel's. */
export function runAction(action: ChatAction): void {
  const { openId, project: doc } = project();
  const edits = editsForAction(action, doc);
  if (edits.length) handleReply(openId, "", edits);
}

/** The offline note, once per design per page load. */
function noteOffline(designId: string): void {
  if (offlineShown.has(designId)) return;
  offlineShown.add(designId);
  useChat.getState().push(designId, { id: newId(), role: "system", text: OFFLINE_NOTE });
}

/** `rules`: the server answered with its own rules (no Claude key, or past the daily limit). */
const ADDS = /^\W*(?:please\s+)?(?:add|include|put\s+in)\b/i;
type Answer = { reply: string; edits: Edit[]; rules: boolean } | null;
/** Did the model make something of it? */
const builds = (a: Answer): boolean => Boolean(a && !a.rules && a.edits.some((e) => e.kind === "set_rule" || (e.kind === "set_features" && e.add.length > 0)));

async function askServer(turns: ChatTurn[]): Promise<Answer> {
  const { project: doc } = project();
  const summary = designSummary(doc, fitIssuesFor(doc));
  try {
    const r = await fetch("/api/chat", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ turns, summary, built: isBuilt(doc), doc }), signal: AbortSignal.timeout(CHAT_TIMEOUT_MS) });
    if (r.status !== 200) return null;
    const body = (await r.json()) as { reply?: unknown; edits?: unknown; source?: unknown };
    return { reply: typeof body.reply === "string" ? body.reply : "", edits: Array.isArray(body.edits) ? parseEdits(body.edits).edits : [], rules: body.source === "rules" };
  } catch {
    return null;
  }
}

const turnsOf = (designId: string): ChatTurn[] =>
  (useChat.getState().byDesign[designId] ?? [])
    .filter((m): m is ChatMessage & { role: "user" | "assistant" } => m.role !== "system")
    .slice(-MAX_TURNS)
    .map((m) => ({ role: m.role, text: [m.text, ...(m.refused ?? [])].join(" ") }));

/** Asks for a reply to the design's last message and applies it. `instead`: says whether it has answered the message itself. */
async function answerChat(designId: string, message: string, extra?: () => Promise<Extra>, instead?: (answer: Answer) => Promise<boolean>, had?: Answer): Promise<void> {
  const answer = had ?? (await askServer(turnsOf(designId)));
  if (await instead?.(answer)) return;
  const more = await extra?.();
  if (answer) {
    if (answer.rules) noteOffline(designId);
    return respond(designId, message, answer.reply, answer.edits, answer.rules ? "rules" : "claude", { ...more, talk: !answer.rules });
  }

  noteOffline(designId);
  const local = chatRules(message, project().project);
  respond(designId, message, local.reply, local.edits, "rules", more);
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

/**
 * Does this message start the bot? Yes on a design with no parts, also after an Undo has emptied it. Not while a
 * question waits for a yes, and not when it may answer what Claude just said, unless it is the first description.
 */
export function isFirstMessage(message: string): boolean {
  const { project: doc, openId } = project();
  if (doc.parts.length) return false;
  const last = [...(useChat.getState().byDesign[openId] ?? [])].reverse().find((m) => m.role === "assistant");
  if (last?.pending) return false;
  if (!last?.talk) return true;
  const said = readMessage(message);
  return !doc.prompt.trim() && said.kind === "request" && (clarify(said.text) !== null || mapPromptRules(said.text).features.length > 0);
}

function cardText(intent: Intent): string {
  if (!intent.ambiguity) return `${explainUnsupported(intent.unsupported)} You could start from one of these:`;
  // the card itself says that there is no timer yet
  const cant = intent.unsupported.filter((u) => u !== TIMER);
  return `${cant.length ? `${cantBuild(cant)} ` : ""}${waysTo(intent.ambiguity.topic)}. Which is closest?`;
}

/** A question or a greeting before there is a bot: Claude answers a question. Otherwise, what Poiara can build and where to start. */
async function answerTalk(designId: string, message: string, said: Exclude<Message, { kind: "request" }>): Promise<void> {
  project().set({}); // saves a design that has never been changed, so a reload keeps the chat with it
  if (said.kind === "question") {
    const answer = await askServer(turnsOf(designId));
    if (answer && !answer.rules) return handleReply(designId, answer.reply, answer.edits, { offer: true, talk: true });
    noteOffline(designId);
  }
  const s = project();
  const cardOpen = (useChat.getState().byDesign[designId] ?? []).some((m) => m.intake && gated(m) && m.intake.stage === "open");
  if (s.openId !== designId || s.project.parts.length || cardOpen) return say(designId, "assistant", answerFor(said));
  const nothing: Intent = { features: [], blocked: [], unsupported: [], ambiguity: null, answers: {}, styleId: s.project.shell.styleId };
  say(designId, "assistant", `${answerFor(said)} You could start from one of these:`, gatedDraft(nothing, message));
}

/**
 * The first message on an empty design. When the sentence could mean several things, or nothing in it can be built, a
 * requirements card comes first: no parts, no body. Otherwise the design starts from its body's own sizes, takes the
 * sentence as its description (and so its name) unless it has one, and is built at once.
 */
export async function startChat(text: string): Promise<void> {
  const typed = text.trim();
  if (!typed) return;
  const designId = project().openId;
  const said = readMessage(typed);
  const before = useChat.getState().byDesign[designId] ?? [];
  say(designId, "user", typed);
  if (said.kind !== "request") return answerTalk(designId, typed, said);
  const message = said.text;

  // Describing the bot again answers every earlier card, and replaces a description that came from this chat.
  const earlier = new Set(before.flatMap((m) => (m.intake?.sentence ? [m.intake.sentence] : [])));
  for (const m of before) {
    if (m.role === "user") {
      const was = readMessage(m.text);
      if (was.kind === "request") earlier.add(was.text);
    }
    if (m.intake && m.intake.stage !== "replaced") useChat.getState().update(designId, m.id, { intake: { ...m.intake, stage: "replaced" } });
  }

  /** The card is about the body that was picked, unless the sentence names one. */
  const bodyKept = (i: Intent): Intent => (keepsBody(message, project().project, i.styleId) ? { ...i, styleId: project().project.shell.styleId } : i);
  const rules = mapPromptRules(message);
  let intent = readIntent(message, rules);
  // A sentence the rules understand whole isn't held up: Claude's reading of it (for what is left out) comes with the reply.
  const clear = intent.ambiguity ? onlyTopics(message) : intent.features.length > 0 && !intent.unsupported.length;
  const mapped = intent.ambiguity && clear ? Promise.resolve(rules) : mapPrompt(message);
  if (!clear) intent = readIntent(message, await mapped);

  // Before saying that nothing can be built, ask the model. A vague wish still gets its card, unless it names a time.
  let had: Answer = null;
  if (!intent.features.length && !intent.blocked.length && (readTime(message).moment || (!intent.ambiguity && (await mapped).source === "claude"))) {
    const answer = await askServer(turnsOf(designId));
    if (builds(answer)) had = answer;
  }

  const s = project();
  if (s.openId !== designId) return say(designId, "assistant", SWITCHED);
  // It got its parts some other way meanwhile: this is an ordinary message about that design.
  if (s.project.parts.length) return answerChat(designId, typed);
  const prompt = s.project.prompt.trim();
  const unnamed = !prompt || earlier.has(prompt);

  if (!had && !intent.features.length && !intent.blocked.length) {
    // Something Poiara can't build is kept as the description, so the bot can be found again in Projects; an ambiguous
    // one is named once it is chosen, and words that ask for nothing name nothing.
    // The set also saves a design that has never been changed: without it a reload would lose the card with its design.
    // What it rules out and the printer it names are kept too: whatever is chosen on the card has to respect them.
    const kept = briefEdits({ ...readBrief(message), schedules: [] }, [], "described");
    const { brief, printer, intake, costs } = applyEdits({ ...s.project, brief: undefined }, kept).doc;
    s.set({ brief, printer, intake, costs, ...(!intent.ambiguity && intent.unsupported.length && unnamed ? { prompt: message } : {}) });
    return say(designId, "assistant", cardText(intent), gatedDraft(bodyKept(intent), message));
  }

  const stated = Object.keys(intent.answers).length ? { intake: { ...s.project.intake, ...intent.answers } } : {};
  const { shell, intake } = s.project;
  s.set({ ...(unnamed ? { prompt: message } : {}), brief: undefined, ...restyle(s.project, s.project.shell.styleId).patch, ...stated });
  const begun = project().project;
  // Claude's reading arrives only now. When it finds nothing Poiara can build, the card comes after all, and the
  // body and the answers go back to what they were, unless the person changed them meanwhile.
  const gate = async (answer: Answer): Promise<boolean> => {
    if (builds(answer)) return false;
    const map = await mapped;
    const now = project();
    if (map.source !== "claude" || map.features.length || !map.unsupported.length || now.openId !== designId || now.project.parts.length) return false;
    const read = readIntent(message, map);
    if (read.ambiguity || !read.unsupported.length) return false;
    now.set({ ...(now.project.shell === begun.shell ? { shell } : {}), ...(now.project.intake === begun.intake ? { intake } : {}) });
    say(designId, "assistant", cardText(read), gatedDraft(bodyKept(read), message));
    return true;
  };
  await answerChat(designId, message, async () => ({ patch: { unsupported: readIntent(message, await mapped).unsupported }, always: true, offer: true }), gate, had ?? undefined);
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
  // The cost panel asks about the printer and the tools too: it starts from what was answered here.
  const costs = costsWith(s.project, answers);
  const answered = (w: Wants): Partial<ProjectDoc> => ({
    intake: { ...s.project.intake, ...answers, ...w, ...(choice ? { choice } : {}), confirmedAt },
    ...(sameJson(costs, s.project.costs) ? {} : { costs }),
  });

  if (!edits.length) {
    s.set({ ...answered(wants), ...(unsupported ? { unsupported } : {}) });
    return { status: "saved" };
  }

  // A design that was never started takes its body's own sizes first, as a first message does.
  const start = !hadParts && sameJson(s.project.shell.params, DEFAULT_SHELL_PARAMS) ? restyle(s.project, s.project.shell.styleId).patch : {};
  const { refused } = applyEdits({ ...s.project, ...start }, edits);
  if (refused.length) return { status: "refused", reasons: refused };

  if (needsConfirm(s.project, edits)) {
    // The answers are the person's own and are kept either way; the behaviours wait for the yes.
    s.set(answered(wantsOf(s.project, openDraft())));
    useChat.getState().push(designId, { id: newId(), role: "assistant", text: BUILT_CONFIRM, pending: { edits, wants } });
    return { status: "asked" };
  }

  if (hadParts) checkpoint("before-regeneration", CHECKPOINT_LABEL);
  if (Object.keys(start).length) s.set(start);
  const text = hadParts ? DEFAULT_REPLY : `I picked the parts for: ${allWants(wants).map((f) => FEATURES[f].name.toLowerCase()).join(", ")}.`;
  applyAndReply(designId, text, edits, { ...(hadParts ? {} : { first: {} }), patch: { ...answered(wants), ...(unsupported ? { unsupported } : {}), ...(prompt ? { prompt } : {}) } });
  return { status: "applied" };
}
