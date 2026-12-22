import { TEMPLATES } from "@/catalog/templates";
import { STYLES } from "@/geometry/styles";
import { STYLE_IDS } from "@/model/ids";
import { listOf } from "@/print/prep";
import { BODY_FIGURES, bedText, printText } from "./figures";

/**
 * Claims the landing page may only make once they are proven.
 * Flip a flag to true after real builds back it up; the copy follows.
 */
export const PRICE_VERIFIED = false;
export const NO_SOLDER_VERIFIED = false;

export function costLine(priceVerified: boolean = PRICE_VERIFIED, total?: number): string {
  if (priceVerified && total !== undefined) return `About $${Math.round(total)} in parts`;
  return "Parts cost depends on where you buy them. We list each one with a link.";
}

export function solderLine(verified: boolean = NO_SOLDER_VERIFIED): string {
  return verified ? "No soldering." : "Some displays ship with loose pins. We'll flag it on your parts list if yours needs soldering.";
}

export function solderFaq(verified: boolean = NO_SOLDER_VERIFIED): string {
  return verified
    ? "No. Every part plugs in with jumper wires."
    : "Usually not. Some displays ship with loose pins, and we'll tell you on your parts list if yours does.";
}

/** The bed each body on this page needs, from its own pieces. */
export function needBed(): string {
  return `The bed depends on the body. The ones on this page need ${listOf(STYLE_IDS.map((id) => `${bedText(BODY_FIGURES[id])} for the ${STYLES[id].name}`))}.`;
}
export const BED_CHECK = "Once you've described yours, Poiara measures its pieces against your printer.";

/** Printing and hands-on time, never added up into one number: one is the machine's, the other is yours. */
export function needTime(): { print: string; handsOn: string } {
  const all = STYLE_IDS.map((id) => BODY_FIGURES[id].minutes);
  const guesses = TEMPLATES.map((t) => t.assemblyMinutes);
  return {
    print: `Printer time: ${printText({ minutes: [Math.min(...all.map((m) => m[0])), Math.max(...all.map((m) => m[1]))] })}, depending on the body and the printer. That's an estimate, not sliced.`,
    handsOn: `Your own time: we guess ${Math.min(...guesses.map((g) => g.min))}–${Math.max(...guesses.map((g) => g.max))} minutes to put together one of our ready designs. Nobody has timed a build yet.`,
  };
}
/** For the facts beside the bot, until a build has been timed. */
export const HANDS_ON = "Not timed yet";
