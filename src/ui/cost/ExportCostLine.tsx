"use client";
import { bothTotals } from "@/cost/text";
import { useEstimate } from "./useEstimate";

/** On the Export tab, after "Parts list with buy links": the same two totals as the Parts tab, to the cent. */
export function ExportCostLine() {
  return <span className="cost-export">{bothTotals(useEstimate().estimate)}</span>;
}
