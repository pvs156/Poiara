/**
 * The robot library: designs to start from. Pure. Owner: stream A.
 *
 * A published version never changes. To change what a template makes (its features, body, sizes, or anything that
 * moves its parts or pins), raise `version`: tests/v1/a/templates.test.ts pins each version's design.
 */
import type { FeatureId, StyleId } from "@/model/ids";
import type { ShellParams } from "@/model/project";

type Range = { min: number; max: number };

export type Template = {
  id: string;
  version: number;
  name: string;
  summary: string;
  styleId: StyleId;
  features: FeatureId[];
  /** Every shell size, pinned. Colour is not part of a template. */
  params: Omit<ShellParams, "color">;
  difficulty: "beginner" | "some experience";
  equipment: string[];
  connectivity: string;
  /** Estimates, not measured. */
  assemblyMinutes: Range;
  printHours: Range;
  filamentGrams: Range;
  /** Every template is a preview until a physical build is recorded. */
  status: "preview";
  evidence: null;
};

/** What both Pod templates need besides the parts list. The parts list has the charger. */
const POD_EQUIPMENT = [
  // Its own pieces need this much (tests/promise/front/figures.test.ts builds and measures them).
  "3D printer with a bed of at least 148 × 148 mm and 109 mm of height, and PLA",
  "Small Phillips screwdriver",
  "Flush cutters or pliers",
  "Hot glue gun with a glue stick",
  "Foam tape",
  "Small file or sandpaper",
  "Calipers, or a ruler with millimetres",
  "USB-C cable that carries data",
  "Computer with Chrome or Edge",
  "Phone, to join the bot to Wi-Fi",
  "Soldering iron, only if a part comes without its pins fitted",
];

/** The Pod as every new one starts (src/geometry/styles/pod.ts). */
const POD_SIZES: Template["params"] = { width: 124, depth: 110.5, height: 127, cornerRadius: 18, headHeight: 0, neckGap: 0, faceScale: 1, edgeRadius: 3 };

/**
 * Estimates for the Pod at POD_SIZES, not measured on a printer. Its pieces weigh 236 to 245 g if printed solid
 * (tests/v1/a/figures.test.ts builds them); the walls are thin, so a 15 % infill print is only a little lighter.
 * The hours assume 10 to 25 g an hour.
 */
const POD_PRINT = { printHours: { min: 10, max: 22 }, filamentGrams: { min: 200, max: 260 } };

export const TEMPLATES: Template[] = [
  {
    id: "desk-clock",
    version: 2,
    name: "Desk clock",
    summary: "Shows the time on a 2.4-inch colour screen. The simplest bot to build.",
    styleId: "pod",
    features: ["clock"],
    params: POD_SIZES,
    difficulty: "beginner",
    equipment: POD_EQUIPMENT,
    connectivity: "Home Wi-Fi (2.4 GHz) with internet, to get the time",
    assemblyMinutes: { min: 60, max: 120 },
    ...POD_PRINT,
    status: "preview",
    evidence: null,
  },
  {
    id: "reminder-bot",
    version: 2,
    name: "Reminder bot",
    summary: "Shows the time and beeps when a reminder is due. Press the button on top to dismiss it. You add reminders on the bot's own web page.",
    styleId: "pod",
    features: ["clock", "reminders", "alarm-sound", "dismiss-button"],
    params: POD_SIZES,
    difficulty: "some experience",
    equipment: [...POD_EQUIPMENT, "Tape"],
    connectivity: "Home Wi-Fi (2.4 GHz) with internet, to get the time. You open its page from the same Wi-Fi",
    assemblyMinutes: { min: 75, max: 150 },
    ...POD_PRINT,
    status: "preview",
    evidence: null,
  },
];

export function getTemplate(id: string): Template | null {
  return TEMPLATES.find((t) => t.id === id) ?? null;
}
