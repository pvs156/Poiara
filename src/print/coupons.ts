/** The fit-test pieces as files: how each lies on the bed, and what to try in it. Pure (the CAD is src/geometry/coupons.ts). */
import type { BuiltCoupon, CouponId } from "@/geometry/coupons";
import { STYLES } from "@/geometry/styles";
import type { StyleId } from "@/model/ids";
import { TURNS, orient, type Turn } from "./orient";
import { writeStl } from "./stl";

/** The way the piece it is cut from prints, so it comes out with the same tolerances. The cradle stands on its roof: the only flat side it has. */
function couponTurn(styleId: StyleId, id: CouponId): Turn {
  if (id === "servo-cradle") return TURNS.topDown;
  if (id === "hinge-pin") return TURNS.capDown;
  return STYLES[styleId].nods ? TURNS.upright : TURNS.frontDown;
}

export function couponFiles(styleId: StyleId, coupons: BuiltCoupon[]): { name: string; data: Uint8Array }[] {
  return coupons.map((c) => ({ name: `${c.id}.stl`, data: writeStl(orient(c.positions, couponTurn(styleId, c.id)).positions, `fit test ${c.id}`) }));
}

const TRY: Record<CouponId, string> = {
  "screen-mount": "stand your screen on the ledge, between the side rails and against the front. It should slide in without force and not rattle, with the picture area lined up with the window.",
  "board-corner": "slide the USB end of your board in between the two rails, then turn one of your screws into the round post. The screw should bite without splitting it.",
  "servo-cradle": "slide your servo in from the open side. It should go all the way and sit still.",
  "hinge-pin": "push it through the hole in the servo piece's small post. It should turn freely.",
};

/** The Pod's slices print face down, so the post for the board's end sticks out sideways, off the bed. */
const support = (styleId: StyleId, id: CouponId): string =>
  id === "board-corner" && !STYLES[styleId].nods ? " Turn supports on for this one: the block that carries the end of the board starts in the air." : "";

/** One line a piece: the file, what should happen, and whether it needs supports. */
export const couponLines = (styleId: StyleId, ids: CouponId[], folder = ""): string =>
  ids.map((id) => `- ${folder}${id}.stl: ${TRY[id]}${support(styleId, id)}`).join("\n");

/** FIT-TEST.txt, beside the files when they are downloaded on their own. */
export function couponGuide(styleId: StyleId, ids: CouponId[]): string {
  return `Poiara fit-test pieces
======================

These are small slices cut from your own bot (${STYLES[styleId].name}). Print them before the full shell, with the
same filament and settings, and try your parts in them. The files are already turned the way they print.

${couponLines(styleId, ids)}

If something is too tight or too loose, measure your part with calipers. Parts from different sellers can differ by
a millimetre. A tight fit all round usually means the printer lays down a little too much plastic: check its flow first.
If you change your bot in Poiara, download these again: they only match the design they were cut from.
`;
}
