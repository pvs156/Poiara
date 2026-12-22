/** Buying and receiving one part: every change to `doc.sourcing`, as pure functions. Owner: stream D2. */
import { partSpec, type PartSpec } from "@/catalog/partSpecs";
import { matchInventory } from "@/inventory/match";
import type { OwnedItem } from "@/inventory/types";
import type { PartId } from "@/model/ids";
import type { PartLine, ProjectDoc } from "@/model/project";
import { MAX_BOUGHT, type Sourcing, type SourcingLine } from "@/model/v1/sourcing";
import { revisionOf } from "@/model/v1/revision";

/** "needed" is not stored: it is a part with no line. */
export type PurchaseStatus = "needed" | SourcingLine["status"];

export const STATUS_LABEL: Record<PurchaseStatus, string> = {
  needed: "Not ordered",
  ordered: "Ordered",
  received: "Received",
  // The builder looked at it. Nothing here says the part was tried in a bot.
  verified: "Checked by you",
  mismatch: "Does not match",
};

const EMPTY: Sourcing = { lines: {} };

export function statusOf(sourcing: Sourcing | undefined, partId: PartId): PurchaseStatus {
  return sourcing?.lines[partId]?.status ?? "needed";
}

/** The spec revision a line is recorded against. A part without a spec has none to outgrow. */
export const currentSpecRev = (partId: PartId): number => partSpec(partId)?.specRev ?? 0;

const without = <V>(record: Partial<Record<PartId, V>> | undefined, partId: PartId): Partial<Record<PartId, V>> => {
  const rest = { ...record };
  delete rest[partId];
  return rest;
};

/** Answers belong to the delivery being checked: they go when the part's status changes. */
const withoutAnswers = (s: Sourcing, partId: PartId): Sourcing => (s.answers ? { ...s, answers: without(s.answers, partId) } : s);

function withLine(s: Sourcing, partId: PartId, line: Omit<SourcingLine, "specRev">): Sourcing {
  return { ...withoutAnswers(s, partId), lines: { ...s.lines, [partId]: { ...line, specRev: currentSpecRev(partId) } } };
}

/** What a replacement for this part has to get right: carried over from a line that did not match. */
function rememberFailure(s: Sourcing, partId: PartId): Sourcing {
  const line = s.lines[partId];
  if (line?.status !== "mismatch") return s;
  return { ...s, replacing: { ...s.replacing, [partId]: line.failedChecks ?? [] } };
}

export type Ordered = { sourcing: Sourcing; newRevision: string | null };

/**
 * For every way of ordering something: `next` is the purchases after it. `newRevision` is the design's revision when
 * this is the first order at it (the caller then announces "parts:bought"), else null.
 */
export function orderedAt(doc: ProjectDoc, next: Sourcing): Ordered {
  const revision = revisionOf(doc);
  const known = next.bought ?? [];
  if (known.includes(revision)) return { sourcing: next, newRevision: null };
  return { sourcing: { ...next, bought: [...known, revision].slice(-MAX_BOUGHT) }, newRevision: revision };
}

/** Marks a part Ordered. */
export function markOrdered(doc: ProjectDoc, partId: PartId, qty: number, now: string): Ordered {
  return orderedAt(doc, withLine(rememberFailure(doc.sourcing ?? EMPTY, partId), partId, { status: "ordered", qty, updatedAt: now }));
}

/** Marks a part Received: the quantity stays what was ordered; `qty` is used when nothing was. */
export function setReceived(sourcing: Sourcing | undefined, partId: PartId, qty: number, now: string): Sourcing {
  const s = sourcing ?? EMPTY;
  return withLine(rememberFailure(s, partId), partId, { status: "received", qty: s.lines[partId]?.qty ?? qty, updatedAt: now });
}

/** Back to Not ordered, with nothing remembered. */
export function resetPart(sourcing: Sourcing | undefined, partId: PartId): Sourcing {
  const s = withoutAnswers(sourcing ?? EMPTY, partId);
  return { ...s, lines: without(s.lines, partId), ...(s.replacing ? { replacing: without(s.replacing, partId) } : {}) };
}

/** A delivery that did not match: back to Not ordered, remembering what the next one has to get right. */
export function orderReplacement(sourcing: Sourcing, partId: PartId): Sourcing {
  const s = withoutAnswers(rememberFailure(sourcing, partId), partId);
  return { ...s, lines: without(s.lines, partId) };
}

/** Answers to a part's receiving checks, by check id. A missing answer is "not answered yet". */
export type Answers = Record<string, boolean>;

/** Keeps one answer until the checks are saved, so closing them or reloading the page loses nothing. */
export function setAnswer(sourcing: Sourcing | undefined, partId: PartId, checkId: string, yes: boolean): Sourcing {
  const s = sourcing ?? EMPTY;
  return { ...s, answers: { ...s.answers, [partId]: { ...s.answers?.[partId], [checkId]: yes } } };
}

/** What saving these answers would record, or null while there is nothing to record: no failure, and something unanswered. */
export function outcomeOf(partId: PartId, answers: Answers): "verified" | "mismatch" | null {
  const checks = partSpec(partId)?.checks ?? [];
  if (checks.some((c) => answers[c.id] === false)) return "mismatch";
  return checks.length > 0 && checks.every((c) => answers[c.id] === true) ? "verified" : null;
}

/** Records the receiving checks. Returns `sourcing` itself while there is nothing to record. */
export function saveChecks(sourcing: Sourcing, partId: PartId, answers: Answers, now: string): Sourcing {
  const outcome = outcomeOf(partId, answers);
  if (!outcome) return sourcing;
  const failedChecks = (partSpec(partId)?.checks ?? []).filter((c) => answers[c.id] === false).map((c) => c.id);
  const line = { status: outcome, qty: sourcing.lines[partId]?.qty ?? 1, updatedAt: now, ...(outcome === "mismatch" ? { failedChecks } : {}) };
  const next = withLine(sourcing, partId, line);
  return next.replacing ? { ...next, replacing: without(next.replacing, partId) } : next;
}

/** The failed requirements in words. An id this version of the spec does not have is left out. */
export function failedTexts(partId: PartId, failed: string[] | undefined, spec: PartSpec | null = partSpec(partId)): string[] {
  return (spec?.checks ?? []).filter((c) => failed?.includes(c.id)).map((c) => c.text);
}

/** How many to order: what the inventory match says to buy, or the whole line when it says none is missing. */
export function orderQty(parts: PartLine[], partId: PartId, inventory: OwnedItem[], match: typeof matchInventory = matchInventory): number {
  const m = match(parts, inventory).find((x) => x.partId === partId);
  return m && m.toBuy > 0 ? m.toBuy : (parts.find((l) => l.partId === partId)?.qty ?? 1);
}

export type PurchaseSummary = { total: number; checked: number; text: string };

/** "3 of 9 checked · 2 ordered · 1 you already have": the design's own parts only. */
export function summaryOf(parts: PartLine[], sourcing: Sourcing | undefined, inventory: OwnedItem[], match: typeof matchInventory = matchInventory): PurchaseSummary {
  const count = (status: PurchaseStatus) => parts.filter((l) => statusOf(sourcing, l.partId) === status).length;
  const owned = match(parts, inventory).filter((m) => m.toBuy === 0 && statusOf(sourcing, m.partId) === "needed").length;
  const checked = count("verified");
  const mismatched = count("mismatch");
  const bits = [
    `${checked} of ${parts.length} checked`,
    count("ordered") && `${count("ordered")} ordered`,
    count("received") && `${count("received")} received`,
    owned && `${owned} you already have`,
    mismatched && `${mismatched} ${mismatched === 1 ? "does" : "do"} not match`,
  ];
  return { total: parts.length, checked, text: bits.filter(Boolean).join(" · ") };
}
