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
  it("new parts carry store search words and no fixed links", () => {
    for (const id of ["ips-1.69-st7789", "amp-max98357a", "speaker-28mm", "mic-inmp441"] as const) {
      const p = getPart(id);
      expect(p.search.length).toBeGreaterThan(0);
      expect(p.aliSearch.length).toBeGreaterThan(0);
      expect("buyLinks" in p).toBe(false);
    }
    expect(getPart("ips-1.69-st7789").extra).toMatchObject({ viewW: 27.97, viewH: 32.63 });
    expect(getPart("mic-inmp441").pins.map((p) => p.name)).toEqual(["VDD", "GND", "L/R", "SCK", "WS", "SD"]);
  });
  it("has the 2.4-inch screen with SPI pins and a landscape visible area", () => {
    const p = getPart("ips-2.4-st7789");
    expect(p.category).toBe("display");
    expect(p.voltage).toBe(3.3);
    expect(p.pins.map((x) => x.name)).toEqual(["VCC", "GND", "SCL", "SDA", "RES", "DC", "CS", "BLK"]);
    expect(p.extra!.visW).toBeGreaterThanOrEqual(48);
    expect(p.extra!.visH).toBeGreaterThanOrEqual(36);
    expect(p.size[0]).toBeGreaterThan(p.size[1]); // landscape
  });
});
