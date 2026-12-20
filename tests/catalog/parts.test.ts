import { describe, it, expect } from "vitest";
import { getPart, PARTS, validateParts } from "@/catalog/parts";
import { PART_IDS } from "@/model/ids";

describe("parts library", () => {
  it("has every PartId", () => {
    for (const id of PART_IDS) expect(getPart(id).id).toBe(id);
  });
  it("non-consumables have positive size", () => {
    for (const p of PARTS.filter((p) => p.category !== "consumable"))
      for (const d of p.size) expect(d).toBeGreaterThan(0);
  });
  it("pwm and i2c parts list their signal pins", () => {
    expect(getPart("oled-1.3-sh1106").pins.map((p) => p.kind)).toEqual(
      expect.arrayContaining(["i2c-sda", "i2c-scl", "power", "gnd"]),
    );
    expect(getPart("servo-sg90").pins.map((p) => p.kind)).toContain("pwm");
    expect(getPart("buzzer-passive-12mm").pins.map((p) => p.kind)).toContain("pwm");
  });
  it("uses datasheet sizes from the plan", () => {
    expect(getPart("esp32s3-devkitc1").size).toEqual([69, 26, 13]);
    expect(getPart("oled-1.3-sh1106").size).toEqual([35.4, 33.5, 4]);
    expect(getPart("servo-sg90").size).toEqual([22.8, 12.2, 22.7]);
  });
  it("every part has store search words and no fixed links", () => {
    for (const p of PARTS) {
      expect(p.search.trim()).not.toBe("");
      expect(p.aliSearch.trim()).not.toBe("");
      expect(p).not.toHaveProperty("buyLinks");
    }
  });
  it("rejects duplicate ids", () => {
    const dup = [PARTS[0], PARTS[0]];
    expect(() => validateParts(dup)).toThrow(/duplicate/i);
  });
});
