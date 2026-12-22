/** print/PRINT-SETTINGS.txt, written from the design's printer. Pure. */
import type { CouponId } from "@/geometry/coupons";
import { STYLES } from "@/geometry/styles";
import { PRESET_NOTE, isCustom } from "@/catalog/printers";
import type { ProjectDoc } from "@/model/project";
import { couponLines } from "./coupons";
import { ESTIMATE_LABEL, SPEED_MM_S, formatGrams, formatTime, sliceSettings } from "./estimate";
import { EDGE_MARGIN } from "./plates";
import { formatBed, formatSize, tooBigText, type Prep } from "./prep";
import { GENERIC_FDM, MATERIAL_DENSITY_G_CM3 } from "./profile";

/** What this body needs from supports, in terms of its own pieces only. */
export function supportText(doc: Pick<ProjectDoc, "shell">): string {
  if (!STYLES[doc.shell.styleId].nods)
    return `off to start with. The body prints on its face, so its walls need none. The two round feet and the
button's ring stick out of the walls and start in the air: if their undersides sag, turn on supports that touch the bed only.`;
  return `off to start with. The body and head roofs are bridges of about ${(doc.shell.params.width - 4).toFixed(0)} mm; most printers bridge
that with part cooling on. If yours sags, turn on supports for the roof only.`;
}

/**
 * `coupons`: the fit-test pieces in this pack; "failed" when they couldn't be cut; null when none were asked for.
 * The words name only pieces this bot has: a Pod's text says nothing about parts it doesn't have.
 */
export function settingsText(doc: Pick<ProjectDoc, "shell" | "printer">, prep: Prep, coupons: CouponId[] | "failed" | null): string {
  const { printer, pieces, plates, total } = prep;
  const s = sliceSettings(printer);
  const source = !doc.printer
    ? "You haven't picked a printer in Poiara, so this assumes a generic one."
    : isCustom(printer)
      ? "Its sizes are the ones you typed in."
      : printer.presetId === GENERIC_FDM.presetId
        ? "A generic printer: check that yours is at least this big."
        : `Its sizes are ${PRESET_NOTE}.`;
  const many = plates.length > 1;
  const plateLines = plates.map((p, i) => `- plate ${i + 1}${many ? ` (plate-${i + 1}.3mf)` : ""}: ${p.items.map((x) => x.name).join(", ")}`).join("\n");
  const big = tooBigText(prep);
  const fitTest =
    coupons === "failed"
      ? "The fit-test pieces couldn't be made for this pack. In Poiara, use \"Download fit-test pieces\" on the Export tab.\n"
      : coupons?.length
        ? `Print these small slices of your bot before the full shell, and try your parts in them:\n${couponLines(coupons, "coupons/")}\n`
        : "Before the full shell, print the small fit-test pieces: \"Download fit-test pieces\" on Poiara's Export tab.\n";
  return `Poiara print settings
=====================

Printer: ${printer.name}, ${formatBed(printer.bed)}
${source}
Slicer: ${printer.slicer === "other" ? "any (none picked)" : printer.slicer}
Material: ${printer.material}, one colour per piece (${doc.shell.params.color})
Nozzle: ${printer.nozzleMm} mm
Layer height: ${s.layerMm} mm
Walls: ${s.walls} perimeters
Infill: ${s.infillPercent} %
Supports: ${supportText(doc)}

Start from your slicer's own ${printer.material} profile for your printer, then set the values above.${
    printer.nozzleMm > 0.4 ? `\nThe small screw holes are drawn for a 0.4 mm nozzle: a ${printer.nozzleMm} mm one may close them up, so clear them with a 2 mm drill.` : ""
  }

Fit test first
${fitTest}
Orientation
The files are already turned the way they print. Don't turn them again.
${pieces.map((p) => `- ${p.name}: ${p.lay}.`).join("\n")}

Plates
${plates.length} ${many ? "plates" : "plate"}, with ${EDGE_MARGIN} mm clear at each edge of the bed.
${plateLines}
${many ? "poiara.3mf holds every piece, with the plates side by side. Open one plate file at a time to print." : "poiara.3mf holds every piece, laid out on the plate."}
${big ? `\nWarning: ${big}.\n` : ""}
Filament and time (${ESTIMATE_LABEL})
${pieces.map((p) => `- ${p.name}: ${formatSize(p.size)}, about ${formatGrams(p.estimate.grams)}, ${formatTime(p.estimate.minutes)}`).join("\n")}
- total: about ${formatGrams(total.grams)}, ${formatTime(total.minutes)}

What these numbers assume
- Weight is each piece's volume as solid plastic at ${MATERIAL_DENSITY_G_CM3[printer.material]} g/cm³ (from datasheet figures). With ${s.infillPercent} % infill the thick parts use less.
- Time is that plastic laid down at ${SPEED_MM_S.slow} to ${SPEED_MM_S.fast} mm/s on average, in ${s.layerMm} mm layers. Heating up and changing plates come on top.
- Supports, brims and waste are not counted.
- The sizes of the parts inside come from datasheets. Measure yours with calipers and adjust the shape in Poiara if anything is off.
- Nobody at Poiara has printed this design. Watch the first layers.
`;
}
