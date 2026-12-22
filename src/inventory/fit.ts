/** Whether one owned part fits, and what to call a matched line. Pure. Owner: stream D1. (match.ts exports only its contract.) */
import { NOT_SURE, variantQuestions } from "@/catalog/variants";
import type { InventoryMatch, OwnedItem } from "./types";

export type ItemFit = { kind: "fits" | "uncertain" | "rejected"; reason?: string };

const NOT_CHECKED = "You have not checked it against the part in your hand yet.";

/**
 * An owned part counts only when the builder ticked "I checked this" and every answer fits. An answer that does not
 * fit rejects a checked part, whatever the other answers are. Anything else is uncertain. An answer that is missing,
 * or that this version does not know, reads as "Not sure".
 */
export function classifyItem(item: OwnedItem): ItemFit {
  const answers = variantQuestions(item.partId).map((q) => ({ q, choice: q.choices.find((c) => c.id === item.variant[q.id]) ?? q.choices.find((c) => c.id === NOT_SURE)! }));
  const bad = answers.find((a) => a.choice.fit === "does-not-fit");
  if (!item.checked) return { kind: "uncertain", reason: bad?.choice.why ? `${NOT_CHECKED} ${bad.choice.why}` : NOT_CHECKED };
  if (bad) return { kind: "rejected", reason: bad.choice.why };
  const open = answers.filter((a) => a.choice.fit === "unknown");
  if (!open.length) return { kind: "fits" };
  const explained = open.find((a) => a.choice.why);
  if (explained) return { kind: "uncertain", reason: explained.choice.why };
  return { kind: "uncertain", reason: `You are not sure about: ${open.map((a) => a.q.label.charAt(0).toLowerCase() + a.q.label.slice(1)).join(", ")}.` };
}

/** The first owned part of this kind that is uncertain or rejected: the one a match's reason is about. */
export function firstOf(items: OwnedItem[], partId: OwnedItem["partId"], kind: ItemFit["kind"]): OwnedItem | undefined {
  return items.find((i) => i.partId === partId && classifyItem(i).kind === kind);
}

/** What is still to buy once the parts ordered, received or checked for this design are taken off too. The cost estimate counts the same way. */
export const leftToBuy = (m: Pick<InventoryMatch, "toBuy">, acquired: number): number => Math.max(0, m.toBuy - acquired);

/** What to call a line: covered, worth checking, known not to fit, partly covered, or nothing owned. */
export type MatchKind = "have" | "maybe" | "no-fit" | "some" | "none";
export function matchKind(m: InventoryMatch): MatchKind {
  if (m.toBuy === 0) return "have";
  if (m.uncertain > 0) return "maybe";
  if (m.rejected > 0) return "no-fit";
  return m.reuse > 0 ? "some" : "none";
}
