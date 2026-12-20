import { describe, it, expect } from "vitest";
import { newProject, type ProjectDoc } from "@/model/project";
import { selectParts } from "@/derive/selectParts";
import { assignPins } from "@/derive/assignPins";
import type { FeatureId } from "@/model/ids";
import { settingsFor, encodeSettings, decodeSettings, crc32, settingsSummary, posixTz, timeZoneNote, SETTINGS_SIZE, SETTINGS_OFFSET, NVS_RANGE } from "@/firmware/settings";

function project(features: FeatureId[], prompt = "desk bot"): ProjectDoc {
  const p = newProject(prompt);
  p.features = features.map((id) => ({ id, enabled: true }));
  p.parts = selectParts(features);
  p.pins = assignPins(p.parts);
  return p;
}

describe("settings image", () => {
  it("has the agreed size and offsets", () => {
    expect(SETTINGS_SIZE).toBe(4096);
    expect(SETTINGS_OFFSET).toBe(0x310000);
    expect(NVS_RANGE).toEqual({ start: 0x9000, end: 0x10000 });
  });

  it("encodes exactly 4096 bytes with header, CRC and 0xFF padding", () => {
    const s = settingsFor(project(["clock", "face", "nod"]), { timeZone: "Europe/London" });
    const b = encodeSettings(s);
    expect(b.length).toBe(4096);
    expect(new TextDecoder().decode(b.slice(0, 4))).toBe("PSET");
    expect(b[4]).toBe(1);
    const len = b[5] | (b[6] << 8);
    const json = b.slice(11, 11 + len);
    expect(new DataView(b.buffer).getUint32(7, true)).toBe(crc32(json));
    expect([...b.slice(11 + len)].every((x) => x === 0xff)).toBe(true);
    expect(decodeSettings(b)).toEqual(s);
  });

  it("uses the design's pins and the bot's time zone", () => {
    const s = settingsFor(project(["clock", "face", "nod"]), { timeZone: "Europe/London" });
    expect(s.tz).toBe("GMT0BST,M3.5.0/1,M10.5.0");
    expect(s.pins.servo).toBeGreaterThan(0);
    expect(s.pins.sda).toBeGreaterThan(0);
    expect(s.nod).toEqual({ min: 70, max: 110, every: 0 });
    expect(s.blink).toBe(5);
  });

  it("defaults the time zone to UTC0", () => {
    expect(settingsFor(project(["clock"])).tz).toBe("UTC0");
  });

  it("encodes a design with no parts: pins -1, no features", () => {
    const s = settingsFor(newProject("nothing"));
    expect(s.features).toEqual([]);
    expect(Object.values(s.pins).every((v) => v === -1)).toBe(true);
    expect(decodeSettings(encodeSettings(s))).toEqual(s);
  });

  it("rejects a corrupt, blank, short or wrong-version image", () => {
    const good = encodeSettings(settingsFor(project(["clock"])));
    const flipped = good.slice();
    flipped[20] ^= 0xff;
    expect(decodeSettings(flipped)).toBeNull();
    expect(decodeSettings(new Uint8Array(4096).fill(0xff))).toBeNull();
    expect(decodeSettings(good.slice(0, 10))).toBeNull();
    const v2 = good.slice();
    v2[4] = 2;
    expect(decodeSettings(v2)).toBeNull();
  });

  it("trims the name to 24 characters and falls back to Poiara", () => {
    expect(settingsFor(project(["clock"], "x".repeat(60))).name.length).toBeLessThanOrEqual(24);
    expect(settingsFor(project(["clock"], "   ")).name).toBe("Poiara");
  });

  it("matches the standard CRC32", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
  });

  it("summarises in plain words", () => {
    expect(settingsSummary(settingsFor(project(["clock", "face", "nod"])))).toMatch(/^Features: clock, face, nod · Display on GPIO\d+\/\d+ · Servo on GPIO\d+$/);
  });
});

describe("time zones", () => {
  it("knows daylight-saving rules for common zones beyond the old table", () => {
    expect(posixTz("Europe/Rome")).toBe("CET-1CEST,M3.5.0,M10.5.0/3");
    expect(posixTz("Australia/Melbourne")).toBe("AEST-10AEDT,M10.1.0,M4.1.0/3");
    expect(posixTz("Asia/Dubai")).toBe("<+04>-4");
    expect(posixTz("America/Sao_Paulo")).toBe("<-03>3");
    expect(posixTz("Pacific/Auckland")).toBe("NZST-12NZDT,M9.5.0,M4.1.0/3");
  });
  it("falls back to the zone's current offset, not UTC, for a zone it doesn't know", () => {
    // Asia/Kathmandu is +05:45 with no daylight saving.
    expect(posixTz("Asia/Kathmandu", new Date("2026-06-01T00:00:00Z"))).toBe("<+0545>-5:45");
  });
  it("keeps UTC0 for UTC and for nothing at all", () => {
    expect(posixTz("UTC")).toBe("UTC0");
    expect(posixTz(undefined)).toBe("UTC0");
  });
  it("warns only when it had to guess", () => {
    expect(timeZoneNote("Europe/Rome")).toBeNull();
    expect(timeZoneNote("Asia/Kathmandu")).toMatch(/isn't in our list yet.*without daylight saving.*bot's own page/);
  });
});
