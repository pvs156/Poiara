/** The builder's budget against what the design still costs. Pure. The estimate is stream D1's. */
import { estimateCost } from "@/cost/estimate";
import type { CostEstimate, CostInput } from "@/cost/types";

export type PriceFn = (input: CostInput) => CostEstimate;
export type BudgetState = { kind: "none" } | { kind: "within" | "over"; budgetCents: number; estimate: CostEstimate };

/** "none" until an amount is given: "not sure" is not a budget. */
export function budgetState(input: CostInput, price: PriceFn = estimateCost): BudgetState {
  const usd = input.doc.intake?.budgetUsd;
  if (typeof usd !== "number") return { kind: "none" };
  const budgetCents = Math.round(usd * 100);
  const estimate = price(input);
  return { kind: estimate.remainingCents > budgetCents ? "over" : "within", budgetCents, estimate };
}
