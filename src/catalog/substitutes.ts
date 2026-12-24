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
  "esp32s3-waveshare": "ESP32-S3 board",
  "button-adafruit-4431": "button",
  "cable-jst-ph3": "button's cable",
  "buzzer-ps1240": "buzzer",
  "charger-usbc-5v": "phone charger",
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
  "esp32s3-waveshare": "Buy the exact board, with its pins soldered (the name ends in -M); the drawer it lies on and the wiring are made for it.",
  "button-adafruit-4431": "Buy the exact model; its holder is made for it.",
  "cable-jst-ph3": "Buy one with female plugs; the cable in the button's pack ends in pins, which don't go on the board.",
  "buzzer-ps1240": "Buy the exact model; the pocket in the wall is made for it.",
  "charger-usbc-5v": "Any USB-C phone charger with 5 V and 1 A or more will do.",
};

/** The approved alternative to a part, or the reason there is none, in words. */
export function substituteFor(partId: PartId, registry: SubstituteOption[] = SUBSTITUTES): SubstituteOption | string {
  return registry.find((s) => s.from === partId) ?? `No approved alternative yet for the ${WORD[partId]}. ${WHY[partId]}`;
}
