/**
 * A simple outline of each part, so a builder can compare it with a listing's photo. Pure: returns an SVG string made
 * only from the catalogue's nominal sizes and pin names (no user text goes in). Owner: stream D2.
 * Used in the Parts tab and in the printed checklist, so the colours are written out (the app's own token values).
 */
import { getPart } from "@/catalog/parts";
import type { PartId } from "@/model/ids";

export const DRAWING_CAPTION = "Drawing from nominal sizes, not a photo";

const W = 320;
const H = 214;
const INK = "#1f1b16", MUTED = "#6b645a", LINE = "#e4ddd0", ACCENT = "#c2502b", PAPER = "#fffdf8", BOARD = "#f3e7df";
/** The middle of the drawing area, and the most room a part may take. */
const CX = 160, CY = 92, MAX_W = 176, MAX_H = 108, MAX_SCALE = 5;

const n = (v: number) => String(Math.round(v * 10) / 10);
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

type TextOpts = { size?: number; anchor?: "start" | "middle" | "end"; fill?: string; rotate?: number };
const text = (x: number, y: number, s: string, { size = 10, anchor = "middle", fill = INK, rotate }: TextOpts = {}) =>
  `<text x="${n(x)}" y="${n(y)}" font-size="${size}" text-anchor="${anchor}" fill="${fill}"${rotate ? ` transform="rotate(${rotate} ${n(x)} ${n(y)})"` : ""}>${esc(s)}</text>`;
type Shape = { fill?: string; stroke?: string; rx?: number; mark?: string };
const attrs = ({ fill = PAPER, stroke = INK, mark }: Shape) => `fill="${fill}" stroke="${stroke}" stroke-width="1.4"${mark ? ` data-mark="${mark}"` : ""}`;
const rect = (x: number, y: number, w: number, h: number, o: Shape = {}) => `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" rx="${o.rx ?? 2}" ${attrs(o)}/>`;
const circle = (x: number, y: number, r: number, o: Shape = {}) => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" ${attrs(o)}/>`;
const line = (x1: number, y1: number, x2: number, y2: number, stroke = INK, width = 1.4) => `<line x1="${n(x1)}" y1="${n(y1)}" x2="${n(x2)}" y2="${n(y2)}" stroke="${stroke}" stroke-width="${width}"/>`;

type Frame = { x0: number; y0: number; x1: number; y1: number; w: number; h: number; k: number };
/** The part's outline, centred and as large as the drawing allows. `k` is pixels per millimetre. */
function frame(w: number, h: number, room = MAX_W): Frame {
  const k = Math.min(MAX_SCALE, room / w, MAX_H / h);
  return { x0: CX - (w * k) / 2, x1: CX + (w * k) / 2, y0: CY - (h * k) / 2, y1: CY + (h * k) / 2, w: w * k, h: h * k, k };
}

const PIN = 5;
/** Pins down the left edge, each with its printed label beside it. */
function pinsLeft(f: Frame, names: string[]): string {
  const step = Math.min(13, f.h / names.length);
  const top = CY - (step * (names.length - 1)) / 2;
  return names.map((name, i) => rect(f.x0 + 3, top + i * step - PIN / 2, PIN, PIN, { fill: ACCENT, stroke: ACCENT, rx: 1, mark: "pin" }) + text(f.x0 - 5, top + i * step + 3, name, { size: 9, anchor: "end" })).join("");
}
/** Pins along the top edge, labels slanted above them. */
function pinsTop(f: Frame, names: string[]): string {
  const step = Math.min(13, f.w / names.length);
  const left = CX - (step * (names.length - 1)) / 2;
  return names.map((name, i) => rect(left + i * step - PIN / 2, f.y0 + 3, PIN, PIN, { fill: ACCENT, stroke: ACCENT, rx: 1, mark: "pin" }) + text(left + i * step + 3, f.y0 - 4, name, { size: 8, anchor: "start", rotate: -60 })).join("");
}
const screwTerminals = (x: number, ys: number[], names: string[]) =>
  ys.map((y, i) => circle(x, y, 6, { fill: LINE, mark: "screw" }) + line(x - 4, y, x + 4, y) + text(x + 14, y + 3, names[i], { size: 9, anchor: "start" })).join("");

type Art = { body: string; size: string; note: string };
const sizeOf = (id: PartId, a = getPart(id).size[0], b = getPart(id).size[1]) => `about ${a} × ${b} mm`;

function art(id: PartId): Art {
  const part = getPart(id);
  const names = part.pins.map((p) => p.name);
  const [w, h] = part.size;
  switch (id) {
    case "esp32s3-devkitc1": {
      const f = frame(w, h);
      const dots = (y: number) => rect(f.x0 + 14, y, f.w - 36, 5, { fill: ACCENT, stroke: ACCENT, rx: 1, mark: "header-row" });
      const usb = (y: number) => rect(f.x1 - 14, y, 18, 16, { fill: LINE, rx: 7, mark: "usb-c" });
      return {
        body: `${rect(f.x0, f.y0, f.w, f.h, { fill: BOARD })}${dots(f.y0 + 3)}${dots(f.y1 - 8)}${rect(f.x0 + 18, CY - 17, 62, 34)}${text(f.x0 + 49, CY + 3, "N8R8")}${usb(CY - 22)}${usb(CY + 6)}${text(f.x1 + 8, CY - 2, "two", { size: 9, anchor: "start" })}${text(f.x1 + 8, CY + 9, "USB-C", { size: 9, anchor: "start" })}${text(CX, f.y0 - 6, "header pins", { size: 9, fill: ACCENT })}${text(CX, f.y1 + 13, "header pins", { size: 9, fill: ACCENT })}`,
        size: sizeOf(id),
        note: "Both USB-C ports are on one short end",
      };
    }
    case "esp32s3-waveshare": {
      const f = frame(w, h);
      const dots = (y: number) => rect(f.x0 + 14, y, f.w - 28, 5, { fill: ACCENT, stroke: ACCENT, rx: 1, mark: "header-row" });
      const holes = [f.x0 + 5, f.x1 - 5].flatMap((x) => [f.y0 + 5, f.y1 - 5].map((y) => circle(x, y, 2.4))).join("");
      return {
        body: `${rect(f.x0, f.y0, f.w, f.h, { fill: BOARD })}${dots(f.y0 + 3)}${dots(f.y1 - 8)}${holes}${rect(f.x0 + 4, CY - 17, 62, 34)}${text(f.x0 + 35, CY + 3, "N8R8")}${rect(f.x1 - 16, CY - 12, 20, 24, { fill: LINE, rx: 8, mark: "usb-c" })}${text(f.x1 + 8, CY - 2, "one", { size: 9, anchor: "start" })}${text(f.x1 + 8, CY + 9, "USB-C", { size: 9, anchor: "start" })}${text(CX, f.y0 - 6, "pins, already soldered", { size: 9, fill: ACCENT })}${text(CX, f.y1 + 13, "pins, already soldered", { size: 9, fill: ACCENT })}`,
        size: sizeOf(id, w, h),
        note: "One USB-C port, a hole in each corner",
      };
    }
    case "ips-2.4-ili9341": {
      const f = frame(w, h, 150);
      const glass = part.cutouts[0];
      const gw = glass.w * f.k, gh = glass.h * f.k;
      const gx = CX + glass.offset[0] * f.k - gw / 2, gy = CY - glass.offset[1] * f.k - gh / 2;
      const wires = Array.from({ length: 8 }, (_, i) => line(f.x1 - 4, CY - 14 + i * 4, f.x1 + 34, CY - 14 + i * 4, ACCENT, 2)).join("");
      return {
        body: `${wires}${rect(f.x0, f.y0, f.w, f.h, { fill: BOARD })}${rect(gx, gy, gw, gh, { fill: INK, mark: "glass" })}${text(CX, gy + gh / 2 + 3, "ILI9341", { fill: PAPER })}${text(f.x1 + 20, CY + 30, "8 wires", { size: 9 })}`,
        size: sizeOf(id),
        note: "Seen from the front. Its cable plugs into the back",
      };
    }
    case "ips-2.4-st7789":
    case "ips-1.69-st7789":
    case "oled-1.3-sh1106": {
      const left = part.extra?.pinSide === -1;
      const f = frame(w, h, 150);
      const glass = part.cutouts[0];
      const gw = glass.w * f.k, gh = glass.h * f.k;
      const gx = CX + glass.offset[0] * f.k - gw / 2, gy = CY - glass.offset[1] * f.k - gh / 2;
      const chip = id === "oled-1.3-sh1106" ? "SH1106" : "ST7789";
      return {
        body: `${rect(f.x0, f.y0, f.w, f.h, { fill: BOARD })}${rect(gx, gy, gw, gh, { fill: INK, mark: "glass" })}${text(CX, gy + gh / 2 + 3, chip, { fill: PAPER })}${left ? pinsLeft(f, names) : pinsTop(f, names)}`,
        size: sizeOf(id),
        note: `Seen from the front, ${names.length} pins ${left ? "on the left" : "at the top"}, in any order`,
      };
    }
    case "buzzer-passive-12mm": {
      const r = (w / 2) * MAX_SCALE;
      return {
        body: `${circle(CX, CY, r, { fill: BOARD })}${circle(CX, CY, 6, { fill: INK })}${line(CX - 12, CY + r - 4, CX - 12, CY + r + 26, ACCENT, 3)}${line(CX + 12, CY + r - 4, CX + 12, CY + r + 18, ACCENT, 3)}${text(CX - 22, CY + r + 18, "+")}${text(CX + 22, CY + r + 18, "−")}`,
        size: `about ${w} mm across`,
        // As the guide's buzzer step says it (src/guide/steps.ts).
        note: "Two legs: the longer one is +",
      };
    }
    case "buzzer-ps1240": {
      const r = (w / 2) * MAX_SCALE;
      return {
        body: `${circle(CX, CY, r, { fill: BOARD })}${circle(CX, CY, 6, { fill: INK })}${line(CX - 12, CY + r - 4, CX - 12, CY + r + 26, ACCENT, 3)}${line(CX + 12, CY + r - 4, CX + 12, CY + r + 26, ACCENT, 3)}`,
        size: `about ${w} mm across`,
        note: "Two long legs. Either one can go to ground",
      };
    }
    case "button-adafruit-4431": {
      const f = frame(w, h);
      const y = f.y0 + part.extra!.capFromEdge * f.k;
      return {
        body: `${rect(f.x0, f.y0, f.w, f.h, { fill: BOARD })}${circle(CX, y, 5.7 * f.k, { fill: PAPER })}${text(CX, y + 3, "cap")}${rect(CX - 5 * f.k, f.y1 - 6.3 * f.k, 10 * f.k, 6.3 * f.k, { fill: PAPER, mark: "socket" })}${[-7.4, 7.4].map((x) => circle(CX + x * f.k, f.y1 - 2.4 * f.k, 1.6 * f.k)).join("")}`,
        size: sizeOf(id),
        note: "Seen from above: the cap, the socket and two holes",
      };
    }
    case "cable-jst-ph3":
      return { body: `${rect(62, 78, 30, 28, { fill: PAPER })}${[82, 92, 102].map((y, i) => `${line(92, y, 226, y, [ACCENT, INK, MUTED][i], 3)}${rect(224, y - 4, 34, 8, { fill: INK })}`).join("")}${text(77, 122, "small plug", { size: 9 })}${text(241, 122, "sockets", { size: 9 })}`, size: "20 cm long, not to scale", note: "Three separate sockets at the far end, no bare pins" };
    case "charger-usbc-5v":
      return { body: `${rect(92, 56, 68, 72, { fill: BOARD, rx: 10 })}${text(126, 96, "5V 1A+")}${line(80, 78, 92, 78, INK, 4)}${line(80, 104, 92, 104, INK, 4)}<path d="M160 92 H200" fill="none" stroke="${INK}" stroke-width="3"/>${rect(200, 82, 26, 20, { fill: LINE, rx: 8, mark: "usb-c" })}${text(213, 118, "USB-C", { size: 9 })}`, size: "not to scale", note: "Any phone charger with 5V and 1A or more" };
    case "button-tact-12mm": {
      const f = frame(w, h);
      const legs = [f.y0 + 12, f.y1 - 12].map((y) => line(f.x0 - 10, y, f.x0, y, ACCENT, 3) + line(f.x1, y, f.x1 + 10, y, ACCENT, 3)).join("");
      return { body: `${legs}${rect(f.x0, f.y0, f.w, f.h, { fill: BOARD })}${circle(CX, CY, f.w * 0.38, { fill: PAPER })}${text(CX, CY + 3, "cap")}`, size: sizeOf(id), note: "Seen from above, with its round cap" };
    }
    case "servo-sg90": {
      const span = part.extra!.tabSpan;
      const f = frame(span, h);
      const bw = w * f.k;
      const axis = f.x0 + part.extra!.hornAxisFromTabEnd * f.k + (span - w) * f.k * 0.25;
      const lead = [-6, 0, 6].map((d) => line(CX + bw / 2 - 2, CY + d, f.x1 + 34, CY + d, ACCENT, 2)).join("");
      return {
        body: `${rect(f.x0, CY - f.h * 0.3, f.w, f.h * 0.6, { fill: LINE })}${lead}${rect(CX - bw / 2, f.y0, bw, f.h, { fill: BOARD })}${circle(Math.max(axis, CX - bw / 2 + 16), CY, 11)}${circle(Math.max(axis, CX - bw / 2 + 16), CY, 3, { fill: INK })}${text(CX + 18, CY + 3, "SG90")}${text(f.x1 + 20, CY + 20, "3 wires", { size: 9 })}`,
        size: `body about ${w} × ${h} mm, ${span} mm with its tabs`,
        note: `Wires: ${names.join(", ")}`,
      };
    }
    case "amp-max98357a": {
      const f = frame(w, h);
      return { body: `${rect(f.x0, f.y0, f.w, f.h, { fill: BOARD })}${pinsLeft(f, names)}${text(CX - 4, CY + 3, "MAX98357", { size: 9 })}${screwTerminals(f.x1 - 10, [CY - 32, CY + 32], ["speaker +", "speaker −"])}`, size: sizeOf(id), note: "The pins may be on another edge: go by the labels" };
    }
    case "speaker-28mm": {
      const f = frame(w, h);
      return { body: `${line(f.x1 - 8, CY - 6, f.x1 + 46, CY - 6, ACCENT, 2)}${line(f.x1 - 8, CY + 6, f.x1 + 46, CY + 6, INK, 2)}${circle(CX, CY, f.w / 2, { fill: BOARD })}${circle(CX, CY, f.w * 0.36, { fill: LINE })}${text(CX, CY + 3, "8 Ω")}${text(f.x1 + 30, CY + 22, "2 wires", { size: 9 })}`, size: `about ${w} mm across`, note: "Round, with both wires already attached" };
    }
    case "mic-inmp441": {
      const f = frame(w, h);
      return { body: `${rect(f.x0, f.y0, f.w, f.h, { fill: BOARD, rx: 5 })}${pinsLeft(f, names)}${circle(CX + 10, CY - 4, 5, { fill: INK })}${text(CX + 10, CY + 14, "sound hole", { size: 7 })}`, size: sizeOf(id), note: "The pins may be on both sides: go by the labels" };
    }
    case "usbc-power-in": {
      const f = frame(w, h);
      return { body: `${rect(f.x0, f.y0, f.w, f.h, { fill: BOARD })}${rect(f.x0 - 6, CY - 20, 22, 40, { fill: LINE, rx: 9, mark: "usb-c" })}${text(f.x0 - 12, CY + 3, "USB-C socket", { size: 9, anchor: "end" })}${text(CX + 2, CY + 3, "5.1k", { size: 9 })}${screwTerminals(f.x1 - 12, [CY - 24, CY + 24], ["5 V (VBUS)", "ground"])}`, size: sizeOf(id), note: "A socket on one side, two screw terminals on the other" };
    }
    case "power-hub": {
      const f = frame(w, h);
      const per = part.ports!["5V"];
      const rows = (["5V", "3V3", "GND"] as const).map((rail, r) => {
        const y = f.y0 + (f.h * (r + 1)) / 4;
        return text(f.x0 - 5, y + 3, rail, { size: 9, anchor: "end" }) + Array.from({ length: per }, (_, i) => rect(f.x0 + 10 + i * 11, y - PIN / 2, PIN, PIN, { fill: ACCENT, stroke: ACCENT, rx: 1, mark: "pin" })).join("");
      });
      return { body: `${rect(f.x0, f.y0, f.w, f.h, { fill: BOARD })}${rows.join("")}${screwTerminals(f.x1 - 14, [CY - 24, CY + 24], ["5V in", "GND in"])}`, size: sizeOf(id), note: `Three rows of ${per} pins, one row per rail` };
    }
    case "adapter-usbc-5v3a":
      return { body: `${rect(92, 56, 68, 72, { fill: BOARD, rx: 10 })}${text(126, 96, "5V 3A")}${line(80, 78, 92, 78, INK, 4)}${line(80, 104, 92, 104, INK, 4)}<path d="M160 92 H200" fill="none" stroke="${INK}" stroke-width="3"/>${rect(200, 82, 26, 20, { fill: LINE, rx: 8, mark: "usb-c" })}${text(213, 118, "USB-C", { size: 9 })}`, size: "not to scale", note: "The small print must say 5V and 3A together" };
    case "wires-dupont-ff-20":
      return { body: `${[70, 92, 114].map((y) => `${line(94, y, 226, y, ACCENT, 3)}${rect(62, y - 7, 34, 14, { fill: INK })}${rect(224, y - 7, 34, 14, { fill: INK })}`).join("")}${text(79, 142, "socket", { size: 9 })}${text(241, 142, "socket", { size: 9 })}${text(160, 142, "20 cm", { size: 9 })}`, size: "not to scale", note: "A socket on both ends, no bare pins" };
    case "screws-m2x8":
      return { body: `${rect(92, 72, 18, 40, { fill: BOARD, rx: 6 })}<path d="M110 82 H206 L226 92 L206 102 H110 Z" fill="${LINE}" stroke="${INK}" stroke-width="1.4"/>${Array.from({ length: 9 }, (_, i) => line(120 + i * 10, 80, 114 + i * 10, 104)).join("")}${text(168, 126, "8 mm", { size: 9 })}${text(168, 70, "M2", { size: 9 })}`, size: "not to scale", note: "Pointed, self-tapping" };
  }
}

/** An outline drawing of the part, captioned as what it is. */
export function partDrawing(partId: PartId): string {
  const a = art(partId);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(`Drawing: ${a.note}, ${a.size}`)}" font-family="system-ui, sans-serif">${rect(0.7, 0.7, W - 1.4, H - 1.4, { stroke: LINE, rx: 10 })}${a.body}${text(CX, 172, a.size, { size: 10 })}${text(CX, 186, a.note, { size: 9, fill: MUTED })}${text(CX, 204, DRAWING_CAPTION, { size: 9, fill: MUTED })}</svg>`;
}
