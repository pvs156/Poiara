/** The wires of a bot made from the current parts, while they are pushed on: how far each has to reach, and the pins a hand has to get to. Pure. */
import type { PartId } from "@/model/ids";
import type { PinAssignment } from "@/model/project";
import { socketsFor, type Socket } from "@/catalog/boardPins";
import { HAND, SPARE, type Plug, type Wire } from "../assembly/check";
import type { Vec3 } from "../types";
import { AMP, at, BUTTON, KIT_BOARD, KIT_BUTTON, KIT_BUZZER, KIT_SCREEN, SCREEN, SPEAKER, type KitLayout } from "./layout";
import { socketAt } from "./things";

/**
 * The wires are pushed on from the board's inner end to its USB end, and the back plate is slid in a little as it goes: the
 * pin being wired is always this far behind the body (mm), enough for two fingers.
 */
export const WIRING_GAP = HAND.r + 0.6;
/** The wires that come with the screen and the button's cable, and the jumper wires (mm). */
export const CABLE = 200;

/** Where a part's wires start, at rest, roughly: the middle of its pins. */
function wiredAt(k: KitLayout, id: PartId): { at: Vec3; via: Vec3[] } | null {
  const down: Vec3[] = k.head ? [[0, -3, k.headZ[0] + 4], [0, -3, k.top - 14]] : [];
  switch (id) {
    case KIT_SCREEN: return k.screen && { at: [k.screen.x + SCREEN.socketX[1], k.screen.back + 4, k.screen.z], via: down };
    case KIT_BUTTON: return k.button && { at: [k.button.x, k.button.y + BUTTON.back, k.button.z + 4], via: down };
    case KIT_BUZZER: return k.buzzer && { at: at(k.buzzer, 0, 10, 6), via: [] };
    case "mic-inmp441": return k.mic && { at: at(k.mic, 0, 4, 7), via: [] };
    case "amp-max98357a": return k.amp && { at: at(k.amp, 0, 2, 19), via: [] };
    default: return null;
  }
}

/**
 * The parts in the order their wires are pushed on. The amplifier first, on the table. Then the ones with slack in their
 * jumper wires, and last the screen and the button together: their cables just reach, so the back plate may only move
 * closer while they are on. Within a turn: from the board's inner end to its USB end.
 */
const TURNS: PartId[][] = [["amp-max98357a"], ["mic-inmp441"], [KIT_BUZZER], [KIT_SCREEN, KIT_BUTTON]];
export type WireTurn = { parts: PartId[]; pins: { pin: PinAssignment; socket: Socket | null }[] };
export function wireTurns(pins: PinAssignment[]): WireTurn[] {
  // A nodding bot is a preview (src/catalog/nodding.ts): it is built without its motor.
  const wired = pins.filter((x) => x.partId !== "servo-sg90");
  const sockets = socketsFor(wired.map((x) => x.boardPin));
  const all = wired.map((pin, i) => ({ pin, socket: sockets[i] }));
  return TURNS.map((parts) => ({ parts: parts.filter((id) => wired.some((x) => x.partId === id)), pins: all.filter((x) => parts.includes(x.pin.partId)).sort((a, b) => (b.socket?.n ?? -1) - (a.socket?.n ?? -1)) })).filter((t) => t.pins.length);
}

export function kitWires(k: KitLayout, pins: PinAssignment[], loose = CABLE): { plugs: Plug[]; wires: Wire[] } {
  const plugs: Plug[] = [], wires: Wire[] = [];
  for (const { pin: x, socket: s } of wireTurns(pins).flatMap((t) => t.pins)) {
    const from = wiredAt(k, x.partId);
    if (!s || !from) continue;
    const pin = socketAt(k, s);
    const pose: Vec3 = [0, Math.max(0, k.hd + WIRING_GAP - pin[1]), 0];
    plugs.push({ step: "wires", name: `${x.partPin} (${x.boardPin})`, on: KIT_BOARD, at: pin, out: [0, 0, 1], pose, from: "body" });
    // The wires that are on already come along when the plate is held further away for this one.
    for (const w of wires) if (w.pose[1] < pose[1] && w.from.on !== "amp-max98357a") w.pose = pose;
    // The amplifier rides on the back plate, next to the board.
    if (x.partId === "amp-max98357a") {
      wires.push({ step: "wires", name: `${x.partId} ${x.partPin}`, from: { on: x.partId, at: from.at }, to: { on: KIT_BOARD, at: pin }, via: [], pose: [0, 0, 0], length: loose });
      continue;
    }
    const cable = x.partId === KIT_SCREEN || x.partId === KIT_BUTTON;
    wires.push({ step: "wires", name: `${x.partId} ${x.partPin}`, from: { on: x.partId, at: from.at }, to: { on: KIT_BOARD, at: pin }, via: from.via, pose, length: cable ? CABLE : loose });
  }
  // The speaker's own wires go to the amplifier before either is put in: the plate has to stand clear of the body with both on.
  if (k.speaker && k.amp) wires.push({ step: "wires", name: "speaker", from: { on: "speaker-28mm", at: at(k.speaker, 0, SPEAKER.h, SPEAKER.r) }, to: { on: "amp-max98357a", at: at(k.amp, 0, 5, 0) }, via: [], pose: [0, AMP.base + AMP.h + 24, 0], length: SPEAKER.wires });
  return { plugs, wires };
}

/** How far a wire has to go while it is pushed on (mm). */
export const reach = (w: Wire): number => {
  const way = [w.from.at, ...(w.via ?? []), w.to.at.map((v, i) => v + w.pose[i]) as Vec3];
  return way.slice(1).reduce((n, q, i) => n + Math.hypot(...q.map((v, j) => v - way[i][j])), 0);
};
/** How much too far the worst wire has to go (mm); 0 when every one reaches. */
export const tooFar = (k: KitLayout, pins: PinAssignment[]): number => Math.max(0, ...kitWires(k, pins).wires.map((w) => reach(w) - (w.length - SPARE)));
