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
  /** Extra free space on the facing side, in mm, for plug-on wire housings (Dupont jumpers on the hub's headers). */
  headroom?: number;
};
/** Supply rail the part draws from, with typical and worst-case current in mA. */
export type PowerSpec = { rail: "5V" | "3V3"; typicalMa: number; peakMa: number };

export type Part = {
  id: PartId;
  name: string;
  /** "power": passive parts that carry the supply current but draw none themselves (USB-C input, power hub). */
  category: "board" | "display" | "audio" | "input" | "motion" | "power" | "consumable";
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
  /** How sure the size is: read off its maker's drawing, or worked out from pictures and the seller's words. */
  sizeFrom?: "drawing" | "estimate";
  /** Only approved parts are offered for new designs; unapproved ones stay so built designs still resolve. */
  approved: boolean;
  placement?: PlacementRule;
  power?: PowerSpec;
  /** Header pins per rail that wires can push onto (the power hub). */
  ports?: { "5V": number; "3V3": number; GND: number };
};

export const PARTS: Part[] = [
  {
    /**
     * Power: typical 100 mA and peak 340 mA with Wi-Fi on. Source: Espressif ESP32-S3 datasheet (Wi-Fi TX current, 802.11b ~20 dBm)
     * and the DevKitC-1 user guide. The board is powered from the power hub through its 5V pin (HUB-5V → board 5V), not from its
     * own USB-C port: each port reaches the 5V pin through a 1N5819HW diode rated 1 A, under the bot's 2.4 A budget. Its own USB-C
     * port is for Install only; the same diodes stop the hub's 5V flowing back into a computer plugged in there. The 3V3 pin
     * (SGM2212-3.3 regulator, 800 mA) feeds the hub's 3V3 rail, the only 3V3 supply in the bot.
     */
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
    approved: false,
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
    approved: false,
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
    approved: false,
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
    price: 4,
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
    /** Never in a new design by itself: only a swap the builder chose (doc.substitutes) puts it in a parts list. */
    approved: false,
    placement: { zones: ["head-front", "front-window"], facing: "out", clearance: 2, opening: true, priority: 10 },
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
    approved: false,
    placement: { zones: ["head-front", "front-window"], facing: "out", clearance: 2, opening: true, priority: 10 },
    power: { rail: "3V3", typicalMa: 60, peakMa: 80 },
  },
  {
    /** Power: typical 50 mA, peak 250 mA into the 1 W speaker. Source: Analog Devices (Maxim) MAX98357A datasheet (quiescent 2.4 mA at 3.7 V; 3.2 W into 4 Ohm at 5 V), peak scaled to 1 W into 8 Ohm at about 90 percent efficiency. */
    id: "amp-max98357a",
    name: "MAX98357A I²S amplifier board (pins and terminal soldered)",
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
    price: 6.99,
    search: "MAX98357A I2S amplifier pre-soldered headers screw terminal",
    aliSearch: "MAX98357A I2S soldered header terminal",
    wireColors: { BCLK: "purple", LRC: "purple", DIN: "purple" },
    approved: true,
    // Beside its speaker first: the speaker leads screw into the amp's terminals.
    placement: { zones: ["right-wall", "floor", "back-wall"], facing: "inside", clearance: 2, opening: false, priority: 40 },
    power: { rail: "5V", typicalMa: 50, peakMa: 250 },
  },
  {
    /** Power: driven by the amp; its draw is counted on the amp. Source: 28 mm 8 Ohm 1 W speaker listings (rated 1 W). */
    id: "speaker-28mm",
    name: "28 mm 8 Ω speaker with wires (PUI AS02808MR-LW152-R)",
    category: "audio",
    size: [28, 28, 5],
    mountHoles: [],
    cutouts: [{ face: "right", shape: "circle", w: 24, h: 24, offset: [0, 0] }],
    // No board pins: its two wires screw into the amplifier's terminals.
    pins: [],
    voltage: 5,
    price: 4,
    search: "PUI Audio AS02808MR-LW152-R speaker 28mm 8 ohm",
    aliSearch: "28mm 8ohm speaker",
    wireColors: {},
    approved: true,
    placement: { zones: ["right-wall", "left-wall"], facing: "out", clearance: 2, opening: true, priority: 40 },
    power: { rail: "5V", typicalMa: 0.1, peakMa: 0.1 },
  },
  {
    /** Power: typical 1.4 mA, peak 2 mA. Source: TDK InvenSense INMP441 datasheet (supply current 1.4 mA at 1.8-3.3 V). */
    id: "mic-inmp441",
    name: "INMP441 I²S microphone board (pins soldered)",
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
    price: 9.99,
    search: "INMP441 I2S microphone module pre-soldered pins",
    aliSearch: "INMP441 soldered pin header",
    wireColors: { SCK: "white", WS: "white", SD: "white" },
    approved: true,
    placement: { zones: ["right-wall", "left-wall"], facing: "out", clearance: 1, opening: true, priority: 50 },
    power: { rail: "3V3", typicalMa: 1.4, peakMa: 2 },
  },
  {
    /**
     * The bot's power input: a USB-C receptacle breakout with 5.1 kOhm pull-downs on CC1 and CC2, so a USB-C charger (C-to-C
     * cable as well as A-to-C) turns on 5 V, and a 2-way screw terminal for VBUS and GND. Off the shelf and solder-free.
     * Circuit and rating: the 5.1 kOhm CC pull-downs mark it as a power sink (USB Type-C spec; the same circuit as the Pololu
     * #2585 and SparkFun BOB-15100 breakouts, which state 5.1 kOhm pull-downs and up to 3 A from a 3 A source). The current is
     * set by the charger: a 5V 3A adapter gives 3 A. Store listings vary: buy one that names the 5.1k resistors (or says it works
     * with C-to-C cables) and a 3 A rating. Size is nominal, not read from a datasheet; verify with calipers.
     * Wiring: VBUS_OUT → hub 5V_IN, GND_OUT → hub GND_IN, both screw terminals (strip the two wires' ends). The adapter plugs in
     * here, through the back wall. Power: it draws nothing itself; the 2400 mA budget is the current through this part.
     */
    id: "usbc-power-in",
    name: "USB-C power input (screw terminals, 5.1k CC resistors)",
    category: "power",
    size: [20, 22, 12],
    mountHoles: [],
    cutouts: [{ face: "back", shape: "rect", w: 10, h: 4.5, offset: [0, 0] }],
    pins: [
      { name: "VBUS_OUT", kind: "power" },
      { name: "GND_OUT", kind: "gnd" },
    ],
    voltage: 5,
    price: 3,
    search: "USB-C female breakout screw terminal 5.1k",
    aliSearch: "type-c female screw terminal 5.1K",
    wireColors: {},
    approved: false,
    placement: { zones: ["back-wall"], facing: "out", clearance: 2, opening: true, priority: 25 },
    power: { rail: "5V", typicalMa: 0, peakMa: 0 },
  },
  {
    /**
     * Power hub: a passive power distribution board, no regulator. A screw-terminal input for 5V and GND, fed by the USB-C
     * power input, and three rows of 2.54 mm male header pins, one row per rail (5V, 3V3, GND), so the kit's female Dupont
     * jumpers push straight on. Off the shelf and solder-free (headers fitted).
     * Circuit: USB-C input VBUS → 5V_IN screw terminal → 5V row; GND likewise. One 5V pin feeds the board's 5V pin (the board
     * is powered from here), one GND pin goes to the board's GND, and one 3V3 pin takes the board's 3V3 output: the 3V3 row
     * is fed by the board's regulator, never by the 5V input. Every other part's VCC and GND push onto these rows, so no two
     * parts share a board pin.
     * Rating: 2.54 mm square-post headers carry 3 A per pin (e.g. Samtec TSW / Amphenol FCI BergStik data sheets) and 5.08 mm
     * screw terminals 10 A or more; buy a board whose listing states at least 3 A on the 5V rail. Ports (8 per rail) and size
     * are nominal for a 3 × 8 header board, not read from one data sheet; verify before printing. Clearance: Dupont housings
     * stand about 14 mm above the header, so the placer keeps 15 mm free above it (headroom).
     * Store words: "power distribution board 2.54 pin header 5V 3.3V GND screw terminal".
     */
    id: "power-hub",
    name: "Power distribution board (5V, 3V3, GND pin headers)",
    category: "power",
    size: [40, 30, 12],
    mountHoles: [],
    cutouts: [],
    pins: [
      { name: "5V_OUT", kind: "power" },
      { name: "3V3_IN", kind: "power" },
      { name: "GND_OUT", kind: "gnd" },
    ],
    voltage: 5,
    price: 4,
    search: "power distribution board 2.54 pin header 5V 3.3V GND screw terminal",
    aliSearch: "power distribution board pin header 5V 3.3V GND terminal",
    wireColors: {},
    approved: false,
    placement: { zones: ["floor"], facing: "up", clearance: 2, opening: false, priority: 30, headroom: 15 },
    power: { rail: "5V", typicalMa: 0, peakMa: 0 },
    ports: { "5V": 8, "3V3": 8, GND: 8 },
  },
  {
    /** The bot's only supply: any USB-C wall adapter rated 5V 3A (15 W), plugged into the USB-C power input at the back. Not a laptop port: those give 0.5-1.5 A. */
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
    approved: false,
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
    price: 9.95,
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
  {
    /**
     * The board new designs are made for: its pins already soldered (the "-M" at the end of the name), four corner holes and
     * one USB-C port in the middle of a short end. Outline, holes and pin rows are from its maker's drawing; the heights and how
     * far the port sticks out are read off pictures (src/geometry/kit/layout.ts).
     * Power: typical 100 mA, peak 340 mA with Wi-Fi on (Espressif ESP32-S3 datasheet). The whole bot is powered through this
     * port: a 1 A diode on the board passes the 5 V on to the 5V pin, and USB_BUDGET_MA in src/derive/budgets.ts stays well
     * under it. The port has the resistors a USB-C to USB-C cable needs.
     */
    id: "esp32s3-waveshare",
    name: "ESP32-S3-DEV-KIT-N8R8-M board",
    category: "board",
    size: [63.3, 25.4, 13.6],
    sizeFrom: "drawing",
    mountHoles: [
      { x: -29.85, y: -10.9, d: 1.6 },
      { x: 29.85, y: -10.9, d: 1.6 },
      { x: -29.85, y: 10.9, d: 1.6 },
      { x: 29.85, y: 10.9, d: 1.6 },
    ],
    cutouts: [{ face: "back", shape: "rect", w: 13.5, h: 7.5, offset: [0, 0] }],
    pins: [],
    voltage: 3.3,
    price: 10.99,
    search: "Waveshare ESP32-S3-DEV-KIT-N8R8-M",
    aliSearch: "Waveshare ESP32-S3-DEV-KIT-N8R8-M",
    wireColors: {},
    approved: true,
    placement: { zones: ["floor"], facing: "up", clearance: 0, opening: true, priority: 0 },
    power: { rail: "5V", typicalMa: 100, peakMa: 340 },
  },
  {
    /**
     * Waveshare 2.4inch LCD Module (SKU 18366). Outline, holes and picture area are from its maker's drawing. The picture's
     * place on the board is measured off that drawing's image. Its thickness is from the 2.0 inch sister screen: the holder
     * takes 3.5 to 5 mm. Its socket is on the back, on the right seen from the front; the cable in the box ends in eight
     * separate female plugs, so it needs no jumper wires. Power: as the older 2.4 inch screen.
     */
    id: "ips-2.4-ili9341",
    name: "Waveshare 2.4inch LCD Module (ILI9341, 240×320)",
    category: "display",
    size: [70.5, 43.3, 4],
    sizeFrom: "drawing",
    mountHoles: [
      { x: -32.75, y: -19.15, d: 3 },
      { x: 32.75, y: -19.15, d: 3 },
      { x: -32.75, y: 19.15, d: 3 },
      { x: 32.75, y: 19.15, d: 3 },
    ],
    cutouts: [{ face: "front", shape: "rect", w: 48.96, h: 36.72, offset: [2.3, 0.5] }],
    pins: [
      { name: "VCC", kind: "power" },
      { name: "GND", kind: "gnd" },
      { name: "DIN", kind: "gpio" },
      { name: "CLK", kind: "gpio" },
      { name: "CS", kind: "gpio" },
      { name: "DC", kind: "gpio" },
      { name: "RST", kind: "gpio" },
      { name: "BL", kind: "gpio" },
    ],
    voltage: 3.3,
    price: 10.99,
    search: "Waveshare 2.4inch LCD Module ILI9341",
    aliSearch: "Waveshare 2.4inch LCD Module",
    /** The colours of the cable in its box, from its maker's picture. Another batch may differ, so the words go by the labels. */
    wireColors: { VCC: "purple", GND: "white", DIN: "green", CLK: "orange", CS: "yellow", DC: "blue", RST: "brown", BL: "grey" },
    extra: { visW: 48.96, visH: 36.72, visOffX: 2.3, visOffY: 0.5, pinSide: 1, centred: 1 },
    approved: true,
    placement: { zones: ["head-front", "front-window"], facing: "out", clearance: 0, opening: true, priority: 10 },
    power: { rail: "3V3", typicalMa: 60, peakMa: 80 },
  },
  {
    /** Adafruit 4431: a button with its cap on a small board with two holes and a socket for a cable, five in a pack. Sizes from its maker's 3D model. Power: pull-up current only. */
    id: "button-adafruit-4431",
    name: "Adafruit STEMMA wired button (product 4431, 5-pack)",
    category: "input",
    size: [20.8, 27.8, 14.1],
    sizeFrom: "drawing",
    mountHoles: [
      { x: -7.4, y: 11.5, d: 3.2 },
      { x: 7.4, y: 11.5, d: 3.2 },
    ],
    cutouts: [{ face: "top", shape: "circle", w: 12.4, h: 12.4, offset: [0, 0] }],
    pins: [
      { name: "white", kind: "gpio" },
      { name: "black", kind: "gnd" },
    ],
    voltage: 3.3,
    price: 7.5,
    search: "Adafruit 4431 STEMMA wired tactile push-button pack",
    aliSearch: "Adafruit 4431",
    wireColors: { white: "white" },
    extra: { capFromEdge: 9 },
    approved: true,
    placement: { zones: ["head-inside"], facing: "up", clearance: 0, opening: true, priority: 60 },
    power: { rail: "3V3", typicalMa: 0.1, peakMa: 0.4 },
  },
  {
    /** The cables in the button's pack end in pins, which do not go on the board's pins. This one ends in female plugs. */
    id: "cable-jst-ph3",
    name: "Adafruit STEMMA cable with female plugs (3 wires, product 3894)",
    category: "consumable",
    size: [0, 0, 0],
    mountHoles: [],
    cutouts: [],
    pins: [],
    voltage: 3.3,
    price: 1.25,
    search: "Adafruit 3894 JST PH 2mm 3-pin to female socket cable 200mm",
    aliSearch: "JST PH2.0 3 pin to dupont female cable 20cm",
    wireColors: {},
    approved: true,
  },
  {
    /** TDK PS1240P02BT, a piezo buzzer (Adafruit product 160). No + or −. Size from its maker's datasheet. Power: a few mA, driven by a signal pin. */
    id: "buzzer-ps1240",
    name: "TDK PS1240P02BT buzzer (Adafruit product 160)",
    category: "audio",
    size: [12.2, 12.2, 6.5],
    sizeFrom: "drawing",
    mountHoles: [],
    cutouts: [{ face: "left", shape: "circle", w: 3, h: 3, offset: [0, 0] }],
    pins: [
      { name: "leg 1", kind: "pwm" },
      { name: "leg 2", kind: "gnd" },
    ],
    voltage: 3.3,
    price: 1.5,
    search: "TDK PS1240P02BT piezo buzzer Adafruit 160",
    aliSearch: "PS1240P02BT piezo buzzer",
    wireColors: { "leg 1": "orange" },
    approved: true,
    placement: { zones: ["left-wall"], facing: "out", clearance: 0, opening: true, priority: 70 },
    power: { rail: "3V3", typicalMa: 3, peakMa: 10 },
  },
  {
    /** Any charger of 1 A or more: the bot draws under 500 mA. It plugs into the board's own USB-C port with the cable the software is installed with. */
    id: "charger-usbc-5v",
    name: "USB-C phone charger (5V, 1A or more)",
    category: "consumable",
    size: [0, 0, 0],
    mountHoles: [],
    cutouts: [],
    pins: [],
    voltage: 5,
    price: 8.74,
    search: "USB-C charger 5V 3A 15W",
    aliSearch: "USB C charger 5V 3A",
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
