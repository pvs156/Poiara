/** The fit-test pieces as files: how each lies on the bed, and what to try in it. Pure (the CAD is src/geometry/coupons.ts). */
import type { BuiltCoupon, CouponId } from "@/geometry/coupons";
import { STYLES } from "@/geometry/styles";
import type { StyleId } from "@/model/ids";
import { TURNS, orient, turnFor, type Turn } from "./orient";
import { writeStl } from "./stl";

/** The way the piece it is cut from prints, so it comes out with the same tolerances. The cradle stands on its roof: the only flat side it has. */
function couponTurn(styleId: StyleId, id: CouponId): Turn {
  if (id === "servo-cradle") return TURNS.topDown;
  if (id === "hinge-pin") return TURNS.capDown;
  return STYLES[styleId].nods ? TURNS.upright : TURNS.frontDown;
}

export function couponFiles(styleId: StyleId, coupons: BuiltCoupon[], kit = false): { name: string; data: Uint8Array }[] {
  return coupons.map((c) => ({ name: `${c.id}.stl`, data: writeStl(orient(c.positions, kit ? turnFor(styleId, c.from, true) : couponTurn(styleId, c.id)).positions, `fit test ${c.id}`) }));
}

const TRY: Record<CouponId, string> = {
  "screen-mount": "stand your screen on the ledge, between the side rails and against the front. It should slide in without force and not rattle, with the picture area lined up with the window.",
  "board-corner": "slide the USB end of your board in between the two rails, then turn one of your screws into the round post. The screw should bite without splitting it.",
  "servo-cradle": "slide your servo in from the open side. It should go all the way and sit still.",
  "neck-piece": "this is the real one: keep it if everything fits. Lay the screen against its arms, with the four brass posts round them, and screw the button on its tower. The screen should lie flat between the stops, with less than a millimetre of play.",
  "board-end": "lay the far end of your board on it, pins up, put board-clamp over it and turn two of your screws in. They should bite without splitting it, and the board should not move.",
  "board-clamp": "the real one, for the piece above: keep it.",
  "screen-clamp": "the real one, for the top edge of the screen: keep it.",
  "button-holder": "the real one: turn it so the wide shallow dish faces up (it was down in the printer), lay the button's board over the dish and screw it on. Keep it if the board sits flat.",
  "hinge-pin": "push it through the hole in the servo piece's small post. It should turn freely.",
};

/** The Pod's slices print face down, so the post for the board's end sticks out sideways, off the bed. */
const support = (styleId: StyleId, id: CouponId): string =>
  id === "board-corner" && !STYLES[styleId].nods ? " Turn supports on for this one: the block that carries the end of the board starts in the air." : "";

/** The same places in the bodies for the current parts. */
const TRY_KIT: Partial<Record<CouponId, string>> = {
  "board-end": "lay the far end of your board on it, pins up. Put board-clamp over it, its raised bar down and just outside the board's end, the two holes further out, and turn two of your screws in. They should bite without splitting it, and the board should not move.",
  "screen-mount": "lay your screen in, glass down, its top edge a little high, and slide it under the lip. Then screw screen-clamp over its top edge, its raised bar down and just outside the edge, the two holes further out. The picture area should line up with the window.",
  "board-corner": "with your board's pins up, push its USB end under the lip. The port should show in the opening, and a USB-C cable should go in straight.",
};

/** One line a piece: the file, what should happen, and whether it needs supports. `kit`: for the current parts. */
export const couponLines = (styleId: StyleId, ids: CouponId[], folder = "", kit = false): string =>
  ids.map((id) => `- ${folder}${id}.stl: ${(kit && TRY_KIT[id]) || TRY[id]}${kit ? "" : support(styleId, id)}`).join("\n");

/** FIT-TEST.txt, beside the files when they are downloaded on their own. */
export function couponGuide(styleId: StyleId, ids: CouponId[], kit = false): string {
  return `Poiara fit-test pieces
======================

These are small slices cut from your own bot (${STYLES[styleId].name}). Print them before the full shell, with the
same filament and settings, and try your parts in them. The files are already turned the way they print.

${couponLines(styleId, ids, "", kit)}

If something is too tight or too loose, measure your part with calipers. Parts from different sellers can differ by
a millimetre. A tight fit all round usually means the printer lays down a little too much plastic: check its flow first.
If you change your bot in Poiara, download these again: they only match the design they were cut from.
`;
}
