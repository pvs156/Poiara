/**
 * The board's two rows of pins, in the order they are printed on it, from the end with the USB port. Read off its maker's
 * photo. "GND" is printed G. The rows are named after what tells them apart: one starts G, 5V and is on the BOOT button's
 * side; the other starts G, G and is on the RESET button's side.
 */
export type PinRow = "5V" | "GG";
const g = (...n: number[]) => n.map((x) => `GPIO${x}`);
export const ROWS: Record<PinRow, readonly string[]> = {
  "5V": ["GND", "5V", ...g(14, 13, 12, 11, 10, 9, 46, 3, 8, 18, 17, 16, 15, 7, 6, 5, 4), "RST", "3V3", "3V3"],
  GG: ["GND", "GND", ...g(19, 20, 21, 47, 48, 45, 0, 35, 36, 37, 38, 39, 40, 41, 42, 2, 1), "RX", "TX", "GND"],
};
/** `n` counts from the USB end, from 0. */
export type Socket = { row: PinRow; n: number };

/** Every place this pin is on the board, the ones handed out first at the front. */
const places = (pin: string): Socket[] => {
  const all = (["5V", "GG"] as const).flatMap((row) => ROWS[row].flatMap((p, n) => (p === pin ? [{ row, n }] : [])));
  // The ground at the end away from the USB port is the nearest to the parts while the board is wired.
  return pin === "GND" ? all.sort((a, b) => b.n - a.n || (a.row === "GG" ? -1 : 1)) : all.sort((a, b) => b.n - a.n);
};

/** How many of a power pin the board has: 1 × 5V, 2 × 3V3, 4 × GND. */
export const pinsOf = (pin: string): number => places(pin).length;

/**
 * The physical pin each wire is pushed on, one wire to a pin, in the order of the list. Null: the board has no such pin left
 * (src/derive/budgets.ts refuses such a design before it gets here).
 */
export function socketsFor(boardPins: string[]): (Socket | null)[] {
  const used: Record<string, number> = {};
  return boardPins.map((pin) => {
    const n = (used[pin] = (used[pin] ?? -1) + 1);
    return places(pin)[n] ?? null;
  });
}

/**
 * Where a pin is for someone wiring the board: it lies with its pins up and the USB port towards them, so the numbers are on
 * its other side and the row that starts G, 5V is on the right.
 */
export function placeText({ row, n }: Socket): string {
  const k = n + 1, th = k % 10 === 1 && k !== 11 ? "st" : k % 10 === 2 && k !== 12 ? "nd" : k % 10 === 3 && k !== 13 ? "rd" : "th";
  return `${row === "5V" ? "right" : "left"} row, ${k}${th} from the USB end`;
}

/** What is printed next to a pin. */
export const printed = (boardPin: string): string => (boardPin === "GND" ? "G" : boardPin.replace("GPIO", ""));
