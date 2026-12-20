import { describe, it, expect } from "vitest";
import { assignPins, wiringSvg, pinTable, PinError, FORBIDDEN_GPIO, SIGNAL_POOL } from "@/derive/assignPins";
import { selectParts } from "@/derive/selectParts";
import { withDependencies } from "@/ai/mapPrompt";

const desk = selectParts(["clock", "reminders", "face", "alarm-sound", "dismiss-button", "nod"]);

describe("assignPins", () => {
  it("matches the fixed desk-bot map", () => {
    const a = assignPins(desk);
    const find = (part: string, pin: string) => a.find((x) => x.partId === part && x.partPin === pin)?.boardPin;
    expect(find("ips-2.4-st7789", "SCL")).toBe("GPIO12");
    expect(find("ips-2.4-st7789", "SDA")).toBe("GPIO11");
    expect(find("ips-2.4-st7789", "VCC")).toBe("3V3");
    expect(find("buzzer-passive-12mm", "+")).toBe("GPIO4");
    expect(find("button-tact-12mm", "A")).toBe("GPIO5");
    expect(find("servo-sg90", "Signal")).toBe("GPIO6");
    expect(find("servo-sg90", "V+")).toBe("5V");
    expect(find("servo-sg90", "GND")).toBe("GND");
  });
  it("uses colors by role", () => {
    const a = assignPins(desk);
    expect(a.find((x) => x.partPin === "SDA")!.color).toBe("blue");
    expect(a.find((x) => x.partPin === "SCL")!.color).toBe("yellow");
    expect(a.find((x) => x.partPin === "VCC")!.color).toBe("red");
    expect(a.find((x) => x.partPin === "GND")!.color).toBe("black");
  });
  it("never puts two parts on one GPIO except the I2C bus", () => {
    const gpios = assignPins(desk).filter((x) => x.boardPin.startsWith("GPIO") && !["GPIO8", "GPIO9"].includes(x.boardPin));
    expect(new Set(gpios.map((g) => g.boardPin)).size).toBe(gpios.length);
  });
  it("never uses strapping, USB or flash pins", () => {
    for (const x of assignPins(desk)) {
      const n = Number(x.boardPin.replace("GPIO", ""));
      if (x.boardPin.startsWith("GPIO")) expect(FORBIDDEN_GPIO).not.toContain(n);
    }
    expect(FORBIDDEN_GPIO).toEqual(expect.arrayContaining([0, 3, 45, 46, 19, 20, 26, 37]));
  });
  it("throws a readable PinError when signal pins run out", () => {
    expect(() => assignPins(desk, { availableSignalPins: ["GPIO4", "GPIO5"] })).toThrow(PinError);
    expect(() => assignPins(desk, { availableSignalPins: ["GPIO4", "GPIO5"] })).toThrow(/2\.4"|SG90|servo/i);
  });
});

describe("SPI and I²S pins", () => {
  const POD_ALL = selectParts(withDependencies(["clock", "face", "reminders", "speech", "voice"]), "pod");
  it("a fully loaded pod gets fixed SPI and I²S pins", () => {
    const a = assignPins(POD_ALL);
    const at = (part: string, pin: string) => a.find((x) => x.partId === part && x.partPin === pin)?.boardPin;
    expect([at("ips-2.4-st7789", "SCL"), at("ips-2.4-st7789", "SDA"), at("ips-2.4-st7789", "CS")]).toEqual(["GPIO12", "GPIO11", "GPIO10"]);
    expect([at("ips-2.4-st7789", "DC"), at("ips-2.4-st7789", "RES"), at("ips-2.4-st7789", "BLK")]).toEqual(["GPIO13", "GPIO14", "GPIO21"]);
    expect([at("amp-max98357a", "BCLK"), at("amp-max98357a", "LRC"), at("amp-max98357a", "DIN")]).toEqual(["GPIO15", "GPIO16", "GPIO17"]);
    expect([at("mic-inmp441", "SCK"), at("mic-inmp441", "WS"), at("mic-inmp441", "SD")]).toEqual(["GPIO39", "GPIO40", "GPIO41"]);
    expect(at("mic-inmp441", "L/R")).toBe("GND");
    expect(at("amp-max98357a", "VIN")).toBe("5V");
  });
  it("never doubles a GPIO and never uses forbidden pins, fully loaded cube with servo and voice", () => {
    const a = assignPins(selectParts(withDependencies(["clock", "face", "nod", "voice"])));
    const g = a.filter((x) => x.boardPin.startsWith("GPIO") && !["GPIO8", "GPIO9"].includes(x.boardPin));
    expect(new Set(g.map((x) => x.boardPin)).size).toBe(g.length);
    for (const x of g) expect(FORBIDDEN_GPIO).not.toContain(Number(x.boardPin.slice(4)));
    expect(FORBIDDEN_GPIO).toEqual(expect.arrayContaining([43, 44]));
  });
  it("SIGNAL_POOL has no forbidden pin and no RGB LED pin", () => {
    for (const p of SIGNAL_POOL) expect([...FORBIDDEN_GPIO, 38, 48]).not.toContain(Number(p.slice(4)));
    expect(SIGNAL_POOL.length).toBeGreaterThanOrEqual(15);
  });
  it("a preferred pin is never handed to an earlier part as a free pin", () => {
    // The servo has no preferred pin left when GPIO6 is taken away, so it must not grab GPIO12 (the screen's SCL).
    const a = assignPins(POD_ALL.concat([{ partId: "servo-sg90", qty: 1, role: "x" }]), {
      availableSignalPins: SIGNAL_POOL.filter((p) => p !== "GPIO6"),
    });
    const at = (part: string, pin: string) => a.find((x) => x.partId === part && x.partPin === pin)?.boardPin;
    expect(at("ips-2.4-st7789", "SCL")).toBe("GPIO12");
    expect(at("servo-sg90", "Signal")).not.toBe("GPIO12");
  });
});

describe("wiring diagram", () => {
  it("draws one wire per assignment in its color", () => {
    const a = assignPins(desk);
    const svg = wiringSvg(desk, a);
    expect((svg.match(/class="wire"/g) ?? []).length).toBe(a.length);
    expect(svg).toContain('stroke="blue"');
    expect(pinTable(a)[0]).toEqual(["Part", "Part pin", "Board pin", "Wire color"]);
  });
  it("wires the 2.4-inch screen to the fixed SPI pins", () => {
    const pins = assignPins(selectParts(["face"], "rounded-cube"));
    const at = (pin: string) => pins.find((p) => p.partId === "ips-2.4-st7789" && p.partPin === pin)?.boardPin;
    expect([at("SCL"), at("SDA"), at("CS"), at("DC"), at("RES"), at("BLK")]).toEqual(["GPIO12", "GPIO11", "GPIO10", "GPIO13", "GPIO14", "GPIO21"]);
    expect(at("VCC")).toBe("3V3");
  });
});
