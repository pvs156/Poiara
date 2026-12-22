"use client";
import { bothTotals } from "@/cost/text";
import { BudgetLine } from "./BudgetLine";
import { useEstimate } from "./useEstimate";

/** On the Export tab, after "Parts list with buy links": the same two totals as the Parts tab, to the cent. */
export function ExportCostLine() {
  const { doc, estimate } = useEstimate();
  return (
    <>
      <span className="cost-export">{bothTotals(estimate)}</span>
      <BudgetLine doc={doc} estimate={estimate} />
    </>
  );
}
