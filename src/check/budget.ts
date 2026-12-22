/** The builder's budget against what the design still costs. Pure. The estimate is stream D1's. */
import { estimateCost } from "@/cost/estimate";
import { allowanceOf, type Allowance } from "@/cost/allowance";
import type { CostEstimate, CostInput } from "@/cost/types";

export type PriceFn = (input: CostInput) => CostEstimate;
export type BudgetState = { kind: "none" } | { /** "unknown": nothing is over yet, but something still has no price. */ kind: Allowance["kind"]; budgetCents: number; estimate: CostEstimate; allowance: Allowance };

/** What the budget is compared with. The estimate counts shipping and tax once the builder has typed them. */
export function budgetNote(unknown: string[]): string {
  const shipping = !unknown.includes("shipping");
  const tax = !unknown.includes("tax");
  const what = shipping && tax ? "with your tax and shipping" : shipping ? "with your shipping, before tax" : tax ? "with your tax, before shipping" : "before tax and shipping";
  return `Compared with the US catalogue estimate, ${what}`;
}

/** "none" until an amount is given: "not sure" is not a budget. */
export function budgetState(input: CostInput, price: PriceFn = estimateCost): BudgetState {
  const usd = input.doc.intake?.budgetUsd;
  if (typeof usd !== "number") return { kind: "none" };
  const estimate = price(input);
  const allowance = allowanceOf(estimate, usd);
  return { kind: allowance.kind, budgetCents: allowance.budgetCents, estimate, allowance };
}
