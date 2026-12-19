import { describe, it, expect } from "vitest";
import { assignPins, wiringSvg, pinTable, PinError, FORBIDDEN_GPIO } from "@/derive/assignPins";
import { selectParts } from "@/derive/selectParts";

const desk = selectParts(["clock", "reminders", "face", "alarm-sound", "dismiss-button", "nod"]);

describe("assignPins", () => {
  it("matches the fixed desk-bot map", () => {
    const a = assignPins(desk);
    const find = (part: string, pin: string) => a.find((x) => x.partId === part && x.partPin === pin)?.boardPin;
    expect(find("oled-1.3-sh1106", "SDA")).toBe("GPIO8");
    expect(find("oled-1.3-sh1106", "SCL")).toBe("GPIO9");
    expect(find("oled-1.3-sh1106", "VCC")).toBe("3V3");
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
    expect(() => assignPins(desk, { availableSignalPins: ["GPIO4", "GPIO5"] })).toThrow(/SG90|servo/i);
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
});
