import type { PartId } from "@/model/ids";

export type Face = "front" | "back" | "top" | "bottom" | "left" | "right";
export type Cutout = { face: Face; shape: "rect" | "circle"; w: number; h: number; offset: [number, number] };
export type PinKind = "power" | "gnd" | "i2c-sda" | "i2c-scl" | "gpio" | "pwm";
/** Where a part may sit inside the printed body. */
export type ZoneName = "head-front" | "head-inside" | "floor" | "left-wall" | "right-wall" | "back-wall" | "front-window";
export type PlacementRule = {
  /** Zones the part may use, in order of preference; the style decides which of them exist. */
  zones: ZoneName[];
  facing: "out" | "up" | "inside";
  /** Free space kept around the part, in mm. */
  clearance: number;
  /** True when the part needs a hole through the shell. */
  opening: boolean;
  /** Lower is placed first. */
  priority: number;
};
/** Supply rail the part draws from, with typical and worst-case current in mA. */
export type PowerSpec = { rail: "5V" | "3V3"; typicalMa: number; peakMa: number };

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
  /** Only approved parts are offered for new designs; unapproved ones stay so built designs still resolve. */
  approved: boolean;
  placement?: PlacementRule;
  power?: PowerSpec;
};

export const PARTS: Part[] = [
  {
    /** Power: 5V in over USB-C; typical 100 mA and peak 340 mA with Wi-Fi on. Source: Espressif ESP32-S3 datasheet (Wi-Fi TX current, 802.11b ~20 dBm) and the DevKitC-1 user guide. The 3V3 peripherals draw from this board's regulator. */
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
    approved: true,
    placement: { zones: ["floor"], facing: "inside", clearance: 3, opening: true, priority: 0 },
    power: { rail: "5V", typicalMa: 100, peakMa: 340 },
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
    approved: false,
  },
  {
    /** Power: typical 20 mA, peak 30 mA. Source: generic 12 mm passive buzzer datasheets (rated current 30 mA max at 3.3 V drive). */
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
    approved: true,
    placement: { zones: ["left-wall", "back-wall"], facing: "out", clearance: 1, opening: true, priority: 70 },
    power: { rail: "3V3", typicalMa: 20, peakMa: 30 },
  },
  {
    /** Power: pull-up current only: typical 3.3 V / 45 kOhm (ESP32-S3 internal pull-up, datasheet), peak 3.3 V / 10 kOhm (external pull-up). */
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
    approved: true,
    placement: { zones: ["head-inside", "back-wall"], facing: "up", clearance: 1, opening: true, priority: 60 },
    power: { rail: "3V3", typicalMa: 0.1, peakMa: 0.4 },
  },
  {
    /** Power: typical 100 mA moving unloaded, peak 650 mA at stall. Source: TowerPro SG90 datasheet (stall ~650 mA, idle ~10 mA); peak is the conservative stall figure. */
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
    approved: true,
    placement: { zones: ["floor"], facing: "up", clearance: 2, opening: false, priority: 20 },
    power: { rail: "5V", typicalMa: 100, peakMa: 650 },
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
    approved: false,
  },
  {
    /**
     * Generic 2.4" IPS ST7789 240x320 SPI module, no touch panel, no SD slot. Source: nominal values,
     * not read from a datasheet (board 70 x 43 x 4.6 incl. glass, visible 48.96 x 36.72 centred, header on
     * the left, $10); verify with calipers against the module you buy. BLK must be a switched backlight
     * input; if the board has no switchable BLK, wire BLK to 3V3 instead.
     * Power: typical 60 mA, peak 80 mA, almost all backlight. Source: Sitronix ST7789V datasheet (logic only a few mA) and typical 2.4 inch module listings (white LED backlight, 4 x 15 mA at full brightness).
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
    search: "2.4 inch IPS LCD ST7789 240x320 SPI",
    aliSearch: "2.4 inch IPS ST7789 240x320",
    wireColors: { SCL: "yellow", SDA: "blue", CS: "green", DC: "green", RES: "green", BLK: "green" },
    /** Visible area and its centre relative to the board centre (landscape, mm); pinSide -1 = header on the left, +1 = right. */
    extra: { visW: 48.96, visH: 36.72, visOffX: 0, visOffY: 0, pinSide: -1 },
    approved: true,
    placement: { zones: ["head-front", "front-window"], facing: "out", clearance: 2, opening: true, priority: 10 },
    power: { rail: "3V3", typicalMa: 60, peakMa: 80 },
  },
  {
    /** Power: typical 50 mA, peak 250 mA into the 1 W speaker. Source: Analog Devices (Maxim) MAX98357A datasheet (quiescent 2.4 mA at 3.7 V; 3.2 W into 4 Ohm at 5 V), peak scaled to 1 W into 8 Ohm at about 90 percent efficiency. */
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
    approved: true,
    placement: { zones: ["floor", "back-wall"], facing: "inside", clearance: 2, opening: false, priority: 40 },
    power: { rail: "5V", typicalMa: 50, peakMa: 250 },
  },
  {
    /** Power: driven by the amp; its draw is counted on the amp. Source: 28 mm 8 Ohm 1 W speaker listings (rated 1 W). */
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
    approved: true,
    placement: { zones: ["right-wall", "left-wall"], facing: "out", clearance: 2, opening: true, priority: 40 },
    power: { rail: "5V", typicalMa: 0.1, peakMa: 0.1 },
  },
  {
    /** Power: typical 1.4 mA, peak 2 mA. Source: TDK InvenSense INMP441 datasheet (supply current 1.4 mA at 1.8-3.3 V). */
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
    approved: true,
    placement: { zones: ["right-wall", "left-wall"], facing: "out", clearance: 1, opening: true, priority: 50 },
    power: { rail: "3V3", typicalMa: 1.4, peakMa: 2 },
  },
  {
    /**
     * Power hub: a set of 4 WAGO 221-415 lever connectors (5 ports each), one for 5V, one for 3V3 and two for GND joined by
     * a short wire, so no two parts share a board pin. Off the shelf and solder-free: wires are clamped under the levers.
     * Rating: 32 A / 450 V (IEC 60664), 20 A / 600 V (UL 486C), conductors 0.2-4 mm² solid or stranded, 0.14-4 mm²
     * fine-stranded, 11 mm strip length. Source: WAGO 221-415 data sheet (wago.com/221-415). Size: nominal 29.9 × 18.6 ×
     * 8.3 mm per connector from that data sheet, laid 2 wide and 2 high, levers up, wires entering from one long side;
     * verify with calipers. Store words: "WAGO 221-415 lever connector".
     *
     * 5V source: NOT the board's 5V pin. The ESP32-S3-DevKitC-1 joins each USB port's VBUS to its 5V pin through a
     * 1N5819HW Schottky diode (D1, D7; Espressif DevKitC-1 v1.1 schematic), rated 1 A average forward current (Diodes Inc.
     * 1N5819HW data sheet), well under the 2.4 A budget. So the adapter feeds the hub's 5V_IN and GND_IN straight from its
     * USB-C input, and the hub-to-board 5V and GND wires power the board from the hub (current flows hub → board; the board's
     * diodes stop it reaching a computer on the USB port). The board's 3V3 pin feeds only the 3V3 rail, from its SGM2212-3.3
     * regulator (800 mA), far above that rail's draw. Power: the hub itself draws nothing.
     */
    id: "power-hub",
    name: "Power hub: 4 WAGO 221-415 lever connectors",
    category: "consumable",
    size: [60, 19, 17],
    mountHoles: [],
    cutouts: [],
    pins: [
      { name: "5V_IN", kind: "power" },
      { name: "3V3_IN", kind: "power" },
      { name: "GND_IN", kind: "gnd" },
    ],
    voltage: 5,
    price: 4,
    search: "WAGO 221-415 lever connector",
    aliSearch: "WAGO 221-415",
    wireColors: {},
    approved: true,
    placement: { zones: ["floor"], facing: "up", clearance: 2, opening: false, priority: 30 },
    power: { rail: "5V", typicalMa: 0, peakMa: 0 },
  },
  {
    /** The bot's only supply: any USB-C wall adapter rated 5V 3A (15 W). Not a laptop port: those give 0.5-1.5 A. */
    id: "adapter-usbc-5v3a",
    name: "USB-C power adapter, 5V 3A",
    category: "consumable",
    size: [0, 0, 0],
    mountHoles: [],
    cutouts: [],
    pins: [],
    voltage: 5,
    price: 8,
    search: "USB-C power adapter 5V 3A",
    aliSearch: "USB C charger 5V 3A",
    wireColors: {},
    approved: true,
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
    approved: true,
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
    approved: true,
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
