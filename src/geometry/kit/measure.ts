/**
 * Measure before printing: the sizes no maker's drawing we could open gives, or that differ between sellers, and what the
 * printed body takes. The one list: the guide's kit step, the Check tab and the build pack all read it. Pure.
 */
import type { PartId } from "@/model/ids";
import type { ProjectDoc } from "@/model/project";
import { AMP, BUZZER, isKit, KIT_BUZZER, KIT_SCREEN, MIC, SCREEN, SPEAKER } from "./layout";

export const MEASURE: Partial<Record<PartId, { /** What is measured, and how. */ what: string; /** What fits. */ ok: string }>> = {
  [KIT_SCREEN]: { what: "the screen's thickness, from its glass to the back of its blue board", ok: `${SCREEN.thickMin} to ${SCREEN.thickMax} mm` },
  [KIT_BUZZER]: { what: "the buzzer across, and its height without the legs", ok: `up to ${(2 * BUZZER.r + 0.3).toFixed(1)} mm across and ${BUZZER.h} mm high` },
  "mic-inmp441": { what: "the microphone board across", ok: `${2 * MIC.r - 0.6} to ${2 * MIC.r + 0.4} mm` },
  "amp-max98357a": { what: "the amplifier board's width and length", ok: `up to ${AMP.w} × ${AMP.h} mm` },
  "speaker-28mm": { what: "the speaker across, and its wires", ok: `up to ${2 * SPEAKER.r} mm across, with wires of ${Math.ceil(SPEAKER.wires / 10)} cm or more,` },
};

/** What to measure for this design, in parts order. Empty for a design with the older parts: its guide has none of this. */
export const measureFirst = (parts: ProjectDoc["parts"]): { partId: PartId; what: string; ok: string }[] =>
  isKit(parts) ? parts.flatMap(({ partId }) => (MEASURE[partId] ? [{ partId, ...MEASURE[partId] }] : [])) : [];
/** "Measure the screen's thickness, …. 3.5 to 5 mm fits." */
export const measureLine = (m: { what: string; ok: string }): string => `Measure ${m.what}. ${m.ok[0].toUpperCase()}${m.ok.slice(1)} fits.`;
