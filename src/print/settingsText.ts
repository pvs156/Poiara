/** print/PRINT-SETTINGS.txt, written from the design's printer. Pure. */
import { colourName } from "@/model/plastics";
import type { CouponId } from "@/geometry/coupons";
import { measureFirst, measureLine } from "@/geometry/kit/measure";
import { isKit, KIT_BUTTON } from "@/geometry/kit/layout";
import { BOARD_LIFT, PIN_DEPTH, STYLES, edgeOf } from "@/geometry/styles";
import { PRESET_NOTE, isCustom } from "@/catalog/printers";
import type { ProjectDoc } from "@/model/project";
import { couponLines } from "./coupons";
import { ESTIMATE_LABEL, MIN_LAYER_S, SPEED_MM_S, formatGrams, formatTime, sliceSettings } from "./estimate";
import { EDGE_MARGIN } from "./plates";
import { ASSUMED_BED, formatSize, namedBed, tooBigText, type Prep } from "./prep";
import { GENERIC_FDM, MATERIAL_DENSITY_G_CM3, unknownPrinter } from "./profile";

/** The current bodies: every holder inside is drawn to print by itself; what is left is on the outside, or a wide flat roof. */
function kitSupports({ shell, parts }: Pick<ProjectDoc, "shell" | "parts">): string {
  if (!STYLES[shell.styleId].nods)
    return `on for the body, from the bed only. It prints on its face. The supports go under the shallow recess round the
screen, 2 mm above the bed, and under the button's ring on the outside. Nothing inside needs any.
The fit-test piece screen-mount has the same recess: supports on for it too.${parts.some((p) => p.partId === KIT_BUTTON) ? "\nOn for button-holder as well, under the wide dish 2 mm above the bed: the button has to lie flat on it." : ""}
The other pieces: off.`;
  const e = edgeOf(shell.params);
  return `on for the head and the body, under their flat roofs only: each is about ${(shell.params.width - Math.max(4, 2 * e)).toFixed(0)} mm across, more
than most printers can bridge cleanly. Tree supports are the easiest to take out: through the open bottom of the head and the
open back of the body. If your slicer lets you paint supports, paint just the inside of the two roofs. The other pieces: off.`;
}

/** What this body needs from supports, in terms of its own pieces only. */
export function supportText(doc: Pick<ProjectDoc, "shell" | "parts">): string {
  if (isKit(doc.parts)) return kitSupports(doc);
  if (!STYLES[doc.shell.styleId].nods)
    return `on, and allowed everywhere, not only from the bed. The body prints on its face. Inside it, the two board posts
(blocks of about 22 × ${BOARD_LIFT + PIN_DEPTH} mm that carry the ends of the board) stick out of the floor wall and start in the air, with the
front wall below them, so supports that only stand on the bed can't reach them. If your slicer lets you paint supports, paint
the undersides of these two posts first. The two round feet and the button's ring start in the air too. The supports
inside come out through the open back. The back plate needs none.${edgeOf(doc.shell.params) ? " The wide recess round the screen starts just above the\nbed: it may come out rough, and the screen frame covers it." : ""}`;
  const e = edgeOf(doc.shell.params);
  return `off to start with. The body and head roofs are bridges of about ${(doc.shell.params.width - Math.max(4, 2 * e)).toFixed(0)} mm; most printers bridge
that with part cooling on.${e ? " They start from the rounded edge, so expect a rough surface inside, where nobody sees it." : ""} If yours sags, turn on supports for the roof only.`;
}

/**
 * `coupons`: the fit-test pieces in this pack; "failed" when they couldn't be cut; null when none were asked for.
 * The words name only pieces this bot has: a Pod's text says nothing about parts it doesn't have.
 */
export function settingsText(doc: Pick<ProjectDoc, "shell" | "parts" | "printer" | "brief">, prep: Prep, coupons: CouponId[] | "failed" | null): string {
  const { printer, pieces, plates, total } = prep;
  const s = sliceSettings(printer);
  const name = unknownPrinter(doc);
  const source = name
    ? `You said you print on a ${name}. Its ${ASSUMED_BED}: check that yours is at least this big.`
    : !doc.printer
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
        ? `Print these small slices of your bot before the full shell, and try your parts in them:\n${isKit(doc.parts) && !STYLES[doc.shell.styleId].nods && coupons.includes("screen-mount") ? `First take the supports out of ${coupons.filter((c) => c === "screen-mount" || c === "button-holder").join(" and ")}.\n` : ""}${couponLines(doc.shell.styleId, coupons, "coupons/", isKit(doc.parts))}\n`
        : "Before the full shell, print the small fit-test pieces: \"Download fit-test pieces\" on Poiara's Export tab.\n";
  return `Poiara print settings
=====================

A print shop does the printing? Give them PRINT-SHOP.html: it is the whole order on one page.

Printer: ${namedBed(printer)}
${source}
Slicer: ${printer.slicer === "other" ? "any (none picked)" : printer.slicer}
Material: ${printer.material}. Colour: ${colourName(doc.shell.params.color)} (${doc.shell.params.color})${pieces.some((p) => p.name === "frame") ? ", but the frame in black, on a plate of its own" : ""}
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
${isKit(doc.parts) && Array.isArray(coupons) && coupons.length ? "They hold every piece. In your slicer, leave out what you already have from the fit test.\n" : ""}${many ? "poiara.3mf holds every piece, with the plates side by side. Open one plate file at a time to print." : "poiara.3mf holds every piece, laid out on the plate."}
${big ? `\nWarning: ${big}.\n` : ""}
Filament and time (${ESTIMATE_LABEL})
${pieces.map((p) => `- ${p.name}: ${formatSize(p.size)}, ${formatGrams(p.estimate.grams)}, ${formatTime(p.estimate.minutes)}`).join("\n")}
- total: ${formatGrams(total.grams)}, ${formatTime(total.minutes)}

What these numbers assume
- Weight is each piece's volume as solid plastic at ${MATERIAL_DENSITY_G_CM3[printer.material]} g/cm³ (from datasheet figures). With ${s.infillPercent} % infill the thick parts use less.
- Time is that plastic laid down at ${SPEED_MM_S.slow} to ${SPEED_MM_S.fast} mm/s on average, in ${s.layerMm} mm layers. Heating up and changing plates come on top.
- Slicers slow down for small layers so they can cool: the slow end counts at least ${MIN_LAYER_S} seconds a layer.
- Supports, brims and waste are not counted.
${isKit(doc.parts) ? `- Sizes that differ between sellers, or that no drawing gives: measure these before you print.\n${measureFirst(doc.parts).map((m) => `  - ${measureLine(m)}`).join("\n") || "  - (none for this design)"}` : "- The sizes of the parts inside are from Poiara's catalogue, not a datasheet. Measure yours with calipers and adjust the shape in Poiara if anything is off."}
- Nobody at Poiara has printed this design. Watch the first layers.
`;
}
