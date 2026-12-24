import { describe, it, expect } from "vitest";
import { newProject, type ProjectDoc } from "@/model/project";
import { olderParts as selectParts } from "../v1/_kit/docs";
import { assignPins } from "@/derive/assignPins";
import type { FeatureId } from "@/model/ids";
import { settingsFor, encodeSettings, decodeSettings, crc32, settingsSummary, startupLine, posixTz, timeZoneNote, SETTINGS_SIZE, SETTINGS_OFFSET, NVS_RANGE, SERVO_SAFE, clampNod } from "@/firmware/settings";
import { NOD_RANGE } from "@/geometry/checks";

function project(features: FeatureId[], prompt = "desk bot"): ProjectDoc {
  const p = newProject(prompt);
  p.features = features.map((id) => ({ id, enabled: true }));
  p.parts = selectParts(features);
  p.pins = assignPins(p.parts);
  return p;
}

function podProject(features: FeatureId[]): ProjectDoc {
  const p = newProject("pod bot");
  p.shell = { ...p.shell, styleId: "pod" };
  p.features = features.map((id) => ({ id, enabled: true }));
  p.parts = selectParts(features, "pod");
  p.pins = assignPins(p.parts);
  return p;
}

const TFT24 = { sck: 12, mosi: 11, cs: 10, dc: 13, rst: 14, bl: 21 };

/** A design built with an older screen part: bots already built from it must still get their settings. */
function oldProject(screen: "oled-1.3-sh1106" | "ips-1.69-st7789", features: FeatureId[]): ProjectDoc {
  const p = project(features);
  p.parts = selectParts(features).map((l) => (l.partId === "ips-2.4-st7789" ? { ...l, partId: screen } : l));
  p.pins = assignPins(p.parts);
  return p;
}

/** A v1 image around arbitrary JSON, as an older Poiara would have written it. */
function rawImage(obj: unknown): Uint8Array {
  const json = new TextEncoder().encode(JSON.stringify(obj));
  const out = new Uint8Array(4096).fill(0xff);
  out.set([0x50, 0x53, 0x45, 0x54, 1], 0);
  const v = new DataView(out.buffer);
  v.setUint16(5, json.length, true);
  v.setUint32(7, crc32(json), true);
  out.set(json, 11);
  return out;
}

describe("settings: screen, audio, server and device", () => {
  it("a pod with voice encodes the new fields and decodes them back", () => {
    const s = settingsFor(podProject(["clock", "face", "speech", "voice"]), { timeZone: "UTC", server: "https://poiara.example.workers.dev", device: "k".repeat(43) });
    expect(s.body).toBe("pod");
    expect(s.pins.amp).toEqual({ bclk: 15, lrc: 16, din: 17 });
    expect(s.pins.mic).toEqual({ sck: 39, ws: 40, sd: 41 });
    expect(s.server).toBe("https://poiara.example.workers.dev");
    expect(s.device).toBe("k".repeat(43));
    expect(decodeSettings(encodeSettings(s))).toEqual(s);
  });
  it("a pod with voice gets display ips-2.4 and the screen's tft pins with no sda", () => {
    const s = settingsFor(podProject(["clock", "face", "speech", "voice"]));
    expect(s.display).toBe("ips-2.4");
    expect(s.pins.tft).toEqual(TFT24);
    expect(s.pins.sda).toBe(-1);
    expect(s.pins.scl).toBe(-1);
  });
  it("old settings without the new fields still decode, as not fitted", () => {
    const old = { features: ["clock"], pins: { sda: 8, scl: 9, buzzer: -1, button: -1, servo: -1 }, tz: "UTC0", name: "x", nod: { min: 70, max: 110, every: 0 }, blink: 5 };
    const d = decodeSettings(rawImage(old))!;
    expect(d).not.toBeNull();
    expect(d.display).toBeUndefined();
    expect(d.pins.amp).toBeUndefined();
  });
  it("a cube without voice has no server or device keys", () => {
    const s = settingsFor(project(["clock", "face", "nod"]));
    expect(s.body).toBe("rounded-cube");
    expect("device" in s || "server" in s).toBe(false);
    expect(s.pins.amp).toBeUndefined();
    expect(s.pins.mic).toBeUndefined();
  });
  it("a cube without voice has display ips-2.4 and only the screen, button, buzzer and servo pins", () => {
    const s = settingsFor(project(["clock", "face", "nod"]));
    expect(s.display).toBe("ips-2.4");
    expect(s.pins.tft).toEqual(TFT24);
    expect(s.pins.sda).toBe(-1);
    expect(s.pins.servo).toBeGreaterThan(0);
    expect(s.pins.amp).toBeUndefined();
    expect(s.pins.mic).toBeUndefined();
  });
  it("no display part means no display field", () => {
    expect("display" in settingsFor(newProject("nothing"))).toBe(false);
  });
  it("the start-up line says when the bot is not set up yet", () => {
    expect(startupLine(null, "abc1234")).toBe("Poiara abc1234 · Not set up yet: install again from Poiara");
  });
  it("the start-up line reads the same as the firmware's", () => {
    const s = settingsFor(project(["clock", "face", "nod"]));
    expect(startupLine(s, "abc1234")).toBe("Poiara abc1234 · body rounded-cube · features: clock, face, nod · 2.4in display on GPIO12/11/10/13/14/21");
  });
  it("the start-up line says no display and an unknown body", () => {
    const bare = { ...settingsFor(newProject("x")), body: undefined };
    expect(startupLine(bare, "v")).toBe("Poiara v · body unknown · features: none · no display");
  });
  it("the start-up line names the colour screen's pins", () => {
    expect(startupLine(settingsFor(project(["clock", "face"])), "v")).toMatch(/ · 2\.4in display on GPIO12\/11\/10\/13\/14\/21$/);
    // The older 1.69" and OLED designs keep their own lines.
    expect(startupLine(settingsFor(oldProject("ips-1.69-st7789", ["clock", "face"])), "v")).toMatch(/ · display on GPIO\d+\/\d+\/\d+\/\d+\/\d+\/\d+$/);
    expect(startupLine(settingsFor(oldProject("oled-1.3-sh1106", ["clock", "face"])), "v")).toMatch(/ · display on GPIO\d+\/\d+$/);
  });
  it("the summary never shows the device key", () => {
    const s = settingsFor(podProject(["speech", "voice"]), { device: "SECRETKEY".padEnd(43, "x") });
    expect(settingsSummary(s)).not.toContain("SECRETKEY");
    expect(settingsSummary(s)).toMatch(/Speaker on GPIO15\/16\/17/);
    expect(settingsSummary(s)).toMatch(/Microphone on GPIO39\/40\/41/);
  });
  it("the summary names the screen's pins", () => {
    expect(settingsSummary(settingsFor(podProject(["clock", "face"])))).toContain("2.4in display on GPIO12/11/10/13/14/21");
  });
});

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
    expect(s.nod).toEqual({ min: 70, max: 110, every: 0 });
    expect(s.blink).toBe(5);
  });
  it("the design's screen pins come through", () => {
    const s = settingsFor(project(["clock", "face", "nod"]));
    expect(s.pins.tft).toEqual(TFT24);
    const old = settingsFor(oldProject("oled-1.3-sh1106", ["clock", "face"]));
    expect(old.display).toBe("oled-1.3");
    expect(old.pins.sda).toBeGreaterThanOrEqual(0);
    expect(old.pins.tft).toBeUndefined();
  });
  it("an older design with the 1.69-inch screen still gets display ips-1.69 and its own pins", () => {
    const s = settingsFor(oldProject("ips-1.69-st7789", ["clock", "face"]));
    expect(s.display).toBe("ips-1.69");
    expect(s.pins.tft).toBeDefined();
    expect(decodeSettings(encodeSettings(s))).toEqual(s);
  });
  it("round-trips display ips-2.4 through encode and decode", () => {
    const s = settingsFor(project(["clock", "face", "nod"]));
    expect(decodeSettings(encodeSettings(s))).toEqual(s);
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
    expect(settingsSummary(settingsFor(project(["clock", "face", "nod"])))).toMatch(/^Features: clock, face, nod · .*Servo on GPIO\d+$/);
  });
  it("the summary names the screen's pins in plain words", () => {
    expect(settingsSummary(settingsFor(project(["clock", "face", "nod"])))).toMatch(/^Features: clock, face, nod · 2\.4in display on GPIO12\/11\/10\/13\/14\/21 · .*Servo on GPIO\d+$/);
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

  describe("servo safe range", () => {
    const nodImage = (min: number, max: number) =>
      rawImage({ features: ["nod"], pins: { sda: 8, scl: 9, buzzer: -1, button: -1, servo: 6 }, tz: "UTC0", name: "x", nod: { min, max, every: 0 }, blink: 5 });
    it("is 90 plus or minus the checked nod range", () => {
      expect(SERVO_SAFE).toEqual({ min: 90 + NOD_RANGE.min, max: 90 + NOD_RANGE.max });
      expect(SERVO_SAFE).toEqual({ min: 70, max: 110 });
    });
    it("settingsFor never emits a nod outside 70 to 110", () => {
      const s = settingsFor(project(["clock", "face", "nod"]));
      expect(s.nod.min).toBeGreaterThanOrEqual(70);
      expect(s.nod.max).toBeLessThanOrEqual(110);
    });
    it("clampNod clamps each end, then swaps, and leaves every alone", () => {
      expect(clampNod({ min: 0, max: 180, every: 7 })).toEqual({ min: 70, max: 110, every: 7 });
      expect(clampNod({ min: 120, max: 60, every: 0 })).toEqual({ min: 70, max: 110, every: 0 });
      expect(clampNod({ min: 100, max: 80, every: 0 })).toEqual({ min: 80, max: 100, every: 0 });
      expect(clampNod({ min: 90, max: 90, every: 0 })).toEqual({ min: 90, max: 90, every: 0 });
    });
    it("decode clamps an image written with 0 and 180", () => {
      expect(decodeSettings(nodImage(0, 180))!.nod).toEqual({ min: 70, max: 110, every: 0 });
    });
    it("decode clamps then swaps 120 and 60", () => {
      expect(decodeSettings(nodImage(120, 60))!.nod).toEqual({ min: 70, max: 110, every: 0 });
    });
  });
});
