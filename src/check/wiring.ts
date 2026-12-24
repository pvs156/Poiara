/**
 * Wiring integrity: whether a design's saved wiring table is whole. Pure.
 *
 * It checks the table against the parts, not against today's `assignPins`: a bot built earlier can use other pins and
 * have no power hub, and still be wired correctly. It reads the table only. Whether a real wire makes contact is for
 * the person holding it.
 */
import { pinsOf } from "@/catalog/boardPins";
import { getPart, type PinKind } from "@/catalog/parts";
import { isKit } from "@/geometry/kit/layout";
import { assignPins, FORBIDDEN_GPIO, hasHub, pinsFor } from "@/derive/assignPins";
import type { PartId } from "@/model/ids";
import type { PinAssignment, ProjectDoc } from "@/model/project";

export type WiringProblem = { partId: PartId; pin: string; /** One plain sentence. */ text: string };

const HUB: PartId = "power-hub";
const GROUND = ["GND", "HUB-GND", "HUB-GND_IN"];
const RAIL: Record<"5V" | "3V3", string[]> = { "5V": ["5V", "HUB-5V", "HUB-5V_IN"], "3V3": ["3V3", "HUB-3V3"] };
/** The hub's own wires reach the board: they are what makes its rows 5V, 3V3 and ground. */
const HUB_TO_BOARD: Record<string, string> = { "5V_OUT": "5V", "3V3_IN": "3V3", GND_OUT: "GND" };

/** The ESP32-S3 has GPIO0 to GPIO21 and GPIO26 to GPIO48. */
function usableGpio(boardPin: string): boolean {
  const m = /^GPIO(\d{1,2})$/.exec(boardPin);
  if (!m) return false;
  const n = Number(m[1]);
  return (n <= 21 || (n >= 26 && n <= 48)) && !FORBIDDEN_GPIO.includes(n);
}

const nameOf = (id: PartId) => getPart(id).name;

function wireName(partId: PartId, pin: string, kind: PinKind): string {
  if (partId === HUB) return `${kind === "gnd" ? "ground" : HUB_TO_BOARD[pin] ?? pin} wire from the power hub to the board`;
  if (kind === "gnd") return `ground wire (${pin}) of the ${nameOf(partId)}`;
  if (kind === "power") return `power wire (${pin}) of the ${nameOf(partId)}`;
  return `${pin} wire of the ${nameOf(partId)}`;
}

/** What is wrong with where this wire goes, or null. Sharing a signal pin is checked separately. */
function wrongEnd(partId: PartId, pin: string, kind: PinKind, boardPin: string, hub: boolean): string | null {
  const to = boardPin || "nowhere";
  if (boardPin.startsWith("HUB-") && !hub) return `goes to ${to}, but this design has no power hub`;
  if (partId === HUB) {
    const want = HUB_TO_BOARD[pin];
    if (boardPin === want) return null;
    return kind === "gnd" ? `goes to ${to}, not to the board's GND pin` : `goes to ${to}, but it needs ${want} on the board`;
  }
  if (kind === "gnd") return GROUND.includes(boardPin) ? null : `goes to ${to}, not to ground`;
  if (kind === "power") {
    const rail = getPart(partId).voltage === 5 ? "5V" : "3V3";
    return RAIL[rail].includes(boardPin) ? null : `goes to ${to}, but it needs ${rail}`;
  }
  return usableGpio(boardPin) ? null : `goes to ${to}, which is not a free signal pin on the board`;
}

/** Everything that keeps the wiring table from being whole, in parts order; [] when it is. */
export function wiringProblems(doc: Pick<ProjectDoc, "parts" | "pins">): WiringProblem[] {
  const out: WiringProblem[] = [];
  const ids = [...new Set(doc.parts.map((l) => l.partId))];
  const hub = hasHub(doc.parts);
  /** Board pin → what already uses it. I²C parts share their two wires, so those are held by kind, not by part. */
  const taken = new Map<string, string>();

  for (const partId of ids)
    for (const { name: pin, kind } of pinsFor(doc.parts, partId)) {
      const rows = doc.pins.filter((p) => p.partId === partId && p.partPin === pin);
      const wire = wireName(partId, pin, kind);
      const add = (what: string) => out.push({ partId, pin, text: `The ${wire} ${what}.` });
      if (!rows.length) {
        add("is missing");
        continue;
      }
      if (rows.length > 1) {
        add("is listed twice");
        continue;
      }
      const { boardPin } = rows[0];
      const wrong = wrongEnd(partId, pin, kind, boardPin, hub);
      if (wrong) {
        add(wrong);
        continue;
      }
      if (kind === "power" || kind === "gnd") continue;
      if (isKit(doc.parts) && !pinsOf(boardPin)) {
        add(`goes to ${boardPin}, which this board has no pin for`);
        continue;
      }
      const user = kind === "i2c-sda" || kind === "i2c-scl" ? kind : `${partId}:${pin}`;
      const other = taken.get(boardPin);
      if (other === undefined) taken.set(boardPin, user);
      else if (other !== user) add(`has no pin of its own: ${boardPin} is used twice`);
    }

  for (const [i, row] of doc.pins.entries()) {
    // One line per absent part, however many of its wires are left.
    if (!ids.includes(row.partId) && doc.pins.findIndex((p) => p.partId === row.partId) < i) continue;
    if (!ids.includes(row.partId)) out.push({ partId: row.partId, pin: row.partPin, text: `The table has a wire for the ${nameOf(row.partId)}, which is not in the parts list.` });
    else if (!getPart(row.partId).pins.some((p) => p.name === row.partPin)) out.push({ partId: row.partId, pin: row.partPin, text: `The table has a wire for a pin "${row.partPin}" that the ${nameOf(row.partId)} does not have.` });
  }
  return out;
}

/**
 * What to do to a bot wired by `before` so that it matches `after`: one instruction for each wire that differs, in the
 * new table's order, then the wires it has no place for. [] when no wire differs.
 */
export function rewiringSteps(before: PinAssignment[], after: PinAssignment[]): string[] {
  const same = (a: PinAssignment, b: PinAssignment) => a.partId === b.partId && a.partPin === b.partPin;
  const wire = (p: PinAssignment) => wireName(p.partId, p.partPin, getPart(p.partId).pins.find((x) => x.name === p.partPin)?.kind ?? "gpio");
  const changed = after.flatMap((to) => {
    const from = before.filter((p) => same(p, to));
    if (from.length > 1) return [`Connect the ${wire(to)} to ${to.boardPin} only.`];
    if (!from[0]?.boardPin) return [`Connect the ${wire(to)} to ${to.boardPin}.`];
    return from[0].boardPin === to.boardPin ? [] : [`Move the ${wire(to)} from ${from[0].boardPin} to ${to.boardPin}.`];
  });
  const gone = before.filter((p, i) => !after.some((to) => same(p, to)) && before.findIndex((x) => same(x, p)) === i);
  return [...changed, ...gone.map((p) => `Take off the ${wire(p)}.`)];
}

/** A whole wiring table for these parts, each part wired once. Throws PinError when the board has too few pins. */
export function rebuildWiring(parts: ProjectDoc["parts"]): PinAssignment[] {
  return assignPins(parts.filter((l, i) => parts.findIndex((x) => x.partId === l.partId) === i));
}
