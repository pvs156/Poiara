import type { PartId } from "@/model/ids";

export type Face = "front" | "back" | "top" | "bottom" | "left" | "right";
export type Cutout = { face: Face; shape: "rect" | "circle"; w: number; h: number; offset: [number, number] };
export type PinKind = "power" | "gnd" | "i2c-sda" | "i2c-scl" | "gpio" | "pwm";
export type Part = {
  id: PartId;
  name: string;
  category: "board" | "display" | "audio" | "input" | "motion" | "consumable";
  /** x = width, y = depth, z = height in mm. Datasheet values: verify with calipers before printing. */
  size: [number, number, number];
  mountHoles: { x: number; y: number; d: number }[];
  cutouts: Cutout[];
  pins: { name: string; kind: PinKind }[];
  voltage: 3.3 | 5;
  price: number;
  /** Store search words for Amazon; links come from `buyLinks(part, country)` in regions.ts. */
  search: string;
  /** Search words for AliExpress. */
  aliSearch: string;
  wireColors: Record<string, string>;
  extra?: Record<string, number>;
};

export const PARTS: Part[] = [
  {
    id: "esp32s3-devkitc1",
    name: "ESP32-S3 DevKitC-1 board",
    category: "board",
    size: [69, 26, 13],
    mountHoles: [],
    cutouts: [{ face: "back", shape: "rect", w: 10, h: 5, offset: [0, 0] }],
    pins: [],
    voltage: 3.3,
    price: 15,
    search: "ESP32-S3-DevKitC-1 N8R8",
    aliSearch: "ESP32-S3-DevKitC-1",
    wireColors: {},
  },
  {
    id: "oled-1.3-sh1106",
    name: '1.3" I²C OLED display (SH1106, 128×64)',
    category: "display",
    size: [35.4, 33.5, 4],
    mountHoles: [
      { x: -15.2, y: -14.2, d: 2.5 },
      { x: 15.2, y: -14.2, d: 2.5 },
      { x: -15.2, y: 14.2, d: 2.5 },
      { x: 15.2, y: 14.2, d: 2.5 },
    ],
    cutouts: [{ face: "front", shape: "rect", w: 30, h: 15, offset: [0, 2] }],
    pins: [
      { name: "VCC", kind: "power" },
      { name: "GND", kind: "gnd" },
      { name: "SDA", kind: "i2c-sda" },
      { name: "SCL", kind: "i2c-scl" },
    ],
    voltage: 3.3,
    price: 7,
    search: "1.3 inch I2C OLED SH1106 128x64",
    aliSearch: "1.3 inch OLED I2C SH1106",
    wireColors: {},
  },
  {
    id: "buzzer-passive-12mm",
    name: "Passive buzzer 12 mm",
    category: "audio",
    size: [12, 12, 9.5],
    mountHoles: [],
    cutouts: [{ face: "left", shape: "circle", w: 3, h: 3, offset: [0, 0] }],
    pins: [
      { name: "+", kind: "pwm" },
      { name: "-", kind: "gnd" },
    ],
    voltage: 3.3,
    price: 1,
    search: "passive buzzer 12mm 3.3V",
    aliSearch: "passive buzzer 12mm",
    wireColors: { "+": "orange" },
  },
  {
    id: "button-tact-12mm",
    name: "Tactile push button 12×12 mm",
    category: "input",
    size: [12, 12, 7.3],
    mountHoles: [],
    cutouts: [{ face: "top", shape: "circle", w: 12.5, h: 12.5, offset: [0, 0] }],
    pins: [
      { name: "A", kind: "gpio" },
      { name: "B", kind: "gnd" },
    ],
    voltage: 3.3,
    price: 0.5,
    search: "12x12 tactile push button cap",
    aliSearch: "12x12x7.3 tactile switch",
    wireColors: { A: "green" },
  },
  {
    id: "servo-sg90",
    name: "SG90 micro servo",
    category: "motion",
    size: [22.8, 12.2, 22.7],
    mountHoles: [
      { x: -13.9, y: 0, d: 2 },
      { x: 13.9, y: 0, d: 2 },
    ],
    cutouts: [],
    pins: [
      { name: "Signal", kind: "pwm" },
      { name: "V+", kind: "power" },
      { name: "GND", kind: "gnd" },
    ],
    voltage: 5,
    price: 3,
    search: "SG90 micro servo",
    aliSearch: "SG90 servo",
    wireColors: { Signal: "orange" },
    extra: { tabSpan: 32.2, hornAxisFromTabEnd: 5.9, tabHeightFromBottom: 15.9 },
  },
  {
    id: "ips-1.69-st7789",
    name: '1.69" IPS colour screen (ST7789, 240×280)',
    category: "display",
    size: [31.5, 39, 4.5],
    mountHoles: [],
    cutouts: [{ face: "front", shape: "rect", w: 27.97, h: 32.63, offset: [0, 0] }],
    pins: [
      { name: "VCC", kind: "power" },
      { name: "GND", kind: "gnd" },
      { name: "SCL", kind: "gpio" },
      { name: "SDA", kind: "gpio" },
      { name: "RES", kind: "gpio" },
      { name: "DC", kind: "gpio" },
      { name: "CS", kind: "gpio" },
      { name: "BLK", kind: "gpio" },
    ],
    voltage: 3.3,
    price: 8,
    search: "1.69 inch IPS LCD ST7789 240x280 SPI",
    aliSearch: "1.69 inch ST7789 240x280",
    wireColors: { SCL: "yellow", SDA: "blue", CS: "green", DC: "green", RES: "green", BLK: "green" },
    /** Visible area of the panel, in mm. */
    extra: { viewW: 27.97, viewH: 32.63 },
  },
  {
    /**
     * Generic 2.4" IPS ST7789 240x320 SPI module, no touch panel, no SD slot. Source: nominal values,
     * not read from a datasheet (board 70 x 43 x 4.6 incl. glass, visible 48.96 x 36.72 centred, header on
     * the left, $10); verify with calipers against the module you buy. BLK must be a switched backlight
     * input; if the board has no switchable BLK, wire BLK to 3V3 instead.
     */
    id: "ips-2.4-st7789",
    name: '2.4" IPS colour screen (ST7789, 320×240)',
    category: "display",
    size: [70, 43, 4.6],
    mountHoles: [],
    cutouts: [{ face: "front", shape: "rect", w: 48.96, h: 36.72, offset: [0, 0] }],
    pins: [
      { name: "VCC", kind: "power" },
      { name: "GND", kind: "gnd" },
      { name: "SCL", kind: "gpio" },
      { name: "SDA", kind: "gpio" },
      { name: "RES", kind: "gpio" },
      { name: "DC", kind: "gpio" },
      { name: "CS", kind: "gpio" },
      { name: "BLK", kind: "gpio" },
    ],
    voltage: 3.3,
    price: 10,
    search: "2.4 inch IPS LCD ST7789 240x320 SPI no touch",
    aliSearch: "2.4 inch ST7789 240x320 IPS",
    wireColors: { SCL: "yellow", SDA: "blue", CS: "green", DC: "green", RES: "green", BLK: "green" },
    /** Visible area and its centre relative to the board centre (landscape, mm); pinSide -1 = header on the left, +1 = right. */
    extra: { visW: 48.96, visH: 36.72, visOffX: 0, visOffY: 0, pinSide: -1 },
  },
  {
    id: "amp-max98357a",
    name: "MAX98357A I²S amplifier board",
    category: "audio",
    size: [17.8, 19.4, 3],
    mountHoles: [],
    cutouts: [],
    pins: [
      { name: "VIN", kind: "power" },
      { name: "GND", kind: "gnd" },
      { name: "BCLK", kind: "gpio" },
      { name: "LRC", kind: "gpio" },
      { name: "DIN", kind: "gpio" },
    ],
    voltage: 5,
    price: 6,
    search: "MAX98357A I2S amplifier breakout",
    aliSearch: "MAX98357A I2S",
    wireColors: { BCLK: "purple", LRC: "purple", DIN: "purple" },
  },
  {
    id: "speaker-28mm",
    name: "28 mm 8 Ω speaker",
    category: "audio",
    size: [28, 28, 5],
    mountHoles: [],
    cutouts: [{ face: "right", shape: "circle", w: 24, h: 24, offset: [0, 0] }],
    // No board pins: its two wires screw into the amplifier's terminals.
    pins: [],
    voltage: 5,
    price: 2,
    search: "28mm 8 ohm 1W speaker",
    aliSearch: "28mm 8ohm speaker",
    wireColors: {},
  },
  {
    id: "mic-inmp441",
    name: "INMP441 I²S microphone board",
    category: "input",
    size: [14, 14, 3],
    mountHoles: [],
    cutouts: [{ face: "right", shape: "circle", w: 6, h: 6, offset: [0, 0] }],
    pins: [
      { name: "VDD", kind: "power" },
      { name: "GND", kind: "gnd" },
      { name: "L/R", kind: "gnd" },
      { name: "SCK", kind: "gpio" },
      { name: "WS", kind: "gpio" },
      { name: "SD", kind: "gpio" },
    ],
    voltage: 3.3,
    price: 4,
    search: "INMP441 I2S microphone module",
    aliSearch: "INMP441",
    wireColors: { SCK: "white", WS: "white", SD: "white" },
  },
  {
    id: "wires-dupont-ff-20",
    name: "Dupont jumper wires, female–female, 20 cm",
    category: "consumable",
    size: [0, 0, 0],
    mountHoles: [],
    cutouts: [],
    pins: [],
    voltage: 3.3,
    price: 0.1,
    search: "dupont jumper wires female female 20cm",
    aliSearch: "dupont jumper wire female female 20cm",
    wireColors: {},
  },
  {
    id: "screws-m2x8",
    name: "M2×8 mm self-tapping screws",
    category: "consumable",
    size: [0, 0, 0],
    mountHoles: [],
    cutouts: [],
    pins: [],
    voltage: 3.3,
    price: 0.05,
    search: "M2x8 self tapping screws",
    aliSearch: "M2x8 self tapping screw",
    wireColors: {},
  },
];

export function validateParts(parts: Part[]): void {
  const seen = new Set<string>();
  for (const p of parts) {
    if (seen.has(p.id)) throw new Error(`Duplicate part id: ${p.id}`);
    seen.add(p.id);
  }
}
validateParts(PARTS);

const byId = new Map(PARTS.map((p) => [p.id, p]));
export function getPart(id: PartId): Part {
  const p = byId.get(id);
  if (!p) throw new Error(`Unknown part: ${id}`);
  return p;
}
