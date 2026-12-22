"use client";
/** What the purchase buttons do: each reads the open design at the press, changes `sourcing` only, and saves it. */
import { create } from "zustand";
import type { PartId } from "@/model/ids";
import type { ProjectDoc } from "@/model/project";
import { useProject } from "@/model/store";
import { acquiredQty, type Sourcing } from "@/model/v1/sourcing";
import { designSnapshot } from "@/model/v1/revision";
import { confirmSpec, dismissChange, orderMore, type PurchaseChange } from "@/sourcing/changes";
import { markOrdered, orderQty, orderReplacement, orderedAt, resetPart, saveChecks, setAnswer, setReceived, type Answers, type Ordered } from "@/sourcing/status";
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

/** Saves an order, and announces the first one at a new revision of the design. */
function saveOrder(partId: PartId, make: (project: ProjectDoc, at: string) => Ordered) {
  const { project, openId } = useProject.getState();
  const at = now();
  const { sourcing, newRevision } = make(project, at);
  save(partId, sourcing);
  // The design as it was at the press: `sourcing` is not part of a snapshot.
  if (newRevision) emit("parts:bought", { designId: openId, revision: newRevision, snapshot: designSnapshot(project), at });
}
export const order = (partId: PartId) => saveOrder(partId, (project, at) => markOrdered(project, partId, qtyOf(partId), at));
export const buyMore = (partId: PartId, n: number) => saveOrder(partId, (project, at) => orderedAt(project, orderMore(project.sourcing ?? { lines: {} }, partId, n, at)));
export function receive(partId: PartId) {
  save(partId, setReceived(current(), partId, qtyOf(partId), now()));
  openChecks(partId);
}
export const reset = (partId: PartId) => save(partId, resetPart(current(), partId));
export const replacePart = (partId: PartId) => save(partId, orderReplacement(current(), partId));
/** One Yes or No. The checks stay open. */
export const answerCheck = (partId: PartId, checkId: string, yes: boolean) => useProject.getState().set({ sourcing: setAnswer(current(), partId, checkId, yes) });
export function recordChecks(partId: PartId, answers: Answers) {
  save(partId, saveChecks(current(), partId, answers, now()));
}
export const stillMatches = (partId: PartId) => save(partId, confirmSpec(current(), partId, now()));
export const dismiss = (c: PurchaseChange) => save(c.partId, dismissChange(current(), c));
