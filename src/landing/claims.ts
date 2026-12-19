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
