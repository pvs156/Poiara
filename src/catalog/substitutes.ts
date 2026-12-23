/**
 * The approved alternatives, one entry per pair of parts, and why every other part has none. Pure data and one lookup.
 * Owner: stream D2. Deleting an entry withdraws it: the part then reads its reason again.
 */
import type { PartId } from "@/model/ids";

export type SubstituteOption = {
  from: PartId;
  to: PartId;
  /** What the builder is told it is. It must not read as if anyone had built with it. */
  label: string;
  /** Where the claim that it fits comes from. */
  evidence: "datasheet";
  note: string;
};

export const SUBSTITUTES: SubstituteOption[] = [
  {
    from: "ips-2.4-st7789",
    to: "ips-1.69-st7789",
    label: "Alternative screen. Not built and tested.",
    evidence: "datasheet",
    note: "A smaller, upright screen with the same driver chip and the same eight pin labels. The face and the clock are drawn smaller. Its sizes are from datasheet figures: measure the one you get before you print.",
  },
];

/** What a part is called in a sentence. */
const WORD: Record<PartId, string> = {
  "esp32s3-devkitc1": "ESP32-S3 board",
  "oled-1.3-sh1106": "1.3-inch OLED screen",
  "buzzer-passive-12mm": "buzzer",
  "button-tact-12mm": "push button",
  "servo-sg90": "SG90 servo",
  "ips-1.69-st7789": "1.69-inch screen",
  "ips-2.4-st7789": "2.4-inch screen",
  "ips-2.4-ili9341": "2.4-inch screen",
  "amp-max98357a": "amplifier board",
  "speaker-28mm": "speaker",
  "mic-inmp441": "microphone board",
  "wires-dupont-ff-20": "jumper wires",
  "screws-m2x8": "screws",
  "usbc-power-in": "USB-C power input",
  "power-hub": "power hub",
  "adapter-usbc-5v3a": "power adapter",
};
export const partWord = (partId: PartId): string => WORD[partId];

const EXACT_MODULE = "Buy the exact module; the print and wiring are made for it.";
const EXACT_SCREEN = "Buy the exact screen; the window, the rails and the software are made for it.";
const WHY: Record<PartId, string> = {
  "esp32s3-devkitc1": "Buy the exact board; the rails, the back opening, the wiring and the software are made for it.",
  "oled-1.3-sh1106": EXACT_SCREEN,
  "buzzer-passive-12mm": "Buy a passive 12 mm one; the holes in the wall and the software are made for it.",
  "button-tact-12mm": "Buy the exact size; the hole for its cap is made for it.",
  "servo-sg90": "Buy the exact model; the cradle inside the body and the neck are made for it.",
  "ips-1.69-st7789": EXACT_SCREEN,
  "ips-2.4-st7789": EXACT_SCREEN,
  "ips-2.4-ili9341": EXACT_SCREEN,
  "amp-max98357a": EXACT_MODULE,
  "speaker-28mm": "Buy one that matches the list; the round grille and the amplifier are made for it.",
  "mic-inmp441": EXACT_MODULE,
  "wires-dupont-ff-20": "Buy wires that match the list; both ends must push onto pins.",
  "screws-m2x8": "Buy the exact size; the printed holes are made for it.",
  "usbc-power-in": EXACT_MODULE,
  "power-hub": EXACT_MODULE,
  "adapter-usbc-5v3a": "Buy one that matches the list; a weaker one can't power the bot.",
};

/** The approved alternative to a part, or the reason there is none, in words. */
export function substituteFor(partId: PartId, registry: SubstituteOption[] = SUBSTITUTES): SubstituteOption | string {
  return registry.find((s) => s.from === partId) ?? `No approved alternative yet for the ${WORD[partId]}. ${WHY[partId]}`;
}
