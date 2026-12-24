/**
 * The wiring of a bot made from the current parts, drawn on the board as it lies while it is wired: pins up, USB port at the
 * bottom of the picture, every pin in its place and one wire to a pin. Pure.
 */
import { getPart } from "@/catalog/parts";
import { printed, ROWS, socketsFor, type PinRow } from "@/catalog/boardPins";
import type { PinAssignment, ProjectDoc } from "@/model/project";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
const ROW_H = 20, TOP = 34, N = ROWS["5V"].length, BOARD_X = 290, BOARD_W = 180, PART_W = 200, PART_ROW = 20, W = 760;
const pinX: Record<PinRow, number> = { GG: BOARD_X + 14, "5V": BOARD_X + BOARD_W - 14 };
const pinY = (n: number) => TOP + 24 + (N - 1 - n) * ROW_H;

/** `pins`: the wires to draw. `all`: every wire of the design, which says which of the board's grounds each one gets. */
export function boardSvg(parts: ProjectDoc["parts"], pins: PinAssignment[], all: PinAssignment[] = pins): string {
  const key = (p: PinAssignment) => `${p.partId}|${p.partPin}`;
  const sockets = new Map(socketsFor(all.map((p) => p.boardPin)).map((s, i) => [key(all[i]), s]));
  const wires = pins.flatMap((p) => {
    const s = sockets.get(key(p));
    return s ? [{ p, s }] : [];
  });
  // Each part on the side most of its wires go to, higher up the further its pins are from the USB port.
  const blocks = parts
    .map((l) => ({ id: l.partId, own: wires.filter((w) => w.p.partId === l.partId).sort((a, b) => b.s.n - a.s.n) }))
    .filter((b) => b.own.length)
    .map((b) => ({ ...b, right: b.own.filter((w) => w.s.row === "5V").length * 2 >= b.own.length, mid: b.own.reduce((n, w) => n + w.s.n, 0) / b.own.length }))
    .sort((a, b) => b.mid - a.mid);
  const next = { left: 12, right: 12 };
  const placed = blocks.map((b) => {
    const side = b.right ? "right" : "left";
    const y = next[side], h = 30 + b.own.length * PART_ROW;
    next[side] = y + h + 14;
    return { ...b, y, h, x: b.right ? W - 12 - PART_W : 12 };
  });
  const boardH = N * ROW_H + 40;
  const H = Math.max(TOP + boardH + 30, next.left, next.right);
  const used = new Map(wires.map((w) => [`${w.s.row}|${w.s.n}`, w.p.color]));

  const pinsDrawn = (["GG", "5V"] as const)
    .flatMap((row) =>
      ROWS[row].map((name, n) => {
        const on = used.has(`${row}|${n}`), x = pinX[row], y = pinY(n);
        return `<circle cx="${x}" cy="${y}" r="${on ? 5 : 3}" fill="${on ? "#ffd76a" : "#6f8fb8"}"/><text x="${row === "GG" ? x + 12 : x - 12}" y="${y + 4}" font-size="11" fill="${on ? "#fff" : "#9db6d4"}"${on ? ' font-weight="bold"' : ""}${row === "5V" ? ' text-anchor="end"' : ""}>${esc(printed(name))}</text>`;
      }),
    )
    .join("");
  const board = `<g><rect x="${BOARD_X}" y="${TOP}" width="${BOARD_W}" height="${boardH}" rx="8" fill="#1d4f91" stroke="#0b2d5c"/>${pinsDrawn}<rect x="${BOARD_X + BOARD_W / 2 - 16}" y="${TOP + boardH - 12}" width="32" height="20" rx="4" fill="#cfd4da" stroke="#555"/><text x="${BOARD_X + BOARD_W / 2}" y="${TOP + boardH + 22}" font-size="12" text-anchor="middle">USB port, towards you</text><text x="${BOARD_X + BOARD_W / 2}" y="${TOP - 12}" font-size="12" text-anchor="middle">Board, pins up</text></g>`;

  const partsDrawn = placed
    .map((b) => {
      const edge = b.right ? b.x + 12 : b.x + PART_W - 12;
      const labels = b.own.map((w, i) => `<text x="${edge}" y="${b.y + 40 + i * PART_ROW}" font-size="12"${b.right ? "" : ' text-anchor="end"'}>${esc(w.p.partPin)}</text>`).join("");
      return `<g><rect x="${b.x}" y="${b.y}" width="${PART_W}" height="${b.h}" rx="8" fill="#f7f7f7" stroke="#333"/><text x="${b.x + 10}" y="${b.y + 18}" font-size="13" font-weight="bold">${esc(SHORT[b.id] ?? getPart(b.id).name)}</text>${labels}</g>`;
    })
    .join("");
  const wiresDrawn = placed
    .flatMap((b) =>
      b.own.map(({ p, s }, i) => {
        const x1 = pinX[s.row], y1 = pinY(s.n), x2 = b.right ? b.x : b.x + PART_W, y2 = b.y + 36 + i * PART_ROW, d = b.right ? 60 : -60;
        const d1 = `M${x1} ${y1} C ${x1 + d} ${y1}, ${x2 - d} ${y2}, ${x2} ${y2}`;
        // White on white paper needs an edge to be seen.
        const edge = p.color === "white" ? `<path class="edge" fill="none" stroke="#6b645a" stroke-width="5" d="${d1}"/>` : "";
        return `${edge}<path class="wire" fill="none" stroke="${esc(p.color)}" stroke-width="3" data-part="${p.partId}" data-pin="${esc(p.partPin)}" data-board="${esc(p.boardPin)}" d="${d1}"/>`;
      }),
    )
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="system-ui, sans-serif">${board}${partsDrawn}${wiresDrawn}</svg>`;
}

/** What each part is called next to its wires. */
const SHORT: Partial<Record<ProjectDoc["parts"][number]["partId"], string>> = {
  "ips-2.4-ili9341": "Screen cable",
  "button-adafruit-4431": "Button cable",
  "buzzer-ps1240": "Buzzer",
  "amp-max98357a": "Amplifier",
  "mic-inmp441": "Microphone",
  "servo-sg90": "Servo",
};
