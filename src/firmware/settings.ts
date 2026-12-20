/**
 * The bot's settings image: what makes one universal firmware behave like this design.
 * Layout (4096 bytes): "PSET" · version 1 · JSON length (u16 LE) · CRC32 of the JSON (u32 LE) · JSON · 0xFF padding.
 * The firmware's settings_core.h reads exactly this; keep the two in step.
 */
import type { ProjectDoc } from "@/model/project";
import { FEATURE_IDS, type FeatureId } from "@/model/ids";

export const SETTINGS_SIZE = 4096;
/** The `poiara` data partition in firmware/poiara/partitions.csv. */
export const SETTINGS_OFFSET = 0x310000;
/** nvs (Wi-Fi, reminders) and otadata: an install never writes here. End is exclusive. */
export const NVS_RANGE = { start: 0x9000, end: 0x10000 } as const;

const MAGIC = [0x50, 0x53, 0x45, 0x54]; // "PSET"
const VERSION = 1;
const HEADER = 11;

export type BotSettings = {
  features: FeatureId[];
  pins: { sda: number; scl: number; buzzer: number; button: number; servo: number };
  tz: string;
  name: string;
  nod: { min: number; max: number; every: number };
  blink: number;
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
  UTC: "UTC0",
};

export function posixTz(iana: string | undefined): string {
  return (iana && TZ[iana]) || "UTC0";
}

export function settingsFor(project: ProjectDoc, opts: { timeZone?: string } = {}): BotSettings {
  const on = new Set(project.features.filter((f) => f.enabled).map((f) => f.id));
  const pin = (partId: string, partPin: string) => {
    const a = project.pins.find((x) => x.partId === partId && x.partPin === partPin);
    return a ? Number(a.boardPin.replace("GPIO", "")) : -1;
  };
  return {
    features: FEATURE_IDS.filter((id) => on.has(id)),
    pins: {
      sda: pin("oled-1.3-sh1106", "SDA"),
      scl: pin("oled-1.3-sh1106", "SCL"),
      buzzer: pin("buzzer-passive-12mm", "+"),
      button: pin("button-tact-12mm", "A"),
      servo: pin("servo-sg90", "Signal"),
    },
    tz: posixTz(opts.timeZone),
    name: project.prompt.trim().slice(0, 24).trim() || "Poiara",
    nod: { min: 70, max: 110, every: 0 },
    blink: 5,
  };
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
    return JSON.parse(new TextDecoder().decode(json)) as BotSettings;
  } catch {
    return null;
  }
}

/** One plain line for the Code step: "Features: clock, face, nod · Display on GPIO8/9 · Servo on GPIO6". */
export function settingsSummary(s: BotSettings): string {
  const parts = [`Features: ${s.features.length ? s.features.join(", ") : "none"}`];
  if (s.pins.sda >= 0) parts.push(`Display on GPIO${s.pins.sda}/${s.pins.scl}`);
  if (s.pins.servo >= 0) parts.push(`Servo on GPIO${s.pins.servo}`);
  if (s.pins.buzzer >= 0) parts.push(`Buzzer on GPIO${s.pins.buzzer}`);
  if (s.pins.button >= 0) parts.push(`Button on GPIO${s.pins.button}`);
  return parts.join(" · ");
}
