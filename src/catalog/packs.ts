/** What the owner knows about the catalogue's prices: how parts are packed and when prices were checked. Pure data. Owner: stream D1. */
import type { PartId } from "@/model/ids";

/**
 * How many pieces one pack holds, only where the part's catalogue name states a count: the 20 in
 * the jumper wires' name is their length in centimetres, and the parts list counts those by the pack already. A part listed here is priced per pack, so its catalogue
 * price must be the price of one whole pack: add the two together, from a real listing. Never guess either.
 */
export const PACK_SIZES: Partial<Record<PartId, number>> = { "button-adafruit-4431": 5 };

/**
 * Parts a shop sells by the pack or the bag, with no size known (an entry in PACK_SIZES replaces this). The builder's
 * own price for one is the price of a whole pack or bag, bought once.
 * - "pack": the parts list already counts packs, and the catalogue's price is far below what one costs. It is not
 *   counted: the line is unknown until the builder types a price.
 * - "bag": the parts list counts single pieces, and the catalogue's price is for one piece.
 */
export const SOLD_BY: Partial<Record<PartId, "pack" | "bag">> = { "screws-m2x8": "bag" };

/** The day the owner last compared the catalogue prices with a store (YYYY-MM-DD). Null: not yet, and every screen says so. */
export const PRICE_CHECKED_ON: string | null = null;
