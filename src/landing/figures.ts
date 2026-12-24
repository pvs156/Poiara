/**
 * What printing the bots on the landing page takes. Building them needs the CAD kernel, so the numbers are written
 * down here; tests/promise/front/figures.test.ts builds every piece and works them out again. Pure.
 */
import type { StyleId } from "@/model/ids";
import { formatTime } from "@/print/estimate";
import { EDGE_MARGIN } from "@/print/plates";
import type { Prep } from "@/print/prep";

export type Figures = {
  /** The smallest square bed that takes every piece, with the edges kept clear (mm). */
  side: number;
  /** The tallest piece as it lies on the bed (mm). */
  height: number;
  /** Printing everything, [fast, slow]: an estimate, not sliced. */
  minutes: [number, number];
};

export function figuresOf({ pieces, total }: Pick<Prep, "pieces" | "total">): Figures {
  return {
    side: Math.ceil(Math.max(...pieces.flatMap((p) => [p.size[0], p.size[1]])) + 2 * EDGE_MARGIN - 1e-3),
    height: Math.ceil(Math.max(...pieces.map((p) => p.size[2])) - 1e-3),
    minutes: [Math.round(total.minutes[0]), Math.round(total.minutes[1])],
  };
}

/** The landing page's own bots (heroProject). */
export const BODY_FIGURES: Record<StyleId, Figures> = {
  "rounded-cube": { side: 130, height: 84, minutes: [414, 1138] },
  "retro-tv": { side: 132, height: 107, minutes: [429, 1180] },
  pod: { side: 149, height: 109, minutes: [333, 916] },
};
/** The silent stretch TV (src/templates/example.ts). */
export const EXAMPLE_FIGURES: Figures = { side: 132, height: 107, minutes: [414, 1140] };

export const bedText = ({ side, height }: Figures): string => `${side} × ${side} mm and ${height} mm of height`;
export const printText = ({ minutes }: Pick<Figures, "minutes">): string => formatTime(minutes);
