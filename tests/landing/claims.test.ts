import { describe, it, expect } from "vitest";
import { PRICE_VERIFIED, NO_SOLDER_VERIFIED, costLine, solderLine, solderFaq } from "@/landing/claims";

describe("landing claims", () => {
  it("ships with both claims unverified", () => {
    expect(PRICE_VERIFIED).toBe(false);
    expect(NO_SOLDER_VERIFIED).toBe(false);
  });
  it("cost line follows the flag", () => {
    expect(costLine(false)).toBe("Parts cost depends on where you buy them. We list each one with a link.");
    expect(costLine(true, 26.1)).toBe("About $26 in parts");
  });
  it("solder line follows the flag", () => {
    expect(solderLine(false)).toBe("Some displays ship with loose pins. We'll flag it on your parts list if yours needs soldering.");
    expect(solderLine(true)).toBe("No soldering.");
  });
  it("solder FAQ never claims no soldering while unverified", () => {
    expect(solderFaq(false)).not.toMatch(/^No soldering/);
    expect(solderFaq(true)).toMatch(/^No/);
  });
});
