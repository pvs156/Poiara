/** Stream E's feasibility checks. Every id starts with "e.". Owner: stream E. */
import { ASSUMED_BED, formatBed, namedBed, printPrep, tooBigText } from "@/print/prep";
import { EDGE_MARGIN } from "@/print/plates";
import { unknownPrinter } from "@/print/profile";
import type { Check, CheckContext, CheckProvider } from "../types";

/** Every piece, lying the way it prints, against the design's printer. Nothing here changes the shape's own checks (checkFit). */
function bed({ doc, pieces }: CheckContext): Check[] {
  const base = { id: "e.bed", group: "printer", label: "Print bed", blocks: true } as const;
  const name = unknownPrinter(doc);
  const unknown = name ? `The ${name}'s ${ASSUMED_BED}. ` : "";
  if (!pieces?.length) return [{ ...base, status: "unknown", detail: `${unknown}The printable model isn't built yet, so its pieces can't be measured against your print bed.` }];
  const prep = printPrep(doc, pieces);
  const big = tooBigText(prep);
  if (big)
    return [
      {
        ...base,
        status: "fail",
        detail: `${unknown}${big}: ${unknown ? "type in your printer's size" : "pick a bigger printer"} on the Export tab, or make the body smaller.`,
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
        detail: unknown
          ? `${unknown}Every piece fits that. Type in your printer's size on the Export tab to check yours.`
          : `Every piece fits a generic ${formatBed(prep.printer.bed)} printer. Pick your printer on the Export tab to check yours.`,
        fix: { label: "Pick your printer", tab: "export" },
      },
    ];
  return [{ ...base, status: "pass", detail: `Every piece fits ${namedBed(prep.printer)}, with ${EDGE_MARGIN} mm clear at each edge.` }];
}

export const checks: CheckProvider[] = [bed];
