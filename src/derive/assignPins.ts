import { getPart } from "@/catalog/parts";
import type { PartId } from "@/model/ids";
import type { PinAssignment, ProjectDoc } from "@/model/project";

export class PinError extends Error {}

/** Strapping (0,3,45,46), USB (19,20), flash/PSRAM (26–37), UART0 console (43,44: carries the start-up line). */
export const FORBIDDEN_GPIO = [0, 3, 45, 46, 19, 20, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 43, 44];

const I2C = { sda: "GPIO8", scl: "GPIO9" };
/** Fixed pins, keyed "<partId>:<pin>", so wiring stays the same from design to design. */
const PREFERRED: Record<string, string> = {
  "buzzer-passive-12mm:+": "GPIO4",
  "button-tact-12mm:A": "GPIO5",
  "servo-sg90:Signal": "GPIO6",
  "ips-1.69-st7789:SCL": "GPIO12",
  "ips-1.69-st7789:SDA": "GPIO11",
  "ips-1.69-st7789:CS": "GPIO10",
  "ips-1.69-st7789:DC": "GPIO13",
  "ips-1.69-st7789:RES": "GPIO14",
  "ips-1.69-st7789:BLK": "GPIO21",
  "ips-2.4-st7789:SCL": "GPIO12",
  "ips-2.4-st7789:SDA": "GPIO11",
  "ips-2.4-st7789:CS": "GPIO10",
  "ips-2.4-st7789:DC": "GPIO13",
  "ips-2.4-st7789:RES": "GPIO14",
  "ips-2.4-st7789:BLK": "GPIO21",
  "amp-max98357a:BCLK": "GPIO15",
  "amp-max98357a:LRC": "GPIO16",
  "amp-max98357a:DIN": "GPIO17",
  "mic-inmp441:SCK": "GPIO39",
  "mic-inmp441:WS": "GPIO40",
  "mic-inmp441:SD": "GPIO41",
};
/** Safe signal pins, in hand-out order. GPIO38 and GPIO48 are left out: the RGB LED on DevKitC-1 revisions. */
export const SIGNAL_POOL = [
  "GPIO4", "GPIO5", "GPIO6", "GPIO7", "GPIO15", "GPIO16", "GPIO17", "GPIO18", "GPIO1", "GPIO2", "GPIO10", "GPIO11",
  "GPIO12", "GPIO13", "GPIO14", "GPIO21", "GPIO39", "GPIO40", "GPIO41", "GPIO42", "GPIO47",
];

/**
 * The fixed power wires. The hub's three are the only wires on the board's 5V, 3V3 and GND pins: the hub powers the board
 * (5V, GND) and the board's regulator feeds the hub's 3V3 row. The USB-C power input feeds the hub's screw-terminal inputs.
 */
const POWER_WIRES: Record<string, string> = {
  "power-hub:5V_OUT": "5V",
  "power-hub:3V3_IN": "3V3",
  "power-hub:GND_OUT": "GND",
  "usbc-power-in:VBUS_OUT": "HUB-5V_IN",
  "usbc-power-in:GND_OUT": "HUB-GND_IN",
};
/** Where a power or ground pin goes: a fixed power wire, or the hub row for the part's voltage. */
export function powerWire(partId: PartId, pinName: string, kind: "power" | "gnd"): string {
  const fixed = POWER_WIRES[`${partId}:${pinName}`];
  if (fixed) return fixed;
  return kind === "gnd" ? "HUB-GND" : getPart(partId).voltage === 5 ? "HUB-5V" : "HUB-3V3";
}
const isSignal = (kind: string) => !["power", "gnd", "i2c-sda", "i2c-scl"].includes(kind);

/** Board pins free for signals: the pool less forbidden and I²C pins. */
export function freeSignalPins(available: string[] = SIGNAL_POOL): string[] {
  return available.filter((p) => !FORBIDDEN_GPIO.includes(Number(p.replace("GPIO", ""))) && p !== I2C.sda && p !== I2C.scl);
}

/** Signal pins these parts need, one set per line as `assignPins` wires them. Power and ground go through the hub and don't count. */
export function signalPinsNeeded(parts: ProjectDoc["parts"]): number {
  return parts.reduce((n, line) => n + getPart(line.partId).pins.filter((pin) => isSignal(pin.kind)).length, 0);
}

/** The non-throwing check: how many more signal pins these parts need than the board has free (0 when they fit). */
export function pinShortfall(parts: ProjectDoc["parts"], opts: { availableSignalPins?: string[] } = {}): number {
  return Math.max(0, signalPinsNeeded(parts) - freeSignalPins(opts.availableSignalPins).length);
}

const ROLE_COLOR = { power: "red", gnd: "black", "i2c-sda": "blue", "i2c-scl": "yellow" } as const;

export function assignPins(
  parts: ProjectDoc["parts"],
  opts: { availableSignalPins?: string[] } = {},
): PinAssignment[] {
  const free = freeSignalPins(opts.availableSignalPins);
  const used = new Set<string>();
  const signal = new Map<string, string>(); // "<partId>:<pin>" -> board pin
  const needs = parts.flatMap((line) =>
    getPart(line.partId)
      .pins.filter((pin) => isSignal(pin.kind))
      .map((pin) => ({ partId: line.partId, key: `${line.partId}:${pin.name}` })),
  );
  // Reserve every preferred pin first so no other part can take it as a free pin.
  for (const n of needs) {
    const pref = PREFERRED[n.key];
    if (pref && free.includes(pref) && !used.has(pref)) {
      used.add(pref);
      signal.set(n.key, pref);
    }
  }
  for (const n of needs) {
    if (signal.has(n.key)) continue;
    const pin = free.find((p) => !used.has(p));
    if (!pin) throw new PinError(`No free signal pin left for the ${getPart(n.partId as PartId).name}. Remove a feature or free a pin.`);
    used.add(pin);
    signal.set(n.key, pin);
  }

  const out: PinAssignment[] = [];
  for (const line of parts) {
    const part = getPart(line.partId);
    for (const pin of part.pins) {
      let boardPin: string;
      switch (pin.kind) {
        case "power":
        case "gnd":
          boardPin = powerWire(line.partId, pin.name, pin.kind);
          break;
        case "i2c-sda":
          boardPin = I2C.sda;
          break;
        case "i2c-scl":
          boardPin = I2C.scl;
          break;
        default:
          boardPin = signal.get(`${line.partId}:${pin.name}`)!;
      }
      const color = pin.kind in ROLE_COLOR ? ROLE_COLOR[pin.kind as keyof typeof ROLE_COLOR] : (part.wireColors[pin.name] ?? "orange");
      out.push({ partId: line.partId, partPin: pin.name, boardPin, color });
    }
  }
  return out;
}

export function pinTable(pins: PinAssignment[]): string[][] {
  return [["Part", "Part pin", "Board pin", "Wire color"], ...pins.map((p) => [getPart(p.partId).name, p.partPin, p.boardPin, p.color])];
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

export function wiringSvg(parts: ProjectDoc["parts"], pins: PinAssignment[]): string {
  const boardPins = [...new Set(pins.map((p) => p.boardPin))];
  const wired = parts.filter((l) => pins.some((p) => p.partId === l.partId));
  const rowH = 22;
  const boardH = Math.max(boardPins.length * rowH + 40, 120);
  const partBlocks: { partId: PartId; y: number; h: number }[] = [];
  let y = 20;
  for (const l of wired) {
    const n = pins.filter((p) => p.partId === l.partId).length;
    const h = n * rowH + 30;
    partBlocks.push({ partId: l.partId, y, h });
    y += h + 16;
  }
  const H = Math.max(boardH + 40, y + 10);
  const boardX = 20, boardW = 150, partX = 520, partW = 220;
  const pinY = (bp: string) => 50 + boardPins.indexOf(bp) * rowH;
  const parts_ = partBlocks
    .map((b) => {
      const ps = pins.filter((p) => p.partId === b.partId);
      const labels = ps
        .map((p, i) => `<text x="${partX + 12}" y="${b.y + 44 + i * rowH}" font-size="12">${esc(p.partPin)}</text>`)
        .join("");
      return `<g><rect x="${partX}" y="${b.y}" width="${partW}" height="${b.h}" rx="8" fill="#f7f7f7" stroke="#333"/><text x="${partX + 10}" y="${b.y + 18}" font-size="13" font-weight="bold">${esc(getPart(b.partId).name)}</text>${labels}</g>`;
    })
    .join("");
  const wires = pins
    .map((p) => {
      const b = partBlocks.find((x) => x.partId === p.partId)!;
      const i = pins.filter((q) => q.partId === p.partId).indexOf(p);
      const x1 = boardX + boardW, y1 = pinY(p.boardPin) - 4;
      const x2 = partX, y2 = b.y + 40 + i * rowH;
      const stroke = p.color === "black" ? "#222" : p.color;
      return `<path class="wire" d="M${x1} ${y1} C ${x1 + 150} ${y1}, ${x2 - 150} ${y2}, ${x2} ${y2}" fill="none" stroke="${stroke === "#222" ? "black" : stroke}" stroke-width="3" data-part="${p.partId}" data-pin="${esc(p.partPin)}"/>`;
    })
    .join("");
  const board = `<g><rect x="${boardX}" y="20" width="${boardW}" height="${boardH}" rx="8" fill="#1d4f91" stroke="#0b2d5c"/><text x="${boardX + 10}" y="38" font-size="13" fill="#fff" font-weight="bold">ESP32-S3</text>${boardPins
    .map((bp) => `<text x="${boardX + boardW - 10}" y="${pinY(bp)}" font-size="12" fill="#fff" text-anchor="end">${esc(bp)}</text>`)
    .join("")}</g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 760 ${H}" width="760" height="${H}" font-family="system-ui, sans-serif">${board}${parts_}${wires}</svg>`;
}
