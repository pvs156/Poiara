import { getPart } from "@/catalog/parts";
import type { PartId } from "@/model/ids";
import type { PinAssignment, ProjectDoc } from "@/model/project";

export class PinError extends Error {}

/** Strapping (0,3,45,46), USB (19,20), flash/PSRAM (26–37). */
export const FORBIDDEN_GPIO = [0, 3, 45, 46, 19, 20, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37];

const I2C = { sda: "GPIO8", scl: "GPIO9" };
const PREFERRED: Partial<Record<PartId, string>> = {
  "buzzer-passive-12mm": "GPIO4",
  "button-tact-12mm": "GPIO5",
  "servo-sg90": "GPIO6",
};
const DEFAULT_SIGNAL_PINS = ["GPIO4", "GPIO5", "GPIO6", "GPIO7", "GPIO15", "GPIO16", "GPIO17", "GPIO18", "GPIO1", "GPIO2", "GPIO10", "GPIO11"];

const ROLE_COLOR = { power: "red", gnd: "black", "i2c-sda": "blue", "i2c-scl": "yellow" } as const;

export function assignPins(
  parts: ProjectDoc["parts"],
  opts: { availableSignalPins?: string[] } = {},
): PinAssignment[] {
  const free = (opts.availableSignalPins ?? DEFAULT_SIGNAL_PINS).filter(
    (p) => !FORBIDDEN_GPIO.includes(Number(p.replace("GPIO", ""))) && p !== I2C.sda && p !== I2C.scl,
  );
  const used = new Set<string>();
  const take = (partId: PartId): string => {
    const pref = PREFERRED[partId];
    const pin = pref && free.includes(pref) && !used.has(pref) ? pref : free.find((p) => !used.has(p));
    if (!pin) throw new PinError(`No free signal pin left for the ${getPart(partId).name}. Remove a feature or free a pin.`);
    used.add(pin);
    return pin;
  };

  // Reserve preferred pins first so a later part can't steal them.
  const order = [...parts].sort((a, b) => Number(!PREFERRED[a.partId]) - Number(!PREFERRED[b.partId]));
  const out: PinAssignment[] = [];
  for (const line of order) {
    const part = getPart(line.partId);
    for (const pin of part.pins) {
      let boardPin: string;
      switch (pin.kind) {
        case "power":
          boardPin = part.voltage === 5 ? "5V" : "3V3";
          break;
        case "gnd":
          boardPin = "GND";
          break;
        case "i2c-sda":
          boardPin = I2C.sda;
          break;
        case "i2c-scl":
          boardPin = I2C.scl;
          break;
        default:
          boardPin = take(line.partId);
      }
      const color = pin.kind in ROLE_COLOR ? ROLE_COLOR[pin.kind as keyof typeof ROLE_COLOR] : (part.wireColors[pin.name] ?? "orange");
      out.push({ partId: line.partId, partPin: pin.name, boardPin, color });
    }
  }
  // Present in the parts' original order.
  const rank = new Map(parts.map((p, i) => [p.partId, i]));
  return out.sort((a, b) => rank.get(a.partId)! - rank.get(b.partId)!);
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
