/** Laying pieces out on print plates. Pure. Sizes are footprints on the bed, in mm. */
import type { PrinterProfile } from "@/model/v1/printer";
import type { Size } from "./orient";

type Bed = PrinterProfile["bed"];

/** Kept clear along every edge of the bed: clips, brims and the first line of plastic. */
export const EDGE_MARGIN = 5;
/** Between two pieces on a plate. */
export const PIECE_GAP = 6;

export type Footprint = { name: string; w: number; d: number };
/** `x`, `y`: its lower-left corner on the bed. `turned`: a quarter turn, so it takes d × w. */
export type Placed = Footprint & { x: number; y: number; turned: boolean };
export type Plate = { items: Placed[] };

const EPS = 1e-6;
const room = (bed: Bed) => ({ w: bed.x - 2 * EDGE_MARGIN, d: bed.y - 2 * EDGE_MARGIN });

/** Whether a piece this size fits the bed inside its margin, straight or with a quarter turn, and under the top. */
export function fitsPlate([w, d, h]: Size, bed: Bed): boolean {
  const r = room(bed);
  return h <= bed.z + EPS && ((w <= r.w + EPS && d <= r.d + EPS) || (d <= r.w + EPS && w <= r.d + EPS));
}

type Shelf = { y: number; d: number; x: number };
type Open = { items: Placed[]; shelves: Shelf[] };

/** One pass of shelf packing, in the order given: the first shelf with room, else a new shelf, else a new plate. */
function pack(items: Footprint[], bed: Bed): Plate[] {
  const r = room(bed);
  const plates: Open[] = [];
  const own: Plate[] = [];
  const put = (plate: Open, shelf: Shelf, item: Footprint, turned: boolean) => {
    plate.items.push({ ...item, x: shelf.x, y: shelf.y, turned });
    shelf.x += (turned ? item.d : item.w) + PIECE_GAP;
  };
  for (const item of items) {
    // Lying along the shelf first: it takes the least depth.
    const ways = [false, true].map((turned) => ({ turned, w: turned ? item.d : item.w, d: turned ? item.w : item.d })).sort((a, b) => a.d - b.d);
    const usable = ways.filter((o) => o.w <= r.w + EPS && o.d <= r.d + EPS);
    if (!usable.length) {
      own.push({ items: [{ ...item, x: EDGE_MARGIN, y: EDGE_MARGIN, turned: false }] });
      continue;
    }
    let done = false;
    for (const plate of plates) {
      for (const shelf of plate.shelves) {
        const way = usable.find((o) => o.d <= shelf.d + EPS && shelf.x + o.w <= r.w + EPS);
        if (way) {
          put(plate, shelf, item, way.turned);
          done = true;
          break;
        }
      }
      if (done) break;
      const last = plate.shelves[plate.shelves.length - 1];
      const y = last.y + last.d + PIECE_GAP;
      const way = usable.find((o) => y + o.d <= r.d + EPS);
      if (way) {
        const shelf = { y, d: way.d, x: 0 };
        plate.shelves.push(shelf);
        put(plate, shelf, item, way.turned);
        done = true;
        break;
      }
    }
    if (done) continue;
    const shelf = { y: 0, d: usable[0].d, x: 0 };
    const plate: Open = { items: [], shelves: [shelf] };
    put(plate, shelf, item, usable[0].turned);
    plates.push(plate);
  }
  return [...plates.map((p) => centred(p.items, bed)), ...own];
}

/** Moves a plate's pieces, together, to the middle of the bed. */
function centred(items: Placed[], bed: Bed): Plate {
  const right = Math.max(...items.map((i) => i.x + (i.turned ? i.d : i.w)));
  const top = Math.max(...items.map((i) => i.y + (i.turned ? i.w : i.d)));
  const dx = (bed.x - right) / 2, dy = (bed.y - top) / 2;
  return { items: items.map((i) => ({ ...i, x: i.x + dx, y: i.y + dy })) };
}

/**
 * The plates for these pieces: shelf packing from a few starting orders, keeping the one with the fewest plates.
 * A piece too big for the bed gets a plate of its own (the bed check names it), so none is ever left out.
 */
export function packPlates(items: Footprint[], bed: Bed): Plate[] {
  const orders: ((i: Footprint) => number)[] = [(i) => Math.min(i.w, i.d), (i) => Math.max(i.w, i.d), (i) => i.w * i.d];
  const tries = orders.map((size) => pack([...items].sort((a, b) => size(b) - size(a)), bed));
  return tries.reduce((best, t) => (t.length < best.length ? t : best));
}
