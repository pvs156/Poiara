import { describe, it, expect } from "vitest";
import { getPart } from "@/catalog/parts";
import { assignPins, wiringSvg, pinTable, PinError, FORBIDDEN_GPIO, SIGNAL_POOL } from "@/derive/assignPins";
import { selectParts as todaysParts } from "@/derive/selectParts";
import { olderParts as selectParts } from "../v1/_kit/docs";
import { withDependencies } from "@/ai/mapPrompt";
import { readSentence } from "@/landing/reader";
import { FEATURE_IDS } from "@/model/ids";
import type { PartId } from "@/model/ids";

const desk = selectParts(["clock", "reminders", "face", "alarm-sound", "dismiss-button", "nod"]);

describe("assignPins", () => {
  it("matches the fixed desk-bot map", () => {
    const a = assignPins(desk);
    const find = (part: string, pin: string) => a.find((x) => x.partId === part && x.partPin === pin)?.boardPin;
    expect(find("ips-2.4-st7789", "SCL")).toBe("GPIO12");
    expect(find("ips-2.4-st7789", "SDA")).toBe("GPIO11");
    expect(find("ips-2.4-st7789", "VCC")).toBe("HUB-3V3");
    expect(find("buzzer-passive-12mm", "+")).toBe("GPIO4");
    expect(find("button-tact-12mm", "A")).toBe("GPIO5");
    expect(find("servo-sg90", "Signal")).toBe("GPIO6");
    expect(find("servo-sg90", "V+")).toBe("HUB-5V");
    expect(find("servo-sg90", "GND")).toBe("HUB-GND");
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
    expect(at("mic-inmp441", "L/R")).toBe("HUB-GND");
    expect(at("amp-max98357a", "VIN")).toBe("HUB-5V");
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
    expect(at("VCC")).toBe("HUB-3V3");
  });
});

describe("power through the hub", () => {
  const CLASSIC_ALL = selectParts(withDependencies([...FEATURE_IDS]), "rounded-cube");
  const a = assignPins(CLASSIC_ALL);
  const at = (part: string, pin: string) => a.find((x) => x.partId === part && x.partPin === pin)?.boardPin;
  it("uses each of the board's 5V, 3V3 and GND pins exactly once, all to the hub", () => {
    for (const bp of ["5V", "3V3", "GND"]) {
      const on = a.filter((x) => x.boardPin === bp);
      expect(on, bp).toHaveLength(1);
      expect(on[0].partId).toBe("power-hub");
    }
    // The board is powered from the hub; the hub's 3V3 rail comes from the board.
    expect([at("power-hub", "5V_OUT"), at("power-hub", "3V3_IN"), at("power-hub", "GND_OUT")]).toEqual(["5V", "3V3", "GND"]);
  });
  it("feeds the hub's screw-terminal inputs from the USB-C power input", () => {
    expect(at("usbc-power-in", "VBUS_OUT")).toBe("HUB-5V_IN");
    expect(at("usbc-power-in", "GND_OUT")).toBe("HUB-GND_IN");
  });
  it("sends every other part's power and ground to the hub", () => {
    const kind = (partId: PartId, pin: string) => getPart(partId).pins.find((p) => p.name === pin)!.kind;
    const power = a.filter((x) => !["power-hub", "usbc-power-in"].includes(x.partId) && ["power", "gnd"].includes(kind(x.partId, x.partPin)));
    expect(power.length).toBeGreaterThan(5);
    for (const x of power) expect(x.boardPin, `${x.partId}:${x.partPin}`).toMatch(/^HUB-(5V|3V3|GND)$/);
    expect(at("servo-sg90", "V+")).toBe("HUB-5V");
    expect(at("amp-max98357a", "VIN")).toBe("HUB-5V");
    expect(at("ips-2.4-st7789", "VCC")).toBe("HUB-3V3");
    expect(at("mic-inmp441", "L/R")).toBe("HUB-GND");
  });
});

it("the diagram's part names fit their boxes: the details in brackets are for the table", () => {
  const { doc } = readSentence("Build a desk robot with a friendly face, a clock and a head that nods");
  const svg = wiringSvg(doc.parts, doc.pins);
  expect(svg).toMatch(/>Screen[^<(]*<\/text>/);
  expect(svg).not.toMatch(/ILI9341|screw terminals/);
});

describe("today's parts", () => {
  const VOICE = todaysParts(withDependencies(["clock", "face", "reminders", "dismiss-button", "speech", "voice"]));
  it("everything has a pin of its own on the board: one 5V, two 3V3, four GND, no hub", () => {
    const pins = assignPins(VOICE);
    expect(pins.some((p) => p.boardPin.startsWith("HUB"))).toBe(false);
    const on = (bp: string) => pins.filter((p) => p.boardPin === bp).length;
    expect([on("5V"), on("3V3"), on("GND")]).toEqual([1, 2, 4]);
    const gpio = pins.filter((p) => p.boardPin.startsWith("GPIO")).map((p) => p.boardPin);
    expect(new Set(gpio).size).toBe(gpio.length);
    for (const g of gpio) expect(FORBIDDEN_GPIO).not.toContain(Number(g.slice(4)));
  });
  it("on the pins the bot's software is made for", () => {
    const at = (part: string, ...names: string[]) => names.map((n) => assignPins(VOICE).find((x) => x.partId === part && x.partPin === n)?.boardPin);
    expect(at("ips-2.4-ili9341", "CLK", "DIN", "CS", "DC", "RST", "BL")).toEqual(["GPIO12", "GPIO11", "GPIO10", "GPIO13", "GPIO14", "GPIO21"]);
    expect(at("amp-max98357a", "BCLK", "LRC", "DIN")).toEqual(["GPIO15", "GPIO16", "GPIO17"]);
    expect(at("mic-inmp441", "SCK", "WS", "SD", "L/R")).toEqual(["GPIO39", "GPIO40", "GPIO41", "GPIO42"]);
  });
  it("the table and the picture use the names printed on the board, and say where each pin is", () => {
    const pins = assignPins(VOICE);
    const table = pinTable(pins, VOICE);
    expect(table).toHaveLength(pins.length + 1);
    expect(table[0].at(-1)).toMatch(/Where, pins up and USB port towards you/);
    for (const row of table.slice(1)) expect(row.join(" ")).toMatch(/(left|right) row, \d+/);
    const svg = wiringSvg(VOICE, pins);
    expect(svg.replace(/<[^>]*>/g, " ")).not.toMatch(/GPIO|HUB/);
    expect((svg.match(/class="wire"/g) ?? []).length).toBe(pins.length);
  });
});
