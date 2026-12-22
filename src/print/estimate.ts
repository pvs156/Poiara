/** Filament and time from a piece's solid volume. Pure. Never a slicer's answer: always shown with ESTIMATE_LABEL. */
import type { PrinterProfile } from "@/model/v1/printer";
import { MATERIAL_DENSITY_G_CM3 } from "./profile";

export const ESTIMATE_LABEL = "estimate, not sliced; your slicer's numbers are the real ones";

/** Average print speeds assumed for the slow and the fast end of the range (mm/s), stops and corners included. */
export const SPEED_MM_S = { slow: 40, fast: 110 };
/** The shell walls are this thick or more, so the outlines asked for add up to about 1.2 mm. */
const OUTLINE_MM = 1.2;
export const INFILL_PERCENT = 15;
/** Slicers slow a small layer down so the one under it can set. Counted at the slow end only (seconds a layer). */
export const MIN_LAYER_S = 10;

/** What to set in the slicer for this nozzle. */
export function sliceSettings(p: Pick<PrinterProfile, "nozzleMm">): { layerMm: number; walls: number; infillPercent: number } {
  const layerMm = p.nozzleMm >= 0.4 ? 0.2 : Math.max(0.05, Math.round(p.nozzleMm * 50) / 100);
  return { layerMm, walls: Math.max(2, Math.ceil(OUTLINE_MM / p.nozzleMm - 1e-9)), infillPercent: INFILL_PERCENT };
}

/** Plastic laid down a second (mm³/s), at a line a little wider than the nozzle. */
export function flowMm3s(p: Pick<PrinterProfile, "nozzleMm">, speed: number): number {
  return p.nozzleMm * 1.125 * sliceSettings(p).layerMm * speed;
}

export type Estimate = { grams: number; /** [fast, slow] */ minutes: [number, number] };

/** `heightMm`: how tall it stands on the bed, which sets its number of layers. */
export function estimate(volumeMm3: number, heightMm: number, p: Pick<PrinterProfile, "nozzleMm" | "material">): Estimate {
  const minutes = (speed: number) => volumeMm3 / flowMm3s(p, speed) / 60;
  const layers = Math.ceil(heightMm / sliceSettings(p).layerMm - 1e-6);
  return { grams: (volumeMm3 / 1000) * MATERIAL_DENSITY_G_CM3[p.material], minutes: [minutes(SPEED_MM_S.fast), Math.max(minutes(SPEED_MM_S.slow), (layers * MIN_LAYER_S) / 60)] };
}

export const addEstimates = (all: Estimate[]): Estimate =>
  all.reduce<Estimate>((a, b) => ({ grams: a.grams + b.grams, minutes: [a.minutes[0] + b.minutes[0], a.minutes[1] + b.minutes[1]] }), { grams: 0, minutes: [0, 0] });

export const formatGrams = (g: number): string => (g < 1 ? "under 1 g" : `about ${Math.round(g)} g`);

/** The range, rounded outward: minutes for short prints, half hours for long ones. */
export function formatTime([fast, slow]: [number, number]): string {
  const min = (v: number) => Math.max(1, v);
  if (slow <= 1) return "1 min or less";
  if (slow < 120) return `${min(Math.floor(fast))}–${Math.ceil(slow)} min`;
  const hours = Math.ceil(slow / 30) / 2;
  return fast < 60 ? `${min(Math.floor(fast))} min–${hours} h` : `${Math.floor(fast / 30) / 2}–${hours} h`;
}
