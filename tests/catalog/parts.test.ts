import { describe, it, expect } from "vitest";
import { getPart, PARTS, validateParts } from "@/catalog/parts";
import { PART_IDS, FEATURE_IDS, STYLE_IDS } from "@/model/ids";
import { selectParts } from "@/derive/selectParts";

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

  describe("approved parts: placement and power", () => {
    const selectable = new Set<string>();
    for (const style of STYLE_IDS) {
      for (const f of FEATURE_IDS) for (const l of selectParts([f], style)) selectable.add(l.partId);
      for (const l of selectParts([...FEATURE_IDS], style)) selectable.add(l.partId);
    }
    const physical = [...selectable].map((id) => getPart(id as never)).filter((p) => p.category !== "consumable");
    it("every selectable part is approved with placement and power", () => {
      expect(physical.length).toBeGreaterThan(5);
      for (const p of physical) {
        expect(p.approved, p.id).toBe(true);
        expect(p.placement?.zones.length, p.id).toBeGreaterThan(0);
        // Passive power parts (the USB-C input and the hub) carry current but draw none themselves.
        if (p.category === "power") expect(p.power?.typicalMa, p.id).toBe(0);
        else expect(p.power?.typicalMa, p.id).toBeGreaterThan(0);
        expect(p.power!.peakMa, p.id).toBeGreaterThanOrEqual(p.power!.typicalMa);
      }
    });
    it("the legacy screens are not approved", () => {
      expect(getPart("oled-1.3-sh1106").approved).toBe(false);
      expect(getPart("ips-1.69-st7789").approved).toBe(false);
    });
    it("the board sits on the floor, placed first", () => {
      const b = getPart("esp32s3-devkitc1").placement!;
      expect(b.zones).toEqual(["floor"]);
      expect(b.priority).toBe(0);
    });
    it("the 2.4 inch screen fits the head front or the front window", () => {
      expect(getPart("ips-2.4-st7789").placement!.zones).toEqual(["head-front", "front-window"]);
    });
    it("the speaker's draw is counted on its amp", () => {
      expect(getPart("speaker-28mm").power!.typicalMa).toBeLessThanOrEqual(0.1);
      expect(getPart("amp-max98357a").power!.peakMa).toBeGreaterThanOrEqual(250);
    });
    it("the power parts: a USB-C input out the back and a hub the kit's jumpers push onto", () => {
      const usb = getPart("usbc-power-in");
      expect(usb.category).toBe("power");
      expect(usb.approved).toBe(false); // only older bots have it
      expect(usb.placement).toMatchObject({ zones: ["back-wall"], opening: true, priority: 25 });
      expect(usb.power).toMatchObject({ typicalMa: 0, peakMa: 0 });
      expect(usb.pins.map((x) => x.name)).toEqual(["VBUS_OUT", "GND_OUT"]);
      const hub = getPart("power-hub");
      expect(hub.category).toBe("power");
      expect(hub.placement).toMatchObject({ zones: ["floor"], priority: 30 });
      expect(hub.placement!.headroom).toBeGreaterThanOrEqual(15);
      expect(hub.ports).toBeDefined();
      for (const rail of ["5V", "3V3", "GND"] as const) expect(hub.ports![rail], rail).toBeGreaterThan(0);
    });
    it("priorities follow the placement order", () => {
      const pr = (id: string) => getPart(id as never).placement!.priority;
      expect([pr("esp32s3-devkitc1"), pr("ips-2.4-st7789"), pr("servo-sg90"), pr("amp-max98357a"), pr("speaker-28mm"), pr("mic-inmp441"), pr("button-tact-12mm"), pr("buzzer-passive-12mm")]).toEqual([0, 10, 20, 40, 40, 50, 60, 70]);
    });
  });
});
