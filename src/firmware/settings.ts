/**
 * The bot's settings image: what makes one universal firmware behave like this design.
 * Layout (4096 bytes): "PSET" · version 1 · JSON length (u16 LE) · CRC32 of the JSON (u32 LE) · JSON · 0xFF padding.
 * The firmware's settings_core.h reads exactly this; keep the two in step.
 */
import type { ProjectDoc } from "@/model/project";
import { FEATURE_IDS, type FeatureId, type PartId, type StyleId } from "@/model/ids";
import { NOD_RANGE } from "@/geometry/checks";
import { behaviorSettings, designTimeZone } from "@/behavior/settings";
import type { BehaviorImage } from "@/behavior/image";

export const SETTINGS_SIZE = 4096;
/** The `poiara` data partition in firmware/poiara/partitions.csv. */
export const SETTINGS_OFFSET = 0x310000;
/** nvs (Wi-Fi, reminders) and otadata: an install never writes here. End is exclusive. */
export const NVS_RANGE = { start: 0x9000, end: 0x10000 } as const;

/** The servo angles the nod geometry was checked for (90 ± NOD_RANGE). firmware/poiara/settings_core.h holds the same two numbers. */
export const SERVO_SAFE = { min: 90 + NOD_RANGE.min, max: 90 + NOD_RANGE.max } as const;

/** Clamps each end into SERVO_SAFE, then swaps if min ended up above max. `every` passes through. */
export function clampNod(n: { min: number; max: number; every: number }): { min: number; max: number; every: number } {
  const c = (v: number) => Math.min(SERVO_SAFE.max, Math.max(SERVO_SAFE.min, v));
  const a = c(n.min);
  const b = c(n.max);
  return { min: Math.min(a, b), max: Math.max(a, b), every: n.every };
}

const MAGIC = [0x50, 0x53, 0x45, 0x54]; // "PSET"
const VERSION = 1;
const HEADER = 11;

export type TftPins = { sck: number; mosi: number; cs: number; dc: number; rst: number; bl: number };
export type AmpPins = { bclk: number; lrc: number; din: number };
/** `lr`: the pin the microphone's L/R select is wired to, which the bot holds low. Left out when it goes to GND. */
export type MicPins = { sck: number; ws: number; sd: number; lr?: number };
export type DisplayKind = "oled-1.3" | "ips-1.69" | "ips-2.4" | "ips-2.4-ili9341";

/** Every field after `blink` is optional: a missing field means "not fitted", so older images still read. */
export type BotSettings = {
  features: FeatureId[];
  pins: { sda: number; scl: number; buzzer: number; button: number; servo: number; tft?: TftPins; amp?: AmpPins; mic?: MicPins };
  tz: string;
  name: string;
  nod: { min: number; max: number; every: number };
  blink: number;
  body?: StyleId;
  display?: DisplayKind;
  /** Behavior rules and quiet hours, in the short form of src/behavior/image.ts. */
  beh?: BehaviorImage;
  /** How the builder corrected the colour screen's picture on the bot's own page (ScreenLook bits in settings_core.h). */
  look?: number;
  /** The site's origin, for voice and speech. */
  server?: string;
  /** The bot's device key. It lives only in the bot's settings partition: never print or store it elsewhere. */
  device?: string;
};

const TZ: Record<string, string> = {
  "America/New_York": "EST5EDT,M3.2.0,M11.1.0",
  "America/Chicago": "CST6CDT,M3.2.0,M11.1.0",
  "America/Denver": "MST7MDT,M3.2.0,M11.1.0",
  "America/Phoenix": "MST7",
  "America/Los_Angeles": "PST8PDT,M3.2.0,M11.1.0",
  "America/Toronto": "EST5EDT,M3.2.0,M11.1.0",
  "Europe/London": "GMT0BST,M3.5.0/1,M10.5.0",
  "Europe/Dublin": "IST-1GMT0,M10.5.0,M3.5.0/1",
  "Europe/Paris": "CET-1CEST,M3.5.0,M10.5.0/3",
  "Europe/Berlin": "CET-1CEST,M3.5.0,M10.5.0/3",
  "Europe/Madrid": "CET-1CEST,M3.5.0,M10.5.0/3",
  "Europe/Amsterdam": "CET-1CEST,M3.5.0,M10.5.0/3",
  "Europe/Copenhagen": "CET-1CEST,M3.5.0,M10.5.0/3",
  "Asia/Kolkata": "IST-5:30",
  "Asia/Calcutta": "IST-5:30",
  "Asia/Singapore": "<+08>-8",
  "Asia/Tokyo": "JST-9",
  "Australia/Sydney": "AEST-10AEDT,M10.1.0,M4.1.0/3",
  // These three stopped changing their clocks in 2026 and stay on summer time (tz database 2026b, 2026c and 2026e).
  "America/Vancouver": "MST7",
  "America/Edmonton": "CST6",
  "America/Winnipeg": "EST5",
  "America/Halifax": "AST4ADT,M3.2.0,M11.1.0",
  "America/St_Johns": "NST3:30NDT,M3.2.0,M11.1.0",
  "America/Anchorage": "AKST9AKDT,M3.2.0,M11.1.0",
  "Pacific/Honolulu": "HST10",
  "America/Mexico_City": "CST6",
  "America/Bogota": "<-05>5",
  "America/Lima": "<-05>5",
  "America/Sao_Paulo": "<-03>3",
  "America/Argentina/Buenos_Aires": "<-03>3",
  "America/Buenos_Aires": "<-03>3",
  "America/Santiago": "<-04>4<-03>,M9.1.6/24,M4.1.6/24",
  "Europe/Lisbon": "WET0WEST,M3.5.0/1,M10.5.0",
  "Europe/Rome": "CET-1CEST,M3.5.0,M10.5.0/3",
  "Europe/Vienna": "CET-1CEST,M3.5.0,M10.5.0/3",
  "Europe/Brussels": "CET-1CEST,M3.5.0,M10.5.0/3",
  "Europe/Zurich": "CET-1CEST,M3.5.0,M10.5.0/3",
  "Europe/Stockholm": "CET-1CEST,M3.5.0,M10.5.0/3",
  "Europe/Oslo": "CET-1CEST,M3.5.0,M10.5.0/3",
  "Europe/Prague": "CET-1CEST,M3.5.0,M10.5.0/3",
  "Europe/Warsaw": "CET-1CEST,M3.5.0,M10.5.0/3",
  "Europe/Budapest": "CET-1CEST,M3.5.0,M10.5.0/3",
  "Europe/Athens": "EET-2EEST,M3.5.0/3,M10.5.0/4",
  "Europe/Helsinki": "EET-2EEST,M3.5.0/3,M10.5.0/4",
  "Europe/Kyiv": "EET-2EEST,M3.5.0/3,M10.5.0/4",
  "Europe/Kiev": "EET-2EEST,M3.5.0/3,M10.5.0/4",
  "Europe/Bucharest": "EET-2EEST,M3.5.0/3,M10.5.0/4",
  "Europe/Istanbul": "<+03>-3",
  "Europe/Moscow": "MSK-3",
  "Africa/Lagos": "WAT-1",
  "Africa/Johannesburg": "SAST-2",
  "Africa/Cairo": "EET-2EEST,M4.5.5/0,M10.5.4/24",
  "Africa/Nairobi": "EAT-3",
  "Asia/Jerusalem": "IST-2IDT,M3.4.4/26,M10.5.0",
  "Asia/Riyadh": "<+03>-3",
  "Asia/Tehran": "<+0330>-3:30",
  "Asia/Dubai": "<+04>-4",
  "Asia/Karachi": "PKT-5",
  "Asia/Dhaka": "<+06>-6",
  "Asia/Bangkok": "<+07>-7",
  "Asia/Ho_Chi_Minh": "<+07>-7",
  "Asia/Saigon": "<+07>-7",
  "Asia/Jakarta": "WIB-7",
  "Asia/Kuala_Lumpur": "<+08>-8",
  "Asia/Manila": "PST-8",
  "Asia/Shanghai": "CST-8",
  "Asia/Hong_Kong": "HKT-8",
  "Asia/Taipei": "CST-8",
  "Asia/Seoul": "KST-9",
  "Australia/Perth": "AWST-8",
  "Australia/Adelaide": "ACST-9:30ACDT,M10.1.0,M4.1.0/3",
  "Australia/Brisbane": "AEST-10",
  "Australia/Melbourne": "AEST-10AEDT,M10.1.0,M4.1.0/3",
  "Australia/Hobart": "AEST-10AEDT,M10.1.0,M4.1.0/3",
  "Pacific/Auckland": "NZST-12NZDT,M9.5.0,M4.1.0/3",
  UTC: "UTC0",
  "Etc/UTC": "UTC0",
};

/** The zones the bot's clock knows with their daylight-saving rules, by name. Older names for the same place are left out. */
const OLD_NAMES = ["Asia/Calcutta", "America/Buenos_Aires", "Europe/Kiev", "Asia/Saigon", "Etc/UTC"];
export const TIME_ZONES: string[] = Object.keys(TZ)
  .filter((z) => !OLD_NAMES.includes(z))
  .sort();
/** Whether the bot's clock knows this zone's daylight-saving rule (or that it has none). */
export const hasTimeZoneRule = (iana: string): boolean => Object.hasOwn(TZ, iana);

/** The zone's offset from UTC right now, in minutes (east positive), or null if the zone is unknown to Intl. */
function offsetMinutes(iana: string, now: Date): number | null {
  try {
    const name = new Intl.DateTimeFormat("en-US", { timeZone: iana, timeZoneName: "longOffset" }).formatToParts(now).find((p) => p.type === "timeZoneName")?.value ?? "";
    if (name === "GMT") return 0;
    const m = name.match(/^GMT([+-])(\d{2}):(\d{2})$/);
    return m ? (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) : null;
  } catch {
    return null;
  }
}

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * A POSIX TZ string for the bot. Known zones get their daylight-saving rules; any other zone gets its
 * current fixed offset (better than UTC, but without daylight saving: see timeZoneNote).
 */
export function posixTz(iana: string | undefined, now: Date = new Date()): string {
  if (!iana) return "UTC0";
  if (TZ[iana]) return TZ[iana];
  const off = offsetMinutes(iana, now);
  if (off === null || off === 0) return "UTC0";
  const sign = off > 0 ? "+" : "-";
  const h = Math.floor(Math.abs(off) / 60);
  const m = Math.abs(off) % 60;
  // POSIX counts west as positive, so the sign flips.
  return `<${sign}${pad(h)}${m ? pad(m) : ""}>${off > 0 ? "-" : ""}${h}${m ? `:${pad(m)}` : ""}`;
}

/** Null when the bot's clock will be exact; otherwise a plain warning for the Code and Install steps. */
export function timeZoneNote(iana: string | undefined, now: Date = new Date()): string | null {
  if (!iana || TZ[iana]) return null;
  const off = offsetMinutes(iana, now);
  if (off === null || off === 0) return null;
  const label = `UTC${off > 0 ? "+" : "-"}${pad(Math.floor(Math.abs(off) / 60))}:${pad(Math.abs(off) % 60)}`;
  return `Your time zone (${iana}) isn't in our list yet, so the bot's clock uses ${label} without daylight saving. You can set the exact rule on the bot's own page after it connects to Wi-Fi.`;
}

/** The colour screens, and what is printed next to their clock, data, select, command, reset and light pins. */
const COLOUR_SCREENS: { part: PartId; display: DisplayKind; labels: [string, string, string, string, string, string] }[] = [
  { part: "ips-2.4-ili9341", display: "ips-2.4-ili9341", labels: ["CLK", "DIN", "CS", "DC", "RST", "BL"] },
  { part: "ips-2.4-st7789", display: "ips-2.4", labels: ["SCL", "SDA", "CS", "DC", "RES", "BLK"] },
  { part: "ips-1.69-st7789", display: "ips-1.69", labels: ["SCL", "SDA", "CS", "DC", "RES", "BLK"] },
];

export type SettingsOptions = {
  /** The browser's IANA zone, turned into a POSIX string. A zone chosen in the design's behavior wins over it. */
  timeZone?: string;
  /** A POSIX TZ string as it is: wins over `timeZone` and the design's zone. */
  tz?: string;
  /** The bot's name: wins over the design's prompt. */
  name?: string;
  blink?: number;
  /** Clamped to the safe servo range. */
  nod?: { min: number; max: number; every: number };
  server?: string;
  device?: string;
};

/**
 * This design's settings image. `name`, `tz`, `blink` and `nod` carry what a builder changed on one robot; without
 * them the image is what it always was. behaviorSettings(project) is merged in before the server and the device key,
 * so only the install can set those two. The build pack passes the browser's zone and cannot know the design's, so the
 * design's zone is applied here.
 */
export function settingsFor(project: ProjectDoc, opts: SettingsOptions = {}): BotSettings {
  const on = new Set(project.features.filter((f) => f.enabled).map((f) => f.id));
  const fitted = new Set(project.parts.map((l) => l.partId));
  const pin = (partId: string, partPin: string) => {
    const a = project.pins.find((x) => x.partId === partId && x.partPin === partPin);
    return a ? Number(a.boardPin.replace("GPIO", "")) : -1;
  };
  const s: BotSettings = {
    features: FEATURE_IDS.filter((id) => on.has(id)),
    pins: {
      sda: pin("oled-1.3-sh1106", "SDA"),
      scl: pin("oled-1.3-sh1106", "SCL"),
      buzzer: fitted.has("buzzer-ps1240") ? pin("buzzer-ps1240", "leg 1") : pin("buzzer-passive-12mm", "+"),
      button: fitted.has("button-adafruit-4431") ? pin("button-adafruit-4431", "white") : pin("button-tact-12mm", "A"),
      servo: pin("servo-sg90", "Signal"),
    },
    tz: opts.tz ?? posixTz(designTimeZone(project, opts.timeZone ?? "")),
    name: (opts.name ?? project.prompt).trim().slice(0, 24).trim() || "Poiara",
    nod: clampNod(opts.nod ?? { min: 70, max: 110, every: 0 }),
    blink: opts.blink ?? 5,
    body: project.shell.styleId,
  };
  const tft = COLOUR_SCREENS.find((c) => fitted.has(c.part));
  if (tft) {
    const [sck, mosi, cs, dc, rst, bl] = tft.labels.map((label) => pin(tft.part, label));
    s.display = tft.display;
    s.pins.tft = { sck, mosi, cs, dc, rst, bl };
  } else if (fitted.has("oled-1.3-sh1106")) s.display = "oled-1.3";
  if (fitted.has("amp-max98357a"))
    s.pins.amp = { bclk: pin("amp-max98357a", "BCLK"), lrc: pin("amp-max98357a", "LRC"), din: pin("amp-max98357a", "DIN") };
  if (fitted.has("mic-inmp441")) {
    s.pins.mic = { sck: pin("mic-inmp441", "SCK"), ws: pin("mic-inmp441", "WS"), sd: pin("mic-inmp441", "SD") };
    const lr = pin("mic-inmp441", "L/R");
    if (lr >= 0) s.pins.mic.lr = lr;
  }
  const behavior = { ...behaviorSettings(project) };
  delete behavior.server;
  delete behavior.device;
  Object.assign(s, behavior);
  if (opts.server) s.server = opts.server;
  if (opts.device) s.device = opts.device;
  return s;
}

/** Which screen the bot drives. An image with no `display` field but I²C pins is an older OLED image. */
function displayOf(s: BotSettings): DisplayKind | null {
  if (s.display && COLOUR_SCREENS.some((c) => c.display === s.display) && s.pins.tft) return s.display;
  if (s.display === "oled-1.3" || (s.display === undefined && s.pins.sda >= 0)) return "oled-1.3";
  return null;
}

/** The firmware's boot line, character for character (settings_core.h prints the same). */
export function startupLine(s: BotSettings | null, version: string): string {
  if (!s) return `Poiara ${version} · Not set up yet: install again from Poiara`;
  const d = displayOf(s);
  const t = s.pins.tft;
  const tftPins = t ? `GPIO${t.sck}/${t.mosi}/${t.cs}/${t.dc}/${t.rst}/${t.bl}` : "";
  const display = d === "ips-2.4" ? `2.4in display on ${tftPins}` : d === "ips-2.4-ili9341" ? `2.4in display (ILI9341) on ${tftPins}` : d === "ips-1.69" ? `display on ${tftPins}` : d === "oled-1.3" ? `display on GPIO${s.pins.sda}/${s.pins.scl}` : "no display";
  return `Poiara ${version} · body ${s.body ?? "unknown"} · features: ${s.features.length ? s.features.join(", ") : "none"} · ${display}`;
}

let table: Uint32Array | null = null;
export function crc32(bytes: Uint8Array): number {
  if (!table) {
    table = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (const b of bytes) crc = table[(crc ^ b) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

export function encodeSettings(s: BotSettings): Uint8Array {
  const json = new TextEncoder().encode(JSON.stringify(s));
  if (json.length > SETTINGS_SIZE - HEADER) throw new Error("Settings are too big for the settings partition.");
  const out = new Uint8Array(SETTINGS_SIZE).fill(0xff);
  out.set(MAGIC, 0);
  out[4] = VERSION;
  const v = new DataView(out.buffer);
  v.setUint16(5, json.length, true);
  v.setUint32(7, crc32(json), true);
  out.set(json, HEADER);
  return out;
}

export function decodeSettings(bytes: Uint8Array): BotSettings | null {
  if (bytes.length < HEADER || MAGIC.some((m, i) => bytes[i] !== m) || bytes[4] !== VERSION) return null;
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const len = v.getUint16(5, true);
  if (len > SETTINGS_SIZE - HEADER || HEADER + len > bytes.length) return null;
  const json = bytes.slice(HEADER, HEADER + len);
  if (crc32(json) !== v.getUint32(7, true)) return null;
  try {
    const s = JSON.parse(new TextDecoder().decode(json)) as BotSettings;
    if (s && typeof s === "object" && s.nod && typeof s.nod === "object") s.nod = clampNod(s.nod);
    return s;
  } catch {
    return null;
  }
}

/** One plain line for the Code step: "Features: clock, face, nod · Display on GPIO8/9 · Servo on GPIO6". */
export function settingsSummary(s: BotSettings): string {
  const parts = [`Features: ${s.features.length ? s.features.join(", ") : "none"}`];
  if (s.pins.sda >= 0) parts.push(`Display on GPIO${s.pins.sda}/${s.pins.scl}`);
  if ((s.display === "ips-2.4" || s.display === "ips-2.4-ili9341") && s.pins.tft) {
    const t = s.pins.tft;
    parts.push(`2.4in display on GPIO${t.sck}/${t.mosi}/${t.cs}/${t.dc}/${t.rst}/${t.bl}`);
  } else if (s.pins.tft) parts.push(`Screen on GPIO${s.pins.tft.sck}/${s.pins.tft.mosi}/${s.pins.tft.cs}`);
  if (s.pins.servo >= 0) parts.push(`Servo on GPIO${s.pins.servo}`);
  if (s.pins.buzzer >= 0) parts.push(`Buzzer on GPIO${s.pins.buzzer}`);
  if (s.pins.button >= 0) parts.push(`Button on GPIO${s.pins.button}`);
  if (s.pins.amp) parts.push(`Speaker on GPIO${s.pins.amp.bclk}/${s.pins.amp.lrc}/${s.pins.amp.din}`);
  if (s.pins.mic) parts.push(`Microphone on GPIO${s.pins.mic.sck}/${s.pins.mic.ws}/${s.pins.mic.sd}`);
  return parts.join(" · ");
}
