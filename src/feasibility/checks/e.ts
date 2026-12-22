/** Stream E's feasibility checks. Every id starts with "e.". Owner: stream E. */
import { formatBed, namedBed, printPrep, tooBigText } from "@/print/prep";
import { EDGE_MARGIN } from "@/print/plates";
import type { Check, CheckContext, CheckProvider } from "../types";

/** Every piece, lying the way it prints, against the design's printer. Nothing here changes the shape's own checks (checkFit). */
function bed({ doc, pieces }: CheckContext): Check[] {
  const base = { id: "e.bed", group: "printer", label: "Print bed", blocks: true } as const;
  if (!pieces?.length) return [{ ...base, status: "unknown", detail: "The printable model isn't built yet, so its pieces can't be measured against your print bed." }];
  const prep = printPrep(doc, pieces);
  const big = tooBigText(prep);
  if (big)
    return [
      {
        ...base,
        status: "fail",
        detail: `${big}: pick a bigger printer on the Export tab, or make the body smaller.`,
        // Not the Export tab: this check blocks the export, and its button is shown there.
        fix: { label: "Make the body smaller", tab: "bot" },
      },
    ];
  // Fitting a printer nobody said they have is not a pass.
  if (!doc.printer)
    return [
      {
        ...base,
        status: "unknown",
        detail: `Every piece fits a generic ${formatBed(prep.printer.bed)} printer. Pick your printer on the Export tab to check yours.`,
        fix: { label: "Pick your printer", tab: "export" },
      },
    ];
  return [{ ...base, status: "pass", detail: `Every piece fits ${namedBed(prep.printer)}, with ${EDGE_MARGIN} mm clear at each edge.` }];
}

export const checks: CheckProvider[] = [bed];
