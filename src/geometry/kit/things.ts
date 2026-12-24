/**
 * The bought parts as solids, put together from boxes and cylinders, where they sit in the finished bot: what the assembly
 * check moves about. Sizes are the biggest a part may be where its maker's drawing gives a range. Pure.
 */
import type { PinAssignment } from "@/model/project";
import { ROWS, socketsFor, type Socket } from "@/catalog/boardPins";
import { box, boxShell, rodShell, type Shell, type Thing } from "../assembly/shape";
import type { Vec3 } from "../types";
import { AMP, at, BOARD, boxIn, BUTTON, BUZZER, KIT_BOARD, KIT_BUTTON, KIT_BUZZER, KIT_SCREEN, MIC, PLUG, SCREEN, SPEAKER, type Frame, type KitLayout } from "./layout";

const thing = (id: string, name: string, kind: Thing["kind"], shells: Shell[]): Thing => ({ id, name, kind, shells });
const inFrame = (f: Frame, lo: Vec3, hi: Vec3): Shell => boxShell(boxIn(f, lo, hi));
/** A cylinder in a holder's frame, along its a, n or u. */
function rodIn(f: Frame, along: "a" | "n" | "u", c: Vec3, r: number, from: number, to: number): Shell {
  const dir = f[along];
  const axis = dir.findIndex((v) => v !== 0) as 0 | 1 | 2;
  const i = "anu".indexOf(along);
  const p = (t: number) => at(f, ...(c.map((v, k) => (k === i ? t : v)) as Vec3));
  const [a, b] = [p(from), p(to)];
  return rodShell(axis, a.filter((_, k) => k !== axis) as [number, number], r, a[axis], b[axis]);
}

/** Where a pin of the board leaves the board, on the side its plugs go on. The board lies with its pins up, its USB port at the back. */
export function socketAt(k: KitLayout, s: Socket): Vec3 {
  // Seen from above, pins up, the row that starts G, 5V is on the left of someone looking from the front.
  return [(s.row === "5V" ? -1 : 1) * BOARD.row, k.boardY[1] - BOARD.first - s.n * BOARD.pitch, k.boardZ + BOARD.pcb];
}

/** The board's parts side hangs down, its pins stand up. */
function board(k: KitLayout): Shell[] {
  const z = k.boardZ, [y0, y1] = k.boardY, w = BOARD.w / 2;
  const pins = (x: number) => [
    box([x - 1.27, y1 - BOARD.first - 21 * BOARD.pitch - 1.27, z + BOARD.pcb], [x + 1.27, y1 - BOARD.first + 1.27, z + BOARD.pcb + PLUG.from]),
    ...Array.from({ length: BOARD.count }, (_, n) => box([x - 0.32, y1 - BOARD.first - n * BOARD.pitch - 0.32, z - 1.5], [x + 0.32, y1 - BOARD.first - n * BOARD.pitch + 0.32, z + BOARD.pcb + BOARD.pins])),
    // The solder under the pins.
    box([x - 0.9, y1 - BOARD.first - 21 * BOARD.pitch - 0.9, z - 1.5], [x + 0.9, y1 - BOARD.first + 0.9, z]),
  ];
  return [
    box([-w, y0, z], [w, y1, z + BOARD.pcb]),
    // The module at the far end, the port and what is between them, the two small buttons.
    box([-9.2, y0 - 0.4, z - BOARD.parts], [9.2, y0 + 25, z]),
    box([-9.2, y0 + 25, z - BOARD.parts], [9.2, y1 - 6, z]),
    box([-4.6, y1 - 7.5, z - 3.4], [4.6, y1 + BOARD.usbOut, z]),
    ...[-1, 1].map((s) => box([Math.min(s * 5, s * 9), y1 - 6, z - 2.2], [Math.max(s * 5, s * 9), y1 - 0.6, z])),
    ...pins(-BOARD.row), ...pins(BOARD.row),
  ];
}

/** `thick`: from the glass to the board's back. Its glass is at the front of the room there is, or its board at the back of it. */
function screen(k: KitLayout, thick: number): Shell[] {
  const s = k.screen!, w = SCREEN.w / 2, h = SCREEN.h / 2;
  // In a head the neck's arms set where the board's back is; in the Pod the glass lies on the front wall.
  const back = k.head ? s.back : s.front + thick, front = back - thick, pcb = back - SCREEN.pcb;
  const X = (v: number) => s.x + v, Z = (v: number) => s.z + v;
  return [
    box([X(-w), pcb, Z(-h)], [X(w), back, Z(h)]),
    box([X(-30.4), front, Z(-h)], [X(30.4), pcb, Z(h)]),
    box([X(SCREEN.socketX[0]), back, Z(-SCREEN.socketZ)], [X(SCREEN.socketX[1]), back + 6.5, Z(SCREEN.socketZ)]),
    box([X(-1.5), back, Z(-5.5)], [X(15), back + 1.6, Z(5.5)]),
    // The four posts its maker screws on, and their screws' heads in front.
    ...[-1, 1].flatMap((a) => [-1, 1].flatMap((b) => [rodShell(1, [X(a * (w - 2.5)), Z(b * (h - 2.5))], SCREEN.postR, back, back + SCREEN.post), rodShell(1, [X(a * (w - 2.5)), Z(b * (h - 2.5))], 2.3, Math.max(front, pcb - 2), pcb)])),
  ];
}
/** The screen's cable, plugged in: out over the edge, then backwards. */
function screenPlug(k: KitLayout, thick: number): Shell[] {
  const s = k.screen!, back = k.head ? s.back : s.front + thick;
  return [box([s.x + SCREEN.socketX[1], back + 0.6, s.z - SCREEN.plugZ], [s.x + SCREEN.plugX, back + SCREEN.behind, s.z + SCREEN.plugZ])];
}

/** A plate with holes right through it, as one surface: a line through a hole goes in and out of both at once. */
const holed = (plate: Shell, holes: Shell[]): Shell => [plate, ...holes].flatMap((s) => Array.from(s));

function button(k: KitLayout): Shell[] {
  const { x, y, z } = k.button!, b = BUTTON;
  return [
    holed(box([x - b.half, y - b.front, z], [x + b.half, y + b.back, z + b.pcb]), [-b.holeX, b.holeX].map((h) => rodShell(2, [x + h, y + b.holeY], 1.6, z, z + b.pcb))),
    // The switch's legs and the socket's, soldered through the board.
    box([x - 4.5, y - 4.5, z - 1.4], [x + 4.5, y + 4.5, z]),
    box([x - 6, y - 6, z + b.pcb], [x + 6, y + 6, z + b.flange[0]]),
    box([x - 5, y + 12.5, z + b.pcb], [x + 5, y + b.back, z + b.socket]),
    rodShell(2, [x, y], b.flangeR, b.flange[0] + z, b.flange[1] + z),
    rodShell(2, [x, y], b.capR, z + b.flange[1], z + b.cap),
  ];
}
const buttonPlug = (k: KitLayout): Shell[] => {
  const { x, y, z } = k.button!, b = BUTTON;
  return [box([x - 4.5, y + b.back, z + 1.8], [x + 4.5, y + b.back + b.plug, z + 6.3])];
};

export type Build = {
  /** How thick the screen is (mm). */
  thick?: number;
  /** Whether the pins of the microphone and the amplifier stick straight out of their boards, or run along them. */
  straight?: boolean;
};

const PLUGS = 14 + PLUG.bend;

/** The parts of this design, with everything that is plugged into them on the table. */
export function kitThings(k: KitLayout, pins: PinAssignment[], { thick = SCREEN.thick, straight = false }: Build = {}): Thing[] {
  const out: Thing[] = [thing(KIT_BOARD, "board", "part", board(k))];
  const socket = socketsFor(pins.filter((p) => p.partId !== "servo-sg90").map((p) => p.boardPin)).filter((s): s is Socket => s !== null);
  const plugs = socket.map((s) => {
    const [x, y, z] = socketAt(k, s);
    return box([x - PLUG.w / 2, y - PLUG.w / 2 + 0.03, z + PLUG.from], [x + PLUG.w / 2, y + PLUG.w / 2 - 0.03, z + PLUG.from + PLUGS]);
  });
  if (plugs.length) out.push(thing("plugs", "plugs on the board", "plug", plugs));
  if (k.screen) out.push(thing(KIT_SCREEN, "screen", "part", screen(k, thick)), thing("screen-plug", "screen's plug", "plug", screenPlug(k, thick)));
  if (k.button) out.push(thing(KIT_BUTTON, "button", "part", button(k)), thing("button-plug", "button's plug", "plug", buttonPlug(k)));
  if (k.speaker) out.push(thing("speaker-28mm", "speaker", "part", [rodIn(k.speaker, "n", [0, 0, SPEAKER.r], SPEAKER.r, 0, 2.6), rodIn(k.speaker, "n", [0, 0, SPEAKER.r], 11, 2.6, SPEAKER.h)]));
  if (k.buzzer) {
    const f = k.buzzer;
    out.push(thing(KIT_BUZZER, "buzzer", "part", [rodIn(f, "n", [0, 0, BUZZER.r], BUZZER.r, 0, BUZZER.h)]), thing("buzzer-plug", "buzzer's plugs", "plug", [-2.5, 2.5].map((a) => inFrame(f, [a - 1.3, BUZZER.h + 1, BUZZER.r - 1.3], [a + 1.3, BUZZER.h + 1 + 14 + PLUG.bend, BUZZER.r + 1.3]))));
  }
  if (k.mic) {
    const f = k.mic, c = MIC.r, n = MIC.t / 2;
    out.push(
      thing("mic-inmp441", "microphone", "part", [rodIn(f, "n", [0, 0, c], c, -0.8, 0.8), rodIn(f, "n", [0, 0, c], 5, -n, n)]),
      // Its pins are in two rows of three; the board is put in with them towards the room.
      thing("mic-plug", "microphone's plugs", "plug", [-3.75, 3.75].map((a) => inFrame(f, [a - 1.3, n, c - 3.85], [a + 1.3, n + 2.5 + PLUGS, c + 3.85]))),
    );
  }
  if (k.amp) {
    const f = k.amp, w = AMP.w / 2, h = AMP.h;
    out.push(
      thing("amp-max98357a", "amplifier", "part", [inFrame(f, [-w, -0.8, 0], [w, 0.8, h]), inFrame(f, [-w + 2.5, 0.8, 1], [w - 2.5, AMP.t / 2, h]), inFrame(f, [-5, 0.8, 0], [5, AMP.terminal, 8.5])]),
      // The speaker's wires come out of the terminal's end; the jumpers go on the other end, straight out or along the board.
      thing("amp-plug", "amplifier's plugs", "plug", [straight ? inFrame(f, [-8.9, 0.8, h - 2.8], [8.9, 0.8 + 2.5 + PLUGS, h - 0.2]) : inFrame(f, [-8.9, 0.8, h - 0.5], [8.9, 3.4, h + 2.5 + PLUGS]), inFrame(f, [-4, 1.5, -7], [4, 6, 0])]),
    );
  }
  return out;
}

/** How each pin of a part is found on the assembled bot, for the wires: where its plug starts. */
export { ROWS };
