/** The words the landing page writes about a design. Pure: everything comes from the design itself. */
import { isBoard } from "@/catalog/roles";
import { getPart } from "@/catalog/parts";
import { wiringProblems } from "@/check/wiring";
import { powerBudget } from "@/derive/budgets";
import { bomRows } from "@/derive/selectParts";
import { hour12 } from "@/behavior/say";
import { piecesOf } from "@/geometry/styles";
import type { PartId, PieceName } from "@/model/ids";
import type { ProjectDoc } from "@/model/project";
import type { Bot, Moment } from "./reader";
import type { Spot } from "./stage/stage";
import { WIRE_HEX } from "./tones";

const COUNT = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen"];
export const count = (n: number): string => COUNT[n] ?? String(n);
export const timeOf = (min: number): string => hour12(`${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`);
export const whenOf = (m: Moment): string => `${timeOf(m.min)}${m.days === "every day" ? "" : `, ${m.days}`}`;

/** "Tells the time, blinks at you and nods hello." */
export function does(b: Bot): string {
  const xs = [...(b.clock ? ["tells the time"] : []), ...(b.face ? ["blinks at you"] : []), ...(b.nod ? ["nods hello"] : []), ...b.moments.map((m) => `says “${m.text}” at ${whenOf(m)}`)];
  const s = xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}` : (xs[0] ?? "keeps you company");
  return `${s[0].toUpperCase()}${s.slice(1)}${b.silent ? ", without a sound" : ""}.`;
}

/** What each part is called on this page, and what to look for in a shop. */
const PART_NAME: Partial<Record<PartId, [string, string]>> = {
  "esp32s3-waveshare": ["Brain", "Waveshare ESP32-S3-DEV-KIT-N8R8-M"],
  "ips-2.4-ili9341": ["Screen", "Waveshare 2.4inch LCD Module"],
  "buzzer-ps1240": ["Buzzer", "TDK PS1240P02BT"],
  "button-adafruit-4431": ["Button", "Adafruit 4431, pack of 5"],
  "cable-jst-ph3": ["Button's cable", "Adafruit 3894"],
  "charger-usbc-5v": ["Charger", "USB-C, 5V, 1A or more"],
  "esp32s3-devkitc1": ["Brain", "ESP32-S3 DevKitC-1 board"],
  "ips-2.4-st7789": ["Screen", "2.4-inch colour, ST7789"],
  "buzzer-passive-12mm": ["Buzzer", "Passive, 12 mm"],
  "amp-max98357a": ["Sound board", "MAX98357A amplifier"],
  "speaker-28mm": ["Speaker", "28 mm"],
  "mic-inmp441": ["Microphone", "INMP441"],
  "button-tact-12mm": ["Button", "Push button, 12 mm"],
  "servo-sg90": ["Neck motor", "SG90 micro servo"],
  "usbc-power-in": ["Power socket", "USB-C, screw terminals"],
  "power-hub": ["Power board", "Shares 5V, 3V3 and ground"],
  "adapter-usbc-5v3a": ["Plug", "USB-C adapter, 5V 3A"],
  "wires-dupont-ff-20": ["Wires", "Jumper wires, 20 cm"],
  "screws-m2x8": ["Screws", "M2 × 8 mm"],
};
/** The parts that do something: the rest is power, wires and screws. */
export const POINTS_AT: Partial<Record<PartId, Spot>> = { "esp32s3-waveshare": "board", "ips-2.4-ili9341": "screen", "button-adafruit-4431": "button", "buzzer-ps1240": "sound", "esp32s3-devkitc1": "board", "ips-2.4-st7789": "screen", "servo-sg90": "servo", "button-tact-12mm": "button", "buzzer-passive-12mm": "sound", "speaker-28mm": "sound" };

export type SheetWire = { pin: string; to: string; color: string };
export type SheetRow = { id: PartId; name: string; exact: string; price: number; wires: SheetWire[] };
export type Sheet = { rows: SheetRow[]; total: number; wires: number; power: ReturnType<typeof powerBudget>; problems: number };

export const HUB: PartId = "power-hub";
/** The parts list with every wire. */
export function sheetOf(doc: Pick<ProjectDoc, "parts" | "pins">): Sheet {
  const rows = bomRows(doc.parts, "US").map((r): SheetRow => {
    const [name, exact] = PART_NAME[r.partId] ?? [getPart(r.partId).name, ""];
    return { id: r.partId, name, exact, price: r.total, wires: doc.pins.filter((p) => p.partId === r.partId).map((p) => ({ pin: p.partPin, to: p.boardPin, color: WIRE_HEX[p.color] ?? "#888888" })) };
  });
  const rank = (r: SheetRow) => (isBoard(r.id) ? 0 : r.id === HUB ? 2 : r.wires.length ? 1 : 3);
  return { rows: rows.sort((a, b) => rank(a) - rank(b)), total: rows.reduce((a, r) => a + r.price, 0), wires: doc.pins.length, power: powerBudget(doc.parts), problems: wiringProblems(doc).length };
}
/** "Pin 12", "Ground", "5V". */
export const pinName = (to: string): string => to.replace("HUB-GND", "Ground").replace("HUB-", "").replace("GPIO", "Pin ");

const PIECE: Record<PieceName, [string, Spot]> = { head: ["Head", "head"], body: ["Body", "body"], neck: ["Neck", "neck"], back: ["Back plate", "body"], pin: ["Hinge pin", "neck"], frame: ["Screen frame", "screen"], "board-clamp": ["Board clamp", "board"], "screen-clamp": ["Screen clamp", "screen"], "button-holder": ["Button holder", "button"] };
export const piecesFor = (doc: Pick<ProjectDoc, "shell" | "parts">): { name: string; at: Spot }[] => piecesOf(doc).map((n) => ({ name: PIECE[n][0], at: PIECE[n][1] }));
