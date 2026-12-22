/** What a design change does to parts that were already bought. Pure. Owner: stream D2. */
import { getPart } from "@/catalog/parts";
import { matchInventory } from "@/inventory/match";
import type { OwnedItem } from "@/inventory/types";
import { PART_IDS, type PartId } from "@/model/ids";
import type { PartLine, ProjectDoc } from "@/model/project";
import { acquiredQty, type Sourcing, type SourcingLine } from "@/model/v1/sourcing";
import { STATUS_LABEL, currentSpecRev } from "./status";

export type PurchaseChange =
  /** Bought, and not in the parts list any more. `swappedFor` is the approved alternative that took its place. */
  | { kind: "gone"; partId: PartId; qty: number; status: SourcingLine["status"]; swappedFor?: PartId }
  | { kind: "more"; partId: PartId; n: number; have: number; need: number }
  | { kind: "spare"; partId: PartId; n: number; have: number; need: number }
  /** The part's buying spec changed after it was bought. */
  | { kind: "recheck"; partId: PartId; status: SourcingLine["status"] };

const needOf = (parts: PartLine[], partId: PartId) => parts.filter((l) => l.partId === partId).reduce((a, l) => a + l.qty, 0);

/**
 * Compares what was ordered, received or checked with the parts the design needs now. What the builder already owns
 * counts towards the need, but never makes a bought part "spare": the owned one may be the one that was bought.
 * A part that did not match is not a purchase, so it gives no finding here.
 */
export function purchaseChanges(doc: ProjectDoc, inventory: OwnedItem[] = [], match: typeof matchInventory = matchInventory): PurchaseChange[] {
  const s = doc.sourcing;
  if (!s) return [];
  const reuse = new Map(match(doc.parts, inventory).map((m) => [m.partId, m.reuse]));
  const out: PurchaseChange[] = [];
  for (const partId of PART_IDS) {
    const line = s.lines[partId];
    const have = acquiredQty(s, partId);
    if (!line || !have) continue;
    const need = needOf(doc.parts, partId);
    if (!need) {
      const swappedFor = doc.substitutes?.find((x) => x.from === partId && doc.parts.some((l) => l.partId === x.to))?.to;
      if (!s.dismissed?.includes(partId)) out.push({ kind: "gone", partId, qty: line.qty, status: line.status, ...(swappedFor ? { swappedFor } : {}) });
      continue;
    }
    const missing = need - (reuse.get(partId) ?? 0) - have;
    if (missing > 0) out.push({ kind: "more", partId, n: missing, have, need });
    else if (have > need && have - need > (s.spareOk?.[partId] ?? 0)) out.push({ kind: "spare", partId, n: have - need, have, need });
    if (line.specRev !== currentSpecRev(partId)) out.push({ kind: "recheck", partId, status: line.status });
  }
  return out;
}

/** A finding in words: a short title and one plain sentence. */
export function changeText(c: PurchaseChange): { title: string; detail: string } {
  switch (c.kind) {
    case "gone": {
      const why = c.swappedFor ? `The design now uses the ${getPart(c.swappedFor).name} in its place. ` : "";
      return { title: "No longer in this design", detail: `${why}You marked ${c.qty} as "${STATUS_LABEL[c.status]}". Cancel or return it, or keep it for another bot.` };
    }
    case "more":
      return { title: `Buy ${c.n} more`, detail: `The design now needs ${c.need}. You marked ${c.have} as bought.` };
    case "spare":
      return { title: `${c.n} spare`, detail: `The design now needs only ${c.need}. You marked ${c.have} as bought.` };
    case "recheck":
      return { title: "Re-check", detail: "What this part must match has changed since you bought it. Compare it with the list in its Details." };
  }
}

/** Hides one finding. The purchase itself is kept. "Buy more" and "Re-check" are settled by doing them, not by hiding them. */
export function dismissChange(s: Sourcing, c: PurchaseChange): Sourcing {
  if (c.kind === "gone") return s.dismissed?.includes(c.partId) ? s : { ...s, dismissed: [...(s.dismissed ?? []), c.partId] };
  if (c.kind === "spare") return { ...s, spareOk: { ...s.spareOk, [c.partId]: c.n } };
  return s;
}

/** "I ordered N more": the whole line waits for its delivery again, because the new ones have not been looked at. */
export function orderMore(s: Sourcing, partId: PartId, n: number, now: string): Sourcing {
  const line = s.lines[partId];
  if (!line) return s;
  return { ...s, lines: { ...s.lines, [partId]: { ...line, status: "ordered", qty: line.qty + n, updatedAt: now } } };
}

/** "Still right": the order was compared with the new spec. */
export function confirmSpec(s: Sourcing, partId: PartId, now: string): Sourcing {
  const line = s.lines[partId];
  if (!line) return s;
  return { ...s, lines: { ...s.lines, [partId]: { ...line, specRev: currentSpecRev(partId), updatedAt: now } } };
}

/** A dismissed part that is back in the design loses its dismissal, so dropping it again is reported again. Null when there is none. */
export function returnedParts(s: Sourcing, parts: PartLine[]): Sourcing | null {
  if (!s.dismissed?.some((id) => parts.some((l) => l.partId === id))) return null;
  return { ...s, dismissed: s.dismissed.filter((id) => !parts.some((l) => l.partId === id)) };
}
