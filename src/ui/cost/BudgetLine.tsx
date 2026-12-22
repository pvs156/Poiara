import { allowanceOf, allowanceText } from "@/cost/allowance";
import type { CostEstimate } from "@/cost/types";
import type { ProjectDoc } from "@/model/project";
import "../check/promise-check.css";

/** The budget against this estimate: what is priced, what is left, and every name that has no price yet. Nothing without a budget. */
export function BudgetLine({ doc, estimate }: { doc: ProjectDoc; estimate: CostEstimate }) {
  const usd = doc.intake?.budgetUsd;
  if (typeof usd !== "number" || !doc.parts.length) return null;
  const a = allowanceOf(estimate, usd);
  return (
    <p className="budget-line" data-testid="budget-line" data-kind={a.kind}>
      {allowanceText(a)}
      {/* The sentence names a few; the whole list is here. */}
      {a.unpriced.length > 4 && <small>No price yet: {a.unpriced.join(", ")}.</small>}
    </p>
  );
}
