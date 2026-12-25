/**
 * What a bought part must match, and what to look at when it arrives. Pure. Owner: stream D2.
 *
 * The facts are the ones src/catalog/parts.ts states (its fields, search words and comments: the wires' 2.54 mm pitch is
 * in the power hub's). These come from other files of this repository, and none from anywhere else:
 * - the two USB-C ports: src/geometry/build.ts, which cuts the back opening for them;
 * - the board's two rows of pins, along its long edges: src/ui/wireEnds.ts;
 * - pins at the top of the 1.69-inch and OLED screens, "BL or LED means BLK", the button's cap, the servo's horn and
 *   screws, and the buzzer's longer + leg (src/sourcing/drawing.ts): src/guide/steps.ts.
 * Sizes are nominal, so every size here says so. Nobody has built with these exact listings yet: nothing in this file may
 * read as if they had.
 *
 * When a spec's meaning changes, raise its `specRev`: a part bought against the older one is then flagged "Re-check".
 * Check ids are stored in saved designs (`doc.sourcing.lines[…].failedChecks`): keep an id's meaning, or use a new one.
 */
import type { PartId } from "@/model/ids";
import { getPart } from "./parts";

export type PartSpec = {
  /** What the listing must say for the part to fit (connector, variant, pin labels, rating, size). */
  mustMatch: string[];
  rejectIf: string[];
  solder: "none" | "may-need" | "needs";
  /** Bumped when the spec's meaning changes: a purchase recorded at an older number asks for a re-check. */
  specRev: number;
  /** The receiving checks. */
  checks: { id: string; text: string }[];
};

/** Follows every size: none of them has been measured on the part you will buy. */
const NOMINAL = "nominal, measure it";

const size = (id: PartId) => `Size: about ${getPart(id).size[0]} × ${getPart(id).size[1]} mm (${NOMINAL})`;
const labels = (id: PartId) => getPart(id).pins.map((p) => p.name).join(", ");

/** The two ST7789 colour screens differ only in size, resolution and where the pins sit. */
function colourScreen(id: PartId, inches: string, pixels: string, pinsAt: string): PartSpec {
  return {
    mustMatch: [
      "Driver chip: ST7789, SPI connection",
      `Screen: ${inches} inch IPS, ${pixels} pixels`,
      `Pins: one row of eight on ${pinsAt}, labelled ${labels(id)} (BL or LED means the same as BLK)`,
      size(id),
    ],
    rejectIf: [
      "The driver is any chip other than ST7789",
      "It has an I²C connection, or fewer than eight pins",
      "It has a touch panel or an SD card slot: the board is a different size",
    ],
    solder: "may-need",
    specRev: 1,
    checks: [
      { id: "driver", text: "The listing or the back of the screen says ST7789" },
      { id: "size", text: `The screen is ${inches} inch, and the whole board measures about ${getPart(id).size[0]} × ${getPart(id).size[1]} mm` },
      { id: "pins", text: `There are eight pins, labelled ${labels(id)} in any order (BL or LED is fine for BLK)` },
      { id: "header", text: `The pins are on ${pinsAt}, already attached` },
    ],
  };
}

const SPECS: Record<PartId, PartSpec> = {
  "esp32s3-devkitc1": {
    mustMatch: [
      "Board: ESP32-S3-DevKitC-1",
      "Memory variant: N8R8 or N16R8, written in the listing's name",
      "USB connector: USB-C, two ports side by side on one short end",
      "Two rows of header pins, one along each long edge, already attached",
      size("esp32s3-devkitc1"),
    ],
    rejectIf: [
      "The ports are Micro-USB: the opening in the back and the cable in the guide are for USB-C. Look at the photo, not only the name",
      "The memory is anything other than N8R8 or N16R8, or the listing doesn't say",
      "It is only the chip, without the board around it",
    ],
    solder: "may-need",
    // Still 1: N16R8 was added later, so every board that matched before still does.
    specRev: 1,
    checks: [
      { id: "usb-c", text: "It has two USB-C ports on one end (the oval kind that fits either way up)" },
      { id: "memory", text: "The board, the bag or the order says N8R8 or N16R8" },
      { id: "headers", text: "Both long edges have pins, already attached" },
      { id: "size", text: "It measures about 69 × 26 mm" },
    ],
  },
  "oled-1.3-sh1106": {
    mustMatch: ["Driver chip: SH1106, I²C connection", "Screen: 1.3 inch OLED, 128×64 pixels", `Pins: four, labelled ${labels("oled-1.3-sh1106")}`, size("oled-1.3-sh1106")],
    rejectIf: ["The driver is any chip other than SH1106", "It has an SPI connection, or more than four pins", "The screen is not 1.3 inch"],
    solder: "may-need",
    specRev: 1,
    checks: [
      { id: "driver", text: "The listing or the back of the screen says SH1106" },
      { id: "size", text: "The screen is 1.3 inch" },
      { id: "pins", text: "There are four pins labelled VCC, GND, SDA and SCL" },
    ],
  },
  "buzzer-passive-12mm": {
    mustMatch: ["Type: passive buzzer (it needs a signal to make a sound)", "Works at 3.3 V", "Two legs, + and −", size("buzzer-passive-12mm")],
    rejectIf: ["The listing says active buzzer", "It doesn't work at 3.3 V"],
    solder: "may-need",
    specRev: 1,
    checks: [
      { id: "passive", text: "The listing or the bag says passive" },
      { id: "size", text: "It is round and about 12 mm across" },
      { id: "legs", text: "It has two legs" },
    ],
  },
  "button-tact-12mm": {
    mustMatch: ["Type: push button (tactile switch) with a round cap", size("button-tact-12mm")],
    rejectIf: ["The base is not about 12 × 12 mm", "It comes without a cap"],
    solder: "may-need",
    specRev: 1,
    checks: [
      { id: "size", text: "The base is about 12 × 12 mm" },
      { id: "cap", text: "A round cap is on it or in the bag" },
    ],
  },
  "servo-sg90": {
    mustMatch: ["Model: SG90 micro servo", "Runs on 5 V", "A lead with three wires: signal, power and ground", "Comes with its plastic horns and screws", size("servo-sg90")],
    rejectIf: ["It is a different model or size: the cradle inside the body is made for an SG90", "It doesn't run on 5 V"],
    solder: "none",
    specRev: 1,
    checks: [
      { id: "model", text: "The label says SG90" },
      { id: "horns", text: "The bag has the plastic horns and their screws" },
      { id: "wires", text: "It has three wires" },
      { id: "size", text: "The body is about 23 × 12 mm, without the two tabs" },
    ],
  },
  "ips-1.69-st7789": colourScreen("ips-1.69-st7789", "1.69", "240×280", "the top edge, seen from the front"),
  "ips-2.4-st7789": colourScreen("ips-2.4-st7789", "2.4", "240×320", "the left short edge, seen from the front"),
  "ips-2.4-ili9341": {
    mustMatch: ["Model: Waveshare 2.4inch LCD Module (SKU 18366)", "Driver chip: ILI9341, SPI connection", "Screen: 2.4 inch colour, 240×320 pixels", "Comes with a cable that ends in eight separate female plugs", size("ips-2.4-ili9341")],
    rejectIf: ["The driver is any chip other than ILI9341", "It is a touch screen or a shield for an Arduino board", "It has pins along an edge instead of a socket for a cable: the board is a different size"],
    solder: "none",
    specRev: 1,
    checks: [
      { id: "driver", text: "The listing or the back of the screen says ILI9341" },
      { id: "size", text: "The screen is 2.4 inch, and its board measures about 70.5 × 43.3 mm" },
      { id: "thickness", text: "From the glass to the back of its board it is no more than 5 mm thick, without the socket" },
      { id: "cable", text: "The cable is in the box, and its other end is eight separate plugs with holes" },
    ],
  },
  "amp-max98357a": {
    mustMatch: ["Sold as pre-soldered: the pins and the screw terminal are already on the board", "Chip: MAX98357A, I²S connection", `Pins labelled ${labels("amp-max98357a")}`, "Two screw terminals for the speaker, + and −", size("amp-max98357a")],
    rejectIf: ["The chip is anything other than MAX98357A", "There are no screw terminals for the speaker's wires", "The pins or the terminal come loose in the bag: they have to be soldered"],
    solder: "may-need",
    specRev: 1,
    checks: [
      { id: "chip", text: "The listing or the board says MAX98357" },
      { id: "pins", text: "The pins say VIN, GND, BCLK, LRC and DIN, and they are already attached" },
      { id: "terminals", text: "There is a screw terminal for the speaker's two wires" },
    ],
  },
  "speaker-28mm": {
    mustMatch: ["Model: PUI Audio AS02808MR-LW152-R, or one with the same size", "Round speaker, 8 Ω, 1 W", "Two wires already attached: they screw into the amplifier", size("speaker-28mm")],
    rejectIf: ["It is not 8 Ω", "It is much larger or smaller than 28 mm across, or more than 5.5 mm deep: it sits in a pocket", "It has no wires attached: they have to be soldered"],
    solder: "may-need",
    specRev: 1,
    checks: [
      { id: "ohms", text: "The listing or the back says 8 Ω" },
      { id: "size", text: "It is round and about 28 mm across" },
      { id: "wires", text: "Two wires are attached" },
    ],
  },
  "mic-inmp441": {
    mustMatch: ["Sold as pre-soldered: both rows of three pins are already on the board", "A round board, about 14 mm across", "Chip: INMP441, I²S connection", `Six pins labelled ${labels("mic-inmp441")}`, "Runs on 3.3 V", size("mic-inmp441")],
    rejectIf: ["It is an analog microphone", "The chip is anything other than INMP441", "The pins come loose in the bag: they have to be soldered"],
    solder: "may-need",
    specRev: 1,
    checks: [
      { id: "chip", text: "The listing or the board says INMP441" },
      { id: "pins", text: "The six pins say VDD, GND, L/R, SCK, WS and SD, and they are already attached" },
    ],
  },
  "wires-dupont-ff-20": {
    mustMatch: [
      "Ends: female to female (a socket on both ends)",
      "Length: 20 cm",
      "Pitch: 2.54 mm, the Dupont kind",
      // src/sourcing/need.ts adds the design's own number to this line and to the "count" check.
      "Quantity: one wire for every connection of the parts without a cable of their own",
    ],
    rejectIf: ["Either end is a bare pin (male)", "They are shorter than 20 cm"],
    solder: "none",
    specRev: 1,
    checks: [
      { id: "ends", text: "Both ends are sockets, with no pins showing" },
      { id: "length", text: "They are about 20 cm long" },
      { id: "count", text: "There is a wire for every connection of the parts without a cable of their own" },
    ],
  },
  "screws-m2x8": {
    mustMatch: ["Thread: M2, self-tapping", "Length: 8 mm"],
    rejectIf: ["They need a nut, or a hole with a thread already in it", "They are thicker than M2, or longer than 8 mm"],
    solder: "none",
    specRev: 1,
    checks: [
      { id: "size", text: "The bag says M2 × 8 mm" },
      { id: "tip", text: "They are self-tapping: made to cut their own thread" },
    ],
  },
  "usbc-power-in": {
    mustMatch: [
      "A USB-C socket on a small board, with a two-way screw terminal for 5 V and ground",
      "The listing names 5.1k resistors, or says it works with C-to-C cables",
      "Rated for 3 A",
      size("usbc-power-in"),
    ],
    rejectIf: ["The listing doesn't mention 5.1k resistors or C-to-C cables: without them a USB-C charger may not switch on", "It has solder pads instead of screw terminals", "It has a USB-C plug where the socket should be"],
    solder: "none",
    specRev: 1,
    checks: [
      { id: "resistors", text: "The listing says 5.1k resistors, or that C-to-C cables work" },
      { id: "rating", text: "The listing says 3 A" },
      { id: "terminals", text: "It has two screw terminals, marked for 5 V (VBUS) and ground (GND)" },
      { id: "size", text: "It measures about 20 × 22 mm" },
    ],
  },
  "power-hub": {
    mustMatch: [
      "Three rows of pin headers, one each for 5V, 3V3 and GND, 2.54 mm apart, already attached",
      "At least 8 pins in each row",
      "A screw-terminal input for 5 V and ground",
      "Rated for at least 3 A on the 5V row",
      size("power-hub"),
    ],
    rejectIf: ["The rows are sockets instead of pins: the jumper wires can't push on", "It has a voltage regulator that makes its own 3.3 V: here that row is fed by the board", "The listing gives no current rating"],
    solder: "none",
    specRev: 1,
    checks: [
      { id: "rows", text: "There are separate rows of pins for 5V, 3V3 and GND, already attached" },
      { id: "count", text: "Each row has at least 8 pins" },
      { id: "terminals", text: "It has a screw terminal for 5 V and ground" },
      { id: "rating", text: "The listing says at least 3 A" },
      { id: "size", text: "It measures about 40 × 30 mm" },
    ],
  },
  "adapter-usbc-5v3a": {
    mustMatch: ["A wall adapter that gives 5V 3A (15 W)", "A USB-C plug, or a USB-C socket and a cable"],
    rejectIf: ["Its 5 V output is under 3 A", "You planned to use a laptop port: those give 0.5 to 1.5 A"],
    solder: "none",
    specRev: 1,
    checks: [
      { id: "rating", text: "The small print on the adapter lists 5V and 3A together" },
      { id: "plug", text: "It ends in a USB-C plug, or you have the cable for it" },
    ],
  },
  "esp32s3-waveshare": {
    mustMatch: [
      "Model: Waveshare ESP32-S3-DEV-KIT-N8R8-M. ESP32-S3-DEV-KIT-N16R8-M fits too",
      "The name ends in -M: its two rows of pins are already soldered",
      "One USB-C port, in the middle of a short end",
      size("esp32s3-waveshare"),
    ],
    rejectIf: [
      "The name doesn't end in -M: its pins come loose and have to be soldered",
      "It has two USB ports, or a Micro-USB port: that is another board, and it doesn't fit",
      "The memory is anything other than N8R8 or N16R8",
    ],
    solder: "none",
    specRev: 1,
    checks: [
      { id: "usb-c", text: "It has one USB-C port, in the middle of a short end" },
      { id: "memory", text: "The board, the bag or the order says N8R8 or N16R8" },
      { id: "headers", text: "Both long edges have pins, already soldered" },
      { id: "size", text: "It measures about 63.3 × 25.4 mm, and has a small hole in each corner" },
    ],
  },
  "button-adafruit-4431": {
    mustMatch: ["Model: Adafruit 4431, STEMMA Wired Tactile Push-Button, a pack of five (you need one)", "A round cap on a small board with two holes and a white socket", size("button-adafruit-4431")],
    rejectIf: ["It is a loose button without a board: it needs soldering, and the holder doesn't fit it"],
    solder: "none",
    specRev: 1,
    checks: [
      { id: "cap", text: "A round cap is on the button" },
      { id: "size", text: "Its board measures about 20.8 × 27.8 mm" },
      { id: "socket", text: "It has a white three-pin socket on the same side as the button" },
    ],
  },
  "cable-jst-ph3": {
    mustMatch: ["Model: Adafruit 3894, or any JST PH 2 mm three-pin cable with female plugs", "The other end: three separate plugs with holes", "Length: 20 cm"],
    rejectIf: ["It ends in bare pins (male), like the cables in the button's pack: they don't go on the board's pins"],
    solder: "none",
    specRev: 1,
    checks: [
      { id: "ends", text: "One end clicks into the button's socket; the other end is three plugs with holes" },
      { id: "colours", text: "Its wires are white, red and black" },
    ],
  },
  "buzzer-ps1240": {
    mustMatch: ["Model: TDK PS1240P02BT (Adafruit sells it as product 160)", "Type: piezo buzzer without its own electronics (passive)", "Two legs about 15 mm long", size("buzzer-ps1240")],
    rejectIf: ["The listing says active buzzer: it plays only one sound", "It is a magnetic buzzer: it can draw more than the board's pin can give"],
    solder: "none",
    specRev: 1,
    checks: [
      { id: "model", text: "The bag or the order says PS1240" },
      { id: "size", text: "It is round and about 12 mm across" },
      { id: "legs", text: "It has two long legs, and a jumper wire's plug stays on them when you pull gently" },
    ],
  },
  "charger-usbc-5v": {
    mustMatch: ["Any USB-C phone charger that gives 5 V and 1 A or more", "A USB-C plug, or a socket and a cable"],
    rejectIf: ["Its 5 V output is under 1 A"],
    solder: "none",
    specRev: 1,
    checks: [
      { id: "rating", text: "The small print on the charger lists 5V with 1A or more" },
      { id: "plug", text: "It ends in a USB-C plug, or you have the cable for it" },
    ],
  },
};

/** The buying spec for a part, or null for a part without one. A spec is not an approval (see `approved` in parts.ts). */
export const partSpec: (id: PartId) => PartSpec | null = (id) => SPECS[id] ?? null;
