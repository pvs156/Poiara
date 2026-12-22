"use client";
/** What the purchase buttons do: each reads the open design at the press, changes `sourcing` only, and saves it. */
import { create } from "zustand";
import type { PartId } from "@/model/ids";
import { useProject } from "@/model/store";
import { acquiredQty, type Sourcing } from "@/model/v1/sourcing";
import { designSnapshot } from "@/model/v1/revision";
import { confirmSpec, dismissChange, orderMore, type PurchaseChange } from "@/sourcing/changes";
import { markOrdered, orderQty, orderReplacement, resetPart, saveChecks, setReceived, type Answers } from "@/sourcing/status";
import { useInventory } from "@/stores/inventory";
import { emit } from "../ext/events";

/** The part whose receiving checks are open, as "<design id>:<part id>", so the banner can open a row's checks. Not saved. */
export const useOpenChecks = create<{ key: string | null }>()(() => ({ key: null }));
const checksKey = (partId: PartId) => `${useProject.getState().openId}:${partId}`;
export function useChecksOpen(partId: PartId): boolean {
  const openId = useProject((s) => s.openId);
  return useOpenChecks((s) => s.key === `${openId}:${partId}`);
}
export const openChecks = (partId: PartId) => useOpenChecks.setState({ key: checksKey(partId) });
export const closeChecks = () => useOpenChecks.setState({ key: null });

const now = () => new Date().toISOString();
const current = (): Sourcing => useProject.getState().project.sourcing ?? { lines: {} };
/** A change to a part closes that part's open checks (they were for the status before it). Another part's stay open. */
const save = (partId: PartId, sourcing: Sourcing) => {
  useProject.getState().set({ sourcing });
  if (useOpenChecks.getState().key === checksKey(partId)) closeChecks();
};
/** What is already on the way or here; else what there is to buy. */
const qtyOf = (partId: PartId) => {
  const { project } = useProject.getState();
  return acquiredQty(project.sourcing, partId) || orderQty(project.parts, partId, useInventory.getState().data.items);
};

export function order(partId: PartId) {
  const { project, openId } = useProject.getState();
  const at = now();
  const { sourcing, newRevision } = markOrdered(project, partId, qtyOf(partId), at);
  save(partId, sourcing);
  // The design as it was at the press: `sourcing` is not part of a snapshot.
  if (newRevision) emit("parts:bought", { designId: openId, revision: newRevision, snapshot: designSnapshot(project), at });
}
export function receive(partId: PartId) {
  save(partId, setReceived(current(), partId, qtyOf(partId), now()));
  openChecks(partId);
}
export const reset = (partId: PartId) => save(partId, resetPart(current(), partId));
export const replacePart = (partId: PartId) => save(partId, orderReplacement(current(), partId));
export function recordChecks(partId: PartId, answers: Answers) {
  save(partId, saveChecks(current(), partId, answers, now()));
}
export const buyMore = (partId: PartId, n: number) => save(partId, orderMore(current(), partId, n, now()));
export const stillMatches = (partId: PartId) => save(partId, confirmSpec(current(), partId, now()));
export const dismiss = (c: PurchaseChange) => save(c.partId, dismissChange(current(), c));
