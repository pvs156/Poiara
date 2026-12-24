/**
 * What decides whether a part the builder already owns fits: a few questions per part, each with the choices that
 * fit, the ones that do not, and the ones nobody can say. Pure data. Owner: stream D1.
 * The answers come from datasheets and the notes in ./parts.ts, never from a part in hand: say so wherever they show.
 */
import type { PartId } from "@/model/ids";
import { getPart } from "./parts";

export type VariantFit = "fits" | "does-not-fit" | "unknown";
export type VariantChoice = {
  id: string;
  label: string;
  fit: VariantFit;
  /** Why it does not fit, or why nobody can say. Every choice that is not "fits" has one, except "Not sure". */
  why?: string;
};
export type VariantQuestion = {
  id: string;
  label: string;
  /** Where to look on the part. */
  how: string;
  choices: VariantChoice[];
};

export const NOT_SURE = "not-sure";
export const VARIANT_SOURCE = "What fits is taken from datasheets, not from your part.";

/** Every question ends with "Not sure". */
const ask = (id: string, label: string, how: string, choices: VariantChoice[]): VariantQuestion => ({ id, label, how, choices: [...choices, { id: NOT_SURE, label: "Not sure", fit: "unknown" }] });

/**
 * Board memory: the firmware is built for 8 MB flash and octal PSRAM (scripts/build-firmware.ts). N8R8 and N16R8 have
 * both; N8R2 has quad PSRAM and N8 has none.
 * Board USB: the print's back opening and the guide are made for two USB-C ports. Whether another connector works is
 * an open owner decision, so those choices are unknown.
 */
const QUESTIONS: Partial<Record<PartId, VariantQuestion[]>> = {
  "esp32s3-devkitc1": [
    ask("memory", "Memory variant", "Read the metal cover of the module on the board. The code after ESP32-S3-WROOM-1 starts with N, for example N8R8.", [
      { id: "N8R8", label: "N8R8", fit: "fits" },
      { id: "N16R8", label: "N16R8", fit: "fits" },
      { id: "N8R2", label: "N8R2", fit: "does-not-fit", why: "N8R2 has a slower kind of extra memory (quad PSRAM). The bot's software needs octal PSRAM." },
      { id: "N8", label: "N8", fit: "does-not-fit", why: "N8 has no extra memory (PSRAM). The bot's software needs octal PSRAM." },
      { id: "other", label: "Another code", fit: "unknown", why: "Only N8R8 and N16R8 are known to have what the bot's software needs." },
    ]),
    ask("usb", "USB connector", "Look at the end of the board. A USB-C plug goes in either way up. A Micro-USB plug is smaller and goes in only one way.", [
      { id: "usb-c-two", label: "Two USB-C ports", fit: "fits" },
      { id: "usb-c-one", label: "One USB-C port", fit: "unknown", why: "The print and the guide are made for a board with two USB-C ports. One with a single port may be a different size." },
      { id: "micro-usb", label: "Micro-USB", fit: "unknown", why: "The print and the guide are made for USB-C ports. Nobody has checked a Micro-USB board against them." },
    ]),
  ],
  "esp32s3-waveshare": [
    ask("model", "Model", "Read the shop page or the bag. Waveshare prints the full name, for example ESP32-S3-DEV-KIT-N8R8-M.", [
      { id: "n8r8-m", label: "ESP32-S3-DEV-KIT-N8R8-M", fit: "fits" },
      { id: "n16r8-m", label: "ESP32-S3-DEV-KIT-N16R8-M", fit: "fits" },
      { id: "no-m", label: "The same name without -M at the end", fit: "does-not-fit", why: "Without -M the pins come loose and have to be soldered." },
      { id: "other", label: "Another board", fit: "does-not-fit", why: "The print holds this one board, and the guide counts its pins. Others have another size or another order of pins." },
    ]),
  ],
  "ips-2.4-ili9341": [
    ask("model", "Model", "Read the back of the screen or the shop page it came from.", [
      { id: "waveshare", label: "Waveshare 2.4inch LCD Module, ILI9341", fit: "fits" },
      { id: "touch", label: "One with a touch panel or a card slot", fit: "does-not-fit", why: "It is a different size from the one the print is made for." },
      { id: "other", label: "Another 2.4-inch screen", fit: "does-not-fit", why: "The print holds this one screen by its edges and its four posts. Others have another size." },
    ]),
    ask("cable", "Cable", "The box has a cable of 8 wires: a white plug at one end, single plugs at the other.", [
      { id: "yes", label: "I have it", fit: "fits" },
      { id: "no", label: "It is missing", fit: "unknown", why: "The screen's socket takes only this cable, a PH2.0 with 8 wires. Ask the shop for it." },
    ]),
  ],
  "button-adafruit-4431": [
    ask("model", "Model", "Look for a round push button on a small board with a white 3-pin socket behind it.", [
      { id: "4431", label: "Adafruit 4431", fit: "fits" },
      { id: "other", label: "Another button", fit: "does-not-fit", why: "The print is made for this one board: its two screw holes and the height of its cap." },
    ]),
  ],
  "buzzer-ps1240": [
    ask("kind", "Kind of buzzer", "Read the shop page or the bag it came in. This one is a piezo without an oscillator, which shops call passive.", [
      { id: "ps1240", label: "TDK PS1240 (passive piezo)", fit: "fits" },
      { id: "active", label: "Active", fit: "does-not-fit", why: "An active buzzer makes only its own one sound. The bot plays tones, which need a passive one." },
      { id: "other", label: "Another passive buzzer", fit: "unknown", why: "Its holder is made for one 12.2 mm across and 6.5 mm high." },
    ]),
  ],
  "charger-usbc-5v": [
    ask("rating", "Rating at 5V", "Read the small print on the charger. The Output line lists volts and amps, for example 5V 2A.", [
      { id: "1a", label: "5V, 1A or more", fit: "fits" },
      { id: "less", label: "Less than 1A at 5V", fit: "does-not-fit", why: "The bot needs a charger rated for at least 1A at 5V." },
    ]),
  ],
  "ips-2.4-st7789": [
    ask("driver", "Driver chip", "Read the back of the screen or the shop page it came from. It names a chip such as ST7789.", [
      { id: "st7789", label: "ST7789 (also ST7789V)", fit: "fits" },
      { id: "ili9341", label: "ILI9341", fit: "does-not-fit", why: "The bot's software drives an ST7789 screen, not an ILI9341." },
      { id: "other", label: "Another chip", fit: "does-not-fit", why: "The bot's software drives only an ST7789 screen." },
    ]),
    ask("size", "Screen size", "Measure the lit area corner to corner: 2.4 inches is about 61 mm.", [
      { id: "2.4", label: "2.4 inch, 320×240", fit: "fits" },
      { id: "1.69", label: "1.69 inch, 240×280", fit: "does-not-fit", why: "The printed window is made for the 2.4-inch screen." },
      { id: "other", label: "Another size", fit: "does-not-fit", why: "The printed window is made for the 2.4-inch screen." },
    ]),
    ask("labels", "Pin labels", "Read the labels beside the pins. The order does not matter. BLK, BL and LED all mean the backlight.", [
      { id: "eight", label: "VCC, GND, SCL, SDA, RES, DC, CS, BLK", fit: "fits" },
      { id: "no-backlight", label: "The same, but no backlight pin", fit: "unknown", why: "The bot dims the screen through the backlight pin. Without one the wiring is different." },
      { id: "other", label: "More pins, or other labels", fit: "unknown", why: "Boards with a touch panel or a card slot are often a different size from the one the print is made for." },
    ]),
  ],
  "buzzer-passive-12mm": [
    ask("kind", "Kind of buzzer", "Read the shop page or the bag it came in: it says passive or active. If neither does, choose Not sure.", [
      { id: "passive", label: "Passive", fit: "fits" },
      { id: "active", label: "Active", fit: "does-not-fit", why: "An active buzzer makes only its own one sound. The bot plays tones, which need a passive one." },
    ]),
  ],
  "usbc-power-in": [
    ask("cc", "5.1k resistors", "Look beside the USB-C socket for two tiny parts marked 512 or 5101, or for “5.1k” on the shop page.", [
      { id: "yes", label: "It has them", fit: "fits" },
      { id: "no", label: "It does not have them", fit: "does-not-fit", why: "Without the 5.1k resistors, a charger with a USB-C to USB-C cable gives no power." },
    ]),
  ],
  "adapter-usbc-5v3a": [
    ask("rating", "Rating at 5V", "Read the small print on the adapter. The Output line lists volts and amps, for example 5V 3A.", [
      { id: "3a", label: "5V 3A or more", fit: "fits" },
      { id: "less", label: "Less than 3A at 5V", fit: "does-not-fit", why: "The bot needs an adapter rated 5V 3A." },
    ]),
  ],
  "wires-dupont-ff-20": [
    ask("ends", "Wire ends", "Look at both ends. Female ends are plastic sockets with a hole and no metal pin sticking out.", [
      { id: "female-female", label: "Female on both ends", fit: "fits" },
      { id: "male", label: "A metal pin on one or both ends", fit: "does-not-fit", why: "The wires push onto pins at both ends, so both ends must be female." },
    ]),
  ],
};

/** What to look for on each part, besides its questions. From the notes in ./parts.ts. */
const CHECK: Partial<Record<PartId, string>> = {
  "esp32s3-devkitc1": "The board says ESP32-S3 and its pins are already fitted, so jumper wires push on.",
  "esp32s3-waveshare": "It has one USB-C port in the middle of one end, and its pins are already fitted.",
  "ips-2.4-ili9341": "It has a white socket and four brass posts on its back, and its cable is in the box.",
  "button-adafruit-4431": "It is a round push button on a small board with two screw holes and a white 3-pin socket.",
  "cable-jst-ph3": "It has a white 3-pin plug at one end and three single plugs with a hole at the other.",
  "buzzer-ps1240": "It is a round piezo, 12 mm across, with two thin legs.",
  "charger-usbc-5v": "It is a wall charger that takes a USB-C cable.",
  "buzzer-passive-12mm": "It is round, 12 mm across, with two legs.",
  "button-tact-12mm": "It is a 12×12 mm push button that springs back.",
  "servo-sg90": "Its label says SG90 and it has three wires.",
  "ips-2.4-st7789": "It is a bare colour screen module with pins on one short side.",
  "amp-max98357a": "The board says MAX98357A, has a screw terminal for the speaker, and its pins are already soldered on.",
  "speaker-28mm": "It is 28 mm across and its back says 8 Ω.",
  "mic-inmp441": "The board says INMP441 and its pins, already soldered on, read VDD, GND, L/R, SCK, WS and SD.",
  "usbc-power-in": "It has a USB-C socket and two screw terminals, and is rated 3 A.",
  "power-hub": "It has a screw terminal for power in and rows of pins for 5V, 3V3 and GND, and is rated 3 A.",
  "adapter-usbc-5v3a": "It is a wall adapter with USB-C. A laptop port does not count.",
  "wires-dupont-ff-20": "They are about 20 cm long. Count packs, not single wires.",
  "screws-m2x8": "They are self-tapping, 2 mm thick and 8 mm long. Count single screws.",
};

/** The questions for a part. None: the "I checked this" tick alone decides. */
export function variantQuestions(partId: PartId): VariantQuestion[] {
  return QUESTIONS[partId] ?? [];
}

/** One line: what the part in hand should look like, and its size where the print depends on it. */
export function checkLine(partId: PartId): string {
  const [x, y, z] = getPart(partId).size;
  const size = x > 0 ? `The print expects about ${x} × ${y} × ${z} mm: measure yours.` : "";
  return [CHECK[partId], size].filter(Boolean).join(" ");
}
