/**
 * The printed pieces of a bot made from the current parts (./layout.ts has every number). Needs the CAD (initCad).
 *
 * How each prints, without supports: the heads and the bodies under them stand upright; the Pod's front shell lies on its
 * face; the back plate lies flat with the board's drawer standing on it; the neck lies on its back, everything on it
 * reaching up from there; the clamps and the Pod's button holder lie flat. Anything that starts in the air starts at 45°.
 */
import { drawRoundedRectangle, makeCylinder, type Shape3D } from "replicad";
import type { PieceName } from "@/model/ids";
import type { ProjectDoc, ShellParams } from "@/model/project";
import { getPart } from "@/catalog/parts";
import { bossPositions, edgeOf, POD, screenWindow, STYLES, W, C } from "../styles";
import type { AABB } from "../types";
import { buildFrame, POD_BULGE, POD_FRONT, recessCorner, SEAM, seam, skin, speakerGrille } from "../buildPod";
import { block, cylX, cylY, cylZ, FOOT_BEVEL, prism, softBlock } from "../solids";
import { AMP, ARMS, at, BOARD, boxIn, BUTTON, BUZZER, CLAMP, clampFrame, DRAWER, GROOVE, HOLDER, kitLayout, KIT_SCREEN, MIC, NECKED, neckScrews, SCREEN, SCREW_Z, SIDE_SCREWS, SPEAKER, STUB, TOWER, type Frame, type KitLayout } from "./layout";

const solid = (b: AABB) => block(b.min, b.max);
/** Screw holes: one the thread goes through, one it bites in. */
const HOLE = 1.2, PILOT = 0.9;
/** How wide each of the Pod's two runners is (mm). */
const RUNNER = 12;


type Kit = { k: KitLayout; p: ShellParams };

const poly = (f: Frame, along: "a" | "n", pts: [number, number][], lo: number, hi: number): Shape3D => {
  // The two local directions the outline is in, and the world axis it is drawn along.
  const world = pts.map(([v, u]) => (along === "a" ? at(f, 0, v, u) : at(f, v, 0, u)));
  const dir = along === "a" ? f.a : f.n;
  const axis = dir.findIndex((v) => v !== 0) as 0 | 1 | 2;
  const [p, q] = [lo, hi].map((t) => (along === "a" ? at(f, t, 0, 0) : at(f, 0, t, 0))[axis]);
  return prism(axis, world.map((w) => w.filter((_, i) => i !== axis) as [number, number]), Math.min(p, q), Math.max(p, q));
};

/** A pocket for something round lying flat against a wall: open where the print grows to, a lip round its lower half. */
function pocket(f: Frame, r: number, h: number, standing: boolean): Shape3D[] {
  const deep = h + 0.4, lip = 1.8, side = r + 0.3, out = side + 2, high = Math.min(10, r * 1.25), over = 2.2;
  let s: Shape3D = solid(boxIn(f, [-out, -4, -1.5], [out, deep + lip, high]));
  if (!standing) s = s.fuse(poly(f, "a", [[-4, -1.4], [deep + lip, -1.4], [-4, -1.4 - deep - lip - 4]], -out, out)) as Shape3D;
  s = s.cut(solid(boxIn(f, [-side, 0, 0], [side, deep, high + 1]))).cut(solid(boxIn(f, [-(r - over), deep - 0.1, over], [r - over, deep + lip + 1, high + 1]))) as Shape3D;
  return [s];
}

/** Two rails with a groove each, for a small board standing on its edge between them. */
function fork(f: Frame, w: number, t: number, grip: number, high: number, base: number, sill: boolean): Shape3D {
  const gi = w / 2 + GROOVE.side, go = gi + GROOVE.wall, gn = t / 2 + GROOVE.air, no = gn + 1.8;
  let s: Shape3D | null = null;
  for (const side of [-1, 1]) {
    let rail: Shape3D = solid(boxIn(f, [side * (gi - grip), -no, -base], [side * go, no, high]));
    rail = rail.cut(solid(boxIn(f, [side * (gi - grip - 1), -gn, 0], [side * gi, gn, high + 1]))) as Shape3D;
    s = s ? (s.fuse(rail) as Shape3D) : rail;
  }
  if (sill) s = s!.fuse(solid(boxIn(f, [-gi, -no, -base], [gi, no, 0]))) as Shape3D;
  return s!;
}

/** The holders for the speaker, the buzzer and the microphone, inside the body. */
function holders({ k }: Kit): Shape3D[] {
  const out: Shape3D[] = [];
  if (k.speaker) out.push(...pocket(k.speaker, SPEAKER.r, SPEAKER.h, k.head));
  if (k.buzzer) out.push(...pocket(k.buzzer, BUZZER.r, BUZZER.h, k.head));
  if (k.mic) {
    if (k.head) out.push(fork(k.mic, 2 * MIC.r, MIC.t, 1.4, 9, 2.9, true));
    else {
      // Out from the wall, sloped where the print starts it.
      const f = k.mic, no = MIC.t / 2 + GROOVE.air + 1.8, go = MIC.r + GROOVE.side + GROOVE.wall, wall = -go - 3;
      out.push(fork(f, 2 * MIC.r, MIC.t, 1.4, 9, 2, true));
      out.push(poly(f, "n", [[wall, 9], [-go + 0.5, 9], [-go + 0.5, -2.1], [wall, -2.1]], -no, no));
      out.push(poly(f, "n", [[wall, -2], [go, -2], [wall, -2 - (go - wall)]], -no, no));
    }
  }
  return out;
}

/** The holes the sound goes through, right through the walls. */
function soundHoles({ k }: Kit): Shape3D[] {
  const out: Shape3D[] = [];
  const far = k.hw + POD_BULGE + 2, near = k.hw - W - 1.5;
  if (k.speaker) {
    const c = at(k.speaker, 0, 0, SPEAKER.r);
    out.push(speakerGrille(near, far, c[1], c[2]));
  }
  if (k.buzzer) {
    const c = at(k.buzzer, 0, 0, BUZZER.r);
    for (const du of [-3.5, 0, 3.5]) for (const dz of [-3.5, 0, 3.5]) out.push(cylX(1.25, -far, -near, c[1] + du, c[2] + dz));
  }
  if (k.mic) {
    const c = at(k.mic, 0, 0, MIC.r);
    out.push(cylX(2.4, -far, -(k.hw - W - GROOVE.wall - 1.5), c[1], c[2]));
  }
  return out;
}

/** Screw posts for the back plate: as in every body before (bossPositions), ribs to the walls or the floor and roof. */
function backPosts(body: Shape3D, outer: Shape3D, { k, p }: Kit): Shape3D {
  const hd = k.hd, lift = k.head ? 0 : POD.foot;
  for (const [x, z0] of bossPositions(p, false)) {
    const z = z0 + lift;
    // Each rib grows out of its wall at 45° as the print goes up: nothing starts in the air.
    const side = Math.sign(x), low = z < k.top - p.height / 2, y0 = hd - W - 8, y1 = hd - W;
    // Towards the wall it hangs on (the Pod: its floor or its roof).
    const out = low ? -1 : 1, wall = low ? lift + W : k.top - W, far = Math.abs(wall - z);
    const rib = k.head
      ? prism(1, [[side * k.hw, z + 2.45], [x, z + 2.45], [x, z - 2.5], [side * k.hw, low ? z - 2.5 : z - 2.5 - (k.hw - Math.abs(x))]], y0, y1)
      : prism(0, [[y1, z - out * 2.5], [y0, z - out * 2.5], [y0 - far - 3.5, wall - out], [y0 - far - 3.5, wall + out * 3.5], [y1, wall + out * 3.5]], x - 2.5, x + 2.5);
    body = body.fuse(rib.intersect(outer) as Shape3D).fuse(cylY(2.5, hd - W - 8, hd - W, x, z)).cut(cylY(PILOT, hd - W - 8.5, hd - W + 0.1, x, z)) as Shape3D;
  }
  return body;
}

/** The low body under a head. */
function buildBody(kit: Kit): Shape3D {
  const { k, p } = kit;
  const { hw, hd, top: H } = k;
  const e = edgeOf(p);
  const outer = softBlock(p.width, p.depth, H, p.cornerRadius, e, 0, e ? FOOT_BEVEL : 0);
  let body = outer.cut(softBlock(p.width - 2 * W, p.depth - 2 * W, H - 2 * W, p.cornerRadius - W, e - W, W)).cut(block([-hw - 1, hd - W, -10], [hw + 1, hd + 1, H + 1])) as Shape3D;
  body = backPosts(body, outer, kit);
  // The bridge the neck is screwed to: two posts from the floor and an arch between them, over the board's plugs.
  const [b0, b1] = NECKED.bridgeY, [xi, xo] = NECKED.postX;
  const under = H - W - neckScrews(p).tab - 1, foot = under - NECKED.arch, over = H - W - 0.3, flat = xi - NECKED.arch, gap = NECKED.plugX + NECKED.open + 0.3;
  body = body.fuse(prism(1, [[-xo, W - 0.5], [-xi, W - 0.5], [-xi, foot], [-flat, under], [flat, under], [xi, foot], [xi, W - 0.5], [xo, W - 0.5], [xo, H - W + 0.5], [gap, H - W + 0.5], [gap, over], [-gap, over], [-gap, H - W + 0.5], [-xo, H - W + 0.5]], b0, b1)) as Shape3D;
  for (const s of [-1, 1]) body = body.cut(cylY(PILOT, b0 - 1, b1 + 1, s * NECKED.screwX, H - W - neckScrews(p).down)) as Shape3D;
  const o = NECKED.plugX + NECKED.open;
  body = body.cut(block([-o, -NECKED.deep + 0.1, over], [o, NECKED.deep + NECKED.open, H + 1])) as Shape3D;
  for (const h of holders(kit)) body = body.fuse(h.intersect(outer) as Shape3D) as Shape3D;
  for (const h of soundHoles(kit)) body = body.cut(h) as Shape3D;
  return body;
}

/** The head: an empty shell. The neck brings the screen and the button in from below. */
function buildHead({ k, p }: Kit): Shape3D {
  const { hw, hd } = k;
  const [z0, z1] = k.headZ;
  const e = edgeOf(p);
  let head = softBlock(p.width, p.depth, p.headHeight, p.cornerRadius, e, z0, e ? FOOT_BEVEL : 0).cut(softBlock(p.width - 2 * W, p.depth - 2 * W, p.headHeight - W + 2, p.cornerRadius - W, e - W, z0 - 2)) as Shape3D;
  for (const s of [-1, 1]) for (const y of SIDE_SCREWS) head = head.cut(s < 0 ? cylX(HOLE, -hw - 1, -hw + W + 1, y, z0 + SCREW_Z.neckTab) : cylX(HOLE, hw - W - 1, hw + 1, y, z0 + SCREW_Z.neckTab)) as Shape3D;
  if (k.screen) {
    const win = screenWindow(k.styleId, p, getPart(KIT_SCREEN));
    head = head
      .cut(drawRoundedRectangle(win.recessW, win.recessH, recessCorner(p, win)).sketchOnPlane("XZ", 0).extrude(2).translate(win.cx, -hd + 1, win.cz) as Shape3D)
      .cut(block([win.cx - win.w / 2, -hd - 1, win.cz - win.h / 2], [win.cx + win.w / 2, -hd + W + 1, win.cz + win.h / 2])) as Shape3D;
  }
  if (k.button) head = head.cut(cylZ(STUB.hole, z1 - W - 1, z1 + 1, k.button.x, k.button.y)) as Shape3D;
  if (STYLES[k.styleId].antennas)
    for (const s of [-1, 1]) head = head.fuse(makeCylinder(1.5, 25, [s * 6, 0, z1 - 1], [s * Math.sin((25 * Math.PI) / 180), 0, Math.cos((25 * Math.PI) / 180)])) as Shape3D;
  return head;
}

/** The neck: a beam with a tab at each end for the head, the block down to the body, arms behind the screen, a tower under the button. */
function buildNeck({ k, p }: Kit): Shape3D {
  const [z0] = k.headZ, H = k.top, xi = k.hw - W - C, yb = NECKED.deep;
  let neck = block([-xi, -yb, z0], [xi, yb, z0 + 4])
    .fuse(block([-xi, -yb, z0], [-xi + 7, yb, z0 + 12]))
    .fuse(block([xi - 7, -yb, z0], [xi, yb, z0 + 12]))
    .fuse(block([-NECKED.half, -yb, H], [NECKED.half, yb, z0 + 1]))
    .fuse(block([-NECKED.plugX, -yb + 0.5, H - W], [NECKED.plugX, yb, H + 1]))
    .fuse(block([-NECKED.plugX, NECKED.tabY[0], H - W - neckScrews(p).tab], [NECKED.plugX, yb, H - W + 1])) as Shape3D;
  const ch = NECKED.channel;
  neck = neck.cut(block([-ch.x, ch.y[0], H - W - 1], [ch.x, ch.y[1], z0 + 5])) as Shape3D;
  for (const s of [-1, 1]) {
    neck = neck.cut(cylY(HOLE, NECKED.tabY[0] - 1, yb + 1, s * NECKED.screwX, H - W - neckScrews(p).down)) as Shape3D;
    for (const y of SIDE_SCREWS) neck = neck.cut(s < 0 ? cylX(PILOT, -xi - 1, -xi + 8, y, z0 + SCREW_Z.neckTab) : cylX(PILOT, xi - 8, xi + 1, y, z0 + SCREW_Z.neckTab)) as Shape3D;
  }
  const { screen: sc, button: b } = k;
  const upTo = b ? b.z - 1 : sc ? sc.z + ARMS.z[1] : z0 + 4;
  for (const s of [-1, 1]) {
    if (sc || b) neck = neck.fuse(block([Math.min(s * ARMS.post[0], s * ARMS.post[1]), ARMS.postY, z0 + 1], [Math.max(s * ARMS.post[0], s * ARMS.post[1]), yb, upTo])) as Shape3D;
    if (!sc) continue;
    const X = (v: number) => sc.x + s * v;
    const bar = (a: number, c: number, y: number, za: number, zb: number) => {
      neck = neck.fuse(block([Math.min(a, c), y, Math.min(za, zb)], [Math.max(a, c), yb, Math.max(za, zb)])) as Shape3D;
    };
    for (const t of [-1, 1]) {
      const [za, zb] = [sc.z + t * ARMS.z[0], sc.z + t * ARMS.z[1]];
      // The arm behind the board, the stop at its end, and the stop over (or under) its edge.
      bar(s * ARMS.post[0], X(ARMS.out), sc.back, za, zb);
      bar(X(SCREEN.w / 2 + ARMS.nubGap), X(ARMS.out), sc.back - ARMS.nub, za, zb);
      const e0 = sc.z + t * (SCREEN.h / 2 + ARMS.nubGap), e1 = e0 + t * ARMS.nubThick;
      bar(X(ARMS.top[0]), X(ARMS.top[0] + 2.5), sc.back, za, e1);
      bar(X(ARMS.top[0]), X(ARMS.top[1]), sc.back - ARMS.nub, e0, e1);
    }
  }
  if (b) neck = neck.fuse(tower(b, yb)).cut(towerHoles(b)) as Shape3D;
  return neck;
}

/** The plate under the button's board, dished under the board's solder, with a block its two screws bite in. */
function tower(b: { x: number; y: number; z: number }, yb: number): Shape3D {
  const y0 = b.y - BUTTON.front;
  return block([-TOWER.half, y0, b.z - TOWER.plate], [TOWER.half, yb, b.z])
    .fuse(block([-TOWER.half, b.y + BUTTON.holeY - 3, b.z - TOWER.block - 1], [TOWER.half, yb, b.z]))
    .cut(block([-TOWER.half - 1, y0 + 2.5, b.z - TOWER.dip], [TOWER.half + 1, b.y + BUTTON.holeY - 3.2, b.z + 1])) as Shape3D;
}
const towerHoles = (b: { x: number; y: number; z: number }): Shape3D => {
  const hole = (s: number) => cylZ(PILOT, b.z - TOWER.block - 2, b.z + 1, b.x + s * BUTTON.holeX, b.y + BUTTON.holeY);
  return hole(-1).fuse(hole(1)) as Shape3D;
};

/** The back plate, with the drawer the board lies on. */
function buildBack({ k, p }: Kit): Shape3D {
  const { hd, floor: F, plate: P, boardZ: zb } = k;
  const e = edgeOf(p);
  const slice = block([-p.width, hd - W, -10], [p.width, hd + 1, 300]);
  let back = (k.head ? softBlock(p.width, p.depth, p.height, p.cornerRadius, e, 0, e ? FOOT_BEVEL : 0) : skin(p, 0)).intersect(slice) as Shape3D;
  const lift = k.head ? 0 : POD.foot;
  for (const [x, z] of bossPositions(p, false)) back = back.cut(cylY(HOLE, hd - W - 1, hd + 1, x, z + lift)) as Shape3D;
  const D = DRAWER, y0 = k.boardY[0], front = y0 - CLAMP.off - D.boss, bossIn = y0 - CLAMP.off + D.boss;
  const z0 = F + D.gap, z1 = z0 + D.thick, face = zb + BOARD.pcb, end = P + 0.5;
  const outer = D.bossX + D.boss;
  // The floor of the drawer, wider at its end, where the clamp is screwed on.
  back = back.fuse(prism(2, [[-D.wallOut, end], [-D.wallOut, bossIn + outer - D.wallOut], [-outer, bossIn], [-outer, front], [outer, front], [outer, bossIn], [D.wallOut, bossIn + outer - D.wallOut], [D.wallOut, end]], z0, z1)) as Shape3D;
  for (const s of [-1, 1]) {
    const X = (a: number, b: number) => [Math.min(s * a, s * b), Math.max(s * a, s * b)] as const;
    // A wall beside the board, growing into the post for the clamp's screw.
    const wall: [number, number][] = [[s * D.wallIn, end], [s * D.wallOut, end], [s * D.wallOut, bossIn + outer - D.wallOut], [s * outer, bossIn], [s * outer, front], [s * D.wallIn, front]];
    back = back.fuse(prism(2, wall, z0, face - 0.1)) as Shape3D;
    // The rest of the post, in front of the board's end.
    const [p0, p1] = X(D.bossX - D.boss, D.wallIn + 0.1);
    back = back.fuse(block([p0, front, z0], [p1, y0 - 3, face - 0.1])) as Shape3D;
    // Under the board's corners at the USB end, and the lip over them.
    const [c0, c1] = X(9.6, D.wallIn + 0.1);
    back = back.fuse(block([c0, k.boardY[1] - D.lip - 1, z0], [c1, end, zb])) as Shape3D;
    const [l0, l1] = X(6, D.wallOut);
    back = back.fuse(block([l0, k.boardY[1] - D.lip, face + 0.25], [l1, end, face + 2.5])).fuse(block([X(D.wallIn, D.wallOut)[0], k.boardY[1] - D.lip, face - 0.2], [X(D.wallIn, D.wallOut)[1], end, face + 2.5])) as Shape3D;
    // Under the corners at the other end, sloped where the print starts it.
    const t = y0 + 1.6, rise = zb - 1.7 - z1;
    back = back.fuse(prism(0, [[y0 - 0.2, z1 - 0.5], [t + rise + 0.5, z1 - 0.5], [t, zb - 1.7], [t, zb], [y0 - 0.2, zb]], c0, c1)) as Shape3D;
    back = back.cut(cylZ(PILOT, z1 - 0.2, face + 1, s * D.bossX, y0 - CLAMP.off)) as Shape3D;
  }
  if (k.amp) back = back.fuse(fork(k.amp, AMP.w, AMP.t, 3, 13, AMP.base + 0.5, false)) as Shape3D;
  const zu = zb - BOARD.usbMid;
  // The cable's plug is thicker than the port: it goes through the plate and, up to the port, into the drawer's floor.
  return back
    .cut(block([-D.usbW / 2, hd - W - 0.01, zu - D.usbH / 2], [D.usbW / 2, hd + 1, zu + D.usbH / 2]))
    .cut(block([-D.usbW / 2, k.boardY[1] + 0.5, zu - 3.7], [D.usbW / 2, hd - W, zu + D.usbH / 2])) as Shape3D;
}

function buildClamp(f: Frame): Shape3D {
  const c = CLAMP;
  let s: Shape3D = solid(boxIn(f, [-c.half, -c.over, 0], [c.half, c.off + c.front, c.thick])).fuse(solid(boxIn(f, [-c.lipX, c.lipGap, -c.lipDeep], [c.lipX, c.lipGap + c.lipThick, 0.1]))) as Shape3D;
  for (const x of [-c.x, c.x]) {
    const [q, r] = [at(f, x, c.off, -1), at(f, x, c.off, c.thick + 1)];
    s = s.cut(f.u[2] ? cylZ(HOLE, q[2], r[2], q[0], q[1]) : cylY(HOLE, q[1], r[1], q[0], q[2])) as Shape3D;
  }
  return s;
}

function buildHolder({ k }: Kit): Shape3D {
  const b = k.button!, h = HOLDER, t = TOWER;
  let s = block([-h.half, b.y - BUTTON.front, b.z - t.plate], [h.half, b.y + h.earY[1], b.z])
    .fuse(block([-h.half, b.y + BUTTON.holeY - 3, b.z - t.block], [h.half, b.y + h.earY[1], b.z]))
    .fuse(block([-h.ear, b.y + h.earY[0], b.z - h.earDown], [h.ear, b.y + h.earY[1], b.z]))
    .cut(block([-h.half - 1, b.y - BUTTON.front + 2.5, b.z - t.dip], [h.half + 1, b.y + BUTTON.holeY - 3.2, b.z + 1]))
    .cut(towerHoles(b)) as Shape3D;
  for (const x of [-h.screwX, h.screwX]) s = s.cut(cylY(HOLE, b.y + h.earY[0] - 1, b.y + h.earY[1] + 1, x, b.z - h.screwDown)) as Shape3D;
  return s;
}

/** The Pod's front shell. */
function buildPod(kit: Kit): Shape3D {
  const { k, p } = kit;
  const { hw, hd, top } = k;
  const f = POD.foot;
  const outer = skin(p, 0);
  // The grooves first, while the block is solid: every cut takes longer the more faces it has to go through.
  let body = outer
    .cut(seam(p, outer, -hd + SEAM.fromFront))
    .cut(seam(p, outer, hd - W - SEAM.w))
    .cut(skin(p, W).intersect(block([-p.width, -hd + POD_FRONT, -10], [p.width, hd + 1, 300])) as Shape3D)
    .cut(block([-p.width, hd - W, -10], [p.width, hd + 1, 300])) as Shape3D;
  // Two runners from front to back: on two round feet in the middle it tipped over at a touch. Their front end leans at 45°, so they print without supports.
  const runOut = Math.max(20, hw - Math.max(p.cornerRadius, W) - 4), runFrom = -hd + edgeOf(p) + 0.5;
  for (const s of [-1, 1]) {
    const x = [s * runOut, s * (runOut - RUNNER)].sort((a, b) => a - b);
    body = body.fuse(prism(0, [[runFrom, f + 0.4], [runFrom + f + 0.4, 0], [hd - W - 1, 0], [hd - W - 1, f + 0.4]], x[0], x[1])) as Shape3D;
  }
  // The stub, wider inside for the cap's flange.
  body = body.fuse(cylZ(POD.stubD / 2, top - 2, top + STUB.h, 0, 0)) as Shape3D;
  if (k.button) body = body.cut(cylZ(STUB.bore, top - W - 3, top + STUB.h - STUB.lid, 0, 0)).cut(cylZ(STUB.wide, top - W - 3, top + STUB.wideTo, 0, 0)).cut(cylZ(STUB.hole, top + STUB.h - STUB.lid - 0.1, top + STUB.h + 1, 0, 0)) as Shape3D;
  body = backPosts(body, outer, kit);
  if (k.button) {
    const b = k.button, h = HOLDER, low = b.z - h.ribDown;
    for (const s of [-1, 1]) {
      const [x0, x1] = [Math.min(s * h.rib[0], s * h.rib[1]), Math.max(s * h.rib[0], s * h.rib[1])];
      const y0 = b.y + h.ribY[0], y1 = b.y + h.ribY[1];
      body = body.fuse(prism(0, [[y0, low], [y1, low], [y1, top + 1], [y0 - (top + 1 - low), top + 1]], x0, x1).intersect(outer) as Shape3D).cut(cylY(PILOT, y1 - 7, y1 + 1, s * h.screwX, b.z - h.screwDown)) as Shape3D;
    }
  }
  for (const h of holders(kit)) body = body.fuse(h.intersect(outer) as Shape3D) as Shape3D;
  for (const h of soundHoles(kit)) body = body.cut(h) as Shape3D;
  // The front is still whole here, so its outline is the only edge on it. ("XZ" faces -Y: hd along it is y = -hd.)
  if (edgeOf(p)) body = body.chamfer(edgeOf(p), (x) => x.inPlane("XZ", hd)) as Shape3D;
  if (k.screen) {
    const win = screenWindow("pod", p, getPart(KIT_SCREEN));
    body = body.cut(drawRoundedRectangle(win.recessW, win.recessH, recessCorner(p, win)).sketchOnPlane("XZ", [win.cx, -hd + POD.lip, win.cz]).extrude(POD.lip + 1) as Shape3D) as Shape3D;
    body = body.cut(drawRoundedRectangle(win.w, win.h, 1.5).sketchOnPlane("XZ", [win.cx, -hd + POD_FRONT + 1, win.cz]).extrude(POD_FRONT + 2) as Shape3D) as Shape3D;
    for (const m of podScreenMount(k)) body = body.fuse(m) as Shape3D;
    const c = clampFrame(k, "screen");
    for (const x of [-CLAMP.x, CLAMP.x]) {
      const q = at(c, x, CLAMP.off, 0);
      body = body.cut(cylY(PILOT, -hd + POD_FRONT - 0.3, q[1] + 1, q[0], q[2])) as Shape3D;
    }
  }
  const lx = -hw + 14, lz = f + 12;
  const ring = cylY(POD.logo / 2, -hd - 1, -hd + POD.logoDepth, lx, lz).cut(cylY(POD.logo / 2 - 1.2, -hd - 2, -hd + 1, lx, lz)) as Shape3D;
  return body.cut(ring).cut(cylY(0.8, -hd - 1, -hd + POD.logoDepth, lx, lz)) as Shape3D;
}

/** Round the Pod's screen: a channel for its lower edge, a wall at each side, two posts over it for the clamp. */
function podScreenMount(k: KitLayout): Shape3D[] {
  const s = k.screen!, y = s.front, zb = s.z - SCREEN.h / 2, zt = s.z + SCREEN.h / 2, deep = SCREEN.thickMax + 0.2;
  const lip = 2, g = 0.3, half = 26;
  const out: Shape3D[] = [prism(0, [[y - 0.5, zb - g - 3], [y + deep + 3.8, zb - g - 3], [y + deep + 3.8, zb + lip], [y + deep + lip + g, zb + lip], [y + deep, zb - g], [y - 0.5, zb - g]], s.x - half, s.x + half)];
  for (const side of [-1, 1]) {
    const [a, b] = [s.x + side * (SCREEN.w / 2 + C), s.x + side * (SCREEN.w / 2 + C + 2)];
    let wall: Shape3D = block([Math.min(a, b), y - 0.5, zb], [Math.max(a, b), y + deep, zt]);
    // The cable leaves the socket over this wall.
    if (side > 0) wall = wall.cut(block([a - 1, y + 2.5, s.z - 13], [b + 1, y + deep + 1, s.z + 13])) as Shape3D;
    out.push(wall);
    const x = s.x + side * CLAMP.x, z = zt + CLAMP.off, r = DRAWER.boss;
    out.push(block([x - r, y - 0.5, z - r], [x + r, y + SCREEN.thickMax - 0.1, z + r]));
  }
  return out;
}

/** Every piece this design can have, with the function that makes it. */
export function kitMakers(project: ProjectDoc): Partial<Record<PieceName, () => Shape3D>> {
  const p = project.shell.params;
  const k = kitLayout(project.shell.styleId, project.parts, p);
  const kit: Kit = { k, p };
  return {
    body: () => (k.head ? buildBody(kit) : buildPod(kit)),
    head: () => buildHead(kit),
    neck: () => buildNeck(kit),
    back: () => buildBack(kit),
    frame: () => buildFrame(project),
    "board-clamp": () => buildClamp(clampFrame(k, "board")),
    "screen-clamp": () => buildClamp(clampFrame(k, "screen")),
    "button-holder": () => buildHolder(kit),
  };
}
