import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, writeFileSync, mkdtempSync, existsSync } from "node:fs";
import { tmpdir, homedir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { newProject, type ProjectDoc } from "@/model/project";
import { olderParts as selectParts } from "../v1/_kit/docs";
import { assignPins } from "@/derive/assignPins";
import type { FeatureId } from "@/model/ids";
import { encodeSettings, decodeSettings, settingsFor, SERVO_SAFE, startupLine, crc32, SETTINGS_OFFSET } from "@/firmware/settings";
import type { StyleId } from "@/model/ids";
import { withDependencies } from "@/ai/mapPrompt";

const DIR = "firmware/poiara";
const hasGpp = spawnSync("g++", ["--version"]).status === 0;
const hasCli = spawnSync("arduino-cli", ["version"]).status === 0;
/** ArduinoJson's src folder, for the host build of the settings parser. */
const userDir = hasCli ? spawnSync("arduino-cli", ["config", "get", "directories.user"], { encoding: "utf8" }).stdout.trim() : "";
const ARDUINOJSON =
  process.env.ARDUINOJSON_SRC ??
  [join(homedir(), "Arduino/libraries/ArduinoJson/src"), userDir && join(userDir, "libraries/ArduinoJson/src"), join(homedir(), "Documents/Arduino/libraries/ArduinoJson/src")].find((d) => d && existsSync(d)) ??
  "";
const hasHost = hasGpp && !!ARDUINOJSON && existsSync(ARDUINOJSON);

function project(features: FeatureId[], styleId: StyleId = "rounded-cube"): ProjectDoc {
  const p = newProject("desk bot");
  const all = withDependencies(features);
  p.features = all.map((id) => ({ id, enabled: true }));
  p.shell = { ...p.shell, styleId };
  p.parts = selectParts(all, styleId);
  p.pins = assignPins(p.parts);
  return p;
}
const podProject = (features: FeatureId[]) => project(features, "pod");

let hostExe = "";
function host(): string {
  if (hostExe) return hostExe;
  const tmp = mkdtempSync(join(tmpdir(), "poiara-host-"));
  const exe = join(tmp, "host");
  const built = spawnSync("g++", ["-std=c++17", "tests/firmware/host/settings_host.cpp", "-I", DIR, "-I", ARDUINOJSON, "-o", exe], { encoding: "utf8" });
  if (built.status !== 0) throw new Error(built.stderr);
  return (hostExe = exe);
}
function runHost(bytes: Uint8Array): string {
  const file = join(mkdtempSync(join(tmpdir(), "poiara-in-")), "in.bin");
  writeFileSync(file, bytes);
  return spawnSync(host(), [file], { encoding: "utf8" }).stdout.trim();
}
function runHostRoundTrip(bytes: Uint8Array): Uint8Array {
  const dir = mkdtempSync(join(tmpdir(), "poiara-rt-"));
  writeFileSync(join(dir, "in.bin"), bytes);
  const r = spawnSync(host(), [join(dir, "in.bin"), join(dir, "out.bin")], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(r.stderr || r.stdout);
  return new Uint8Array(readFileSync(join(dir, "out.bin")));
}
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

describe("universal sketch", () => {
  it("has no compile-time feature flags or pin defines", () => {
    const files = readdirSync(DIR).filter((n) => n.endsWith(".h") || n.endsWith(".ino"));
    expect(files).toEqual(expect.arrayContaining(["poiara.ino", "settings.h", "settings_core.h", ...["display", "wifi", "clock", "face", "buzzer", "nod", "reminders", "button", "web"].map((m) => `mod_${m}.h`)]));
    for (const f of files) expect(readFileSync(join(DIR, f), "utf8")).not.toMatch(/#if HAS_|#define PIN_|POIARA_TZ/);
  });

  it("puts the settings partition where the browser writes it", () => {
    const csv = readFileSync(join(DIR, "partitions.csv"), "utf8");
    expect(csv).toMatch(new RegExp(`^poiara,\\s*data,\\s*0x40,\\s*0x${SETTINGS_OFFSET.toString(16)},\\s*0x1000`, "m"));
    expect(csv).toMatch(/^nvs,\s*data,\s*nvs,\s*0x9000,\s*0x5000/m);
  });

  it.skipIf(!hasHost)("the C++ parser accepts what encodeSettings writes and rejects corrupt, blank, long and wrong-version images", () => {
    const s = settingsFor(project(["clock", "face", "nod"]));
    const good = encodeSettings(s);
    const flipped = good.slice();
    flipped[20] ^= 0xff;
    const long = good.slice();
    long[5] = 0x88;
    long[6] = 0x13; // 5000
    const v2 = good.slice();
    v2[4] = 2;
    const unset = `unset ${startupLine(null, "dev")}`;
    const cases: [string, Uint8Array, string][] = [
      ["good", good, `ok ${startupLine(s, "dev")}`],
      ["flipped", flipped, unset],
      ["blank", new Uint8Array(4096).fill(0xff), unset],
      ["long", long, unset],
      ["v2", v2, unset],
    ];
    for (const [name, bytes, want] of cases) expect(runHost(bytes), name).toBe(want);
  });

  it.skipIf(!hasHost)("the C++ start-up line matches startupLine() for cube, pod and unset images", () => {
    for (const s of [settingsFor(project(["clock", "face", "nod"])), settingsFor(podProject(["clock", "face", "speech", "voice"]), { device: "d".repeat(43), server: "https://x.workers.dev" })])
      expect(runHost(encodeSettings(s))).toBe(`ok ${startupLine(s, "dev")}`);
    expect(runHost(new Uint8Array(4096).fill(0xff))).toBe(`unset ${startupLine(null, "dev")}`);
  });

  it.skipIf(!hasHost)("saving on the bot keeps every field: C++ re-encode decodes to the same settings", () => {
    for (const s of [
      settingsFor(podProject(["clock", "face", "speech", "voice"]), { timeZone: "Europe/London", device: "d".repeat(43), server: "https://x.workers.dev" }),
      settingsFor(project(["clock", "face", "nod", "voice"]), { device: "e".repeat(43), server: "https://y.workers.dev" }),
      settingsFor(project(["clock", "face", "nod"])),
    ])
      expect(decodeSettings(runHostRoundTrip(encodeSettings(s)))).toEqual(s);
  });

  it.skipIf(!hasHost)("an old image with no display field still drives the OLED", () => {
    const old = { features: ["clock", "face"], pins: { sda: 8, scl: 9, buzzer: -1, button: -1, servo: -1 }, tz: "UTC0", name: "x", nod: { min: 70, max: 110, every: 0 }, blink: 5 };
    expect(runHost(rawImage(old))).toBe("ok Poiara dev · body unknown · features: clock, face · display on GPIO8/9");
  });

  it.skipIf(!hasHost)("the 2.4-inch screen's start-up line matches byte for byte and names the screen", () => {
    const s = settingsFor(project(["clock", "face", "nod"]));
    const line = startupLine(s, "dev");
    expect(line).toMatch(/ · 2\.4in display on GPIO12\/11\/10\/13\/14\/21$/);
    expect(runHost(encodeSettings(s))).toBe(`ok ${line}`);
  });

  it.skipIf(!hasHost)("the C++ side keeps ips-2.4, ips-1.69 and oled-1.3 apart and writes each back unchanged", () => {
    const base = { features: ["clock", "face"], tz: "UTC0", name: "x", nod: { min: 70, max: 110, every: 0 }, blink: 5 };
    const tft = { sck: 12, mosi: 11, cs: 10, dc: 13, rst: 14, bl: 21 };
    const cases: [string, object, string][] = [
      ["ips-2.4", { ...base, display: "ips-2.4", pins: { sda: -1, scl: -1, buzzer: -1, button: -1, servo: -1, tft } }, "2.4in display on GPIO12/11/10/13/14/21"],
      ["ips-1.69", { ...base, display: "ips-1.69", pins: { sda: -1, scl: -1, buzzer: -1, button: -1, servo: -1, tft } }, "display on GPIO12/11/10/13/14/21"],
      ["oled-1.3", { ...base, display: "oled-1.3", pins: { sda: 8, scl: 9, buzzer: -1, button: -1, servo: -1 } }, "display on GPIO8/9"],
    ];
    for (const [kind, obj, tail] of cases) {
      const img = rawImage(obj);
      expect(runHost(img), kind).toBe(`ok Poiara dev · body unknown · features: clock, face · ${tail}`);
      expect(decodeSettings(runHostRoundTrip(img))?.display, kind).toBe(kind);
    }
    // No display field with I2C pins is still the OLED, and re-encodes as one.
    const old = { ...base, pins: { sda: 8, scl: 9, buzzer: -1, button: -1, servo: -1 } };
    expect(decodeSettings(runHostRoundTrip(rawImage(old)))?.display).toBe("oled-1.3");
  });

  it.skipIf(!hasGpp)("a stored spoken reminder plays to the end of its data, whatever the header or extra chunks say", () => {
    const tmp = mkdtempSync(join(tmpdir(), "poiara-wav-"));
    const exe = join(tmp, "wav");
    const built = spawnSync("g++", ["-std=c++17", "tests/firmware/host/wav_host.cpp", "-I", DIR, "-o", exe], { encoding: "utf8" });
    if (built.status !== 0) throw new Error(built.stderr);
    const wav = (o: { rate?: number; ch?: number; claim?: number; data?: number; list?: number } = {}) => {
      const data = o.data ?? 32000, list = o.list ?? 0;
      const out = new Uint8Array(12 + 24 + (list ? 8 + list : 0) + 8 + data);
      const v = new DataView(out.buffer);
      const tag = (at: number, t: string) => [...t].forEach((c, i) => (out[at + i] = c.charCodeAt(0)));
      tag(0, "RIFF"); v.setUint32(4, out.length - 8, true); tag(8, "WAVE");
      tag(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, o.ch ?? 1, true);
      v.setUint32(24, o.rate ?? 16000, true); v.setUint32(28, (o.rate ?? 16000) * 2 * (o.ch ?? 1), true); v.setUint16(32, 2 * (o.ch ?? 1), true); v.setUint16(34, 16, true);
      let at = 36;
      if (list) { tag(at, "LIST"); v.setUint32(at + 4, list, true); at += 8 + list; }
      tag(at, "data"); v.setUint32(at + 4, o.claim ?? data, true);
      return out;
    };
    const play = (bytes: Uint8Array) => {
      const file = join(tmp, "in.wav");
      writeFileSync(file, bytes);
      return spawnSync(exe, [file], { encoding: "utf8" }).stdout.trim();
    };
    expect(play(wav()), "1 s mono 16 kHz").toBe("32000");
    expect(play(wav({ claim: 64000 })), "header claims more than the file holds").toBe("32000");
    expect(play(wav({ list: 300 })), "300-byte LIST chunk before data").toBe("32000");
    expect(play(wav({ ch: 2 })), "stereo").toBe("0");
    expect(play(wav({ rate: 8000 })), "8 kHz").toBe("0");
  });

  it.skipIf(!hasGpp)("colour faces glance aside for 600 ms every 7 s, alternating sides; the OLED never does", () => {
    const tmp = mkdtempSync(join(tmpdir(), "poiara-face-"));
    const exe = join(tmp, "face");
    const built = spawnSync("g++", ["-std=c++17", "tests/firmware/host/face_host.cpp", "-I", DIR, "-o", exe], { encoding: "utf8" });
    if (built.status !== 0) throw new Error(built.stderr);
    const times = Array.from({ length: 4 * 70 }, (_, i) => i * 100); // every 100 ms over four 7 s periods
    const glance = (w: number) => spawnSync(exe, [String(w), ...times.map(String)], { encoding: "utf8" }).stdout.trim().split(" ").map(Number);
    for (const w of [320, 240]) {
      const out = glance(w);
      expect(out).toHaveLength(times.length);
      const signs: number[] = [];
      for (let p = 0; p < 4; p++) {
        const period = out.slice(p * 70, p * 70 + 70);
        const moved = period.filter((v) => v !== 0);
        expect(moved, `w=${w} period ${p}`).toHaveLength(6); // 600 ms of 7000
        expect(new Set(moved.map(Math.abs)), `w=${w}`).toEqual(new Set([Math.floor(w / 12)]));
        expect(new Set(moved.map(Math.sign)).size).toBe(1);
        signs.push(Math.sign(moved[0]));
      }
      expect(signs[0]).not.toBe(signs[1]);
      expect(signs).toEqual([signs[0], -signs[0], signs[0], -signs[0]]);
    }
    for (const w of [128, 64]) expect(glance(w).every((v) => v === 0), `w=${w}`).toBe(true);
  });

  it("the version is compiled in and the FQBN enables PSRAM", () => {
    expect(readFileSync(join(DIR, "poiara.ino"), "utf8")).toMatch(/#ifndef POIARA_VERSION/);
    expect(readFileSync("scripts/build-firmware.ts", "utf8")).toMatch(/PSRAM=opi[\s\S]*POIARA_VERSION|POIARA_VERSION[\s\S]*PSRAM=opi/);
    expect(readFileSync(join(DIR, "poiara.ino"), "utf8")).toMatch(/startupLine\(/);
  });

  it("one face module draws on either screen", () => {
    const face = readFileSync(join(DIR, "mod_face.h"), "utf8");
    expect(face).toMatch(/Screen&/);
    expect(face).not.toMatch(/u8g2\./);
    expect(readFileSync(join(DIR, "mod_clock.h"), "utf8")).not.toMatch(/u8g2\./);
    expect(readFileSync(join(DIR, "mod_tft.h"), "utf8")).toMatch(/Panel_ST7789/);
    expect(readFileSync(join(DIR, "mod_tft.h"), "utf8")).not.toMatch(/TFT_eSPI|#define\s+TFT_/);
  });
  it("the button tells a press from a 0.4 s hold", () => {
    expect(readFileSync(join(DIR, "mod_button.h"), "utf8")).toMatch(/\b400\b/);
    expect(readFileSync(join(DIR, "mod_button.h"), "utf8")).toMatch(/talk_start\(\)/);
  });
  it("the speaker replaces the buzzer for chimes", () => {
    expect(readFileSync(join(DIR, "mod_buzzer.h"), "utf8")).toMatch(/audioOn/);
    expect(readFileSync(join(DIR, "mod_audio.h"), "utf8")).toMatch(/I2SClass/);
  });
  it("the Pod smiles where the others nod", () => {
    expect(readFileSync(join(DIR, "mod_nod.h"), "utf8")).toMatch(/void gesture\(\)[\s\S]*face_smile\(\)/);
  });

  it("voice uses the bot key, validates TLS and never keeps audio", () => {
    const net = readFileSync(join(DIR, "net.h"), "utf8");
    expect(net).toMatch(/Authorization/);
    expect(net).toMatch(/Bot /);
    expect(net).not.toMatch(/setInsecure/);
    expect(net).toMatch(/setCACertBundle|CACertBundle/);
    const mic = readFileSync(join(DIR, "mod_mic.h"), "utf8");
    expect(mic).toMatch(/16000/);
    expect(mic).toMatch(/8\s*\*\s*16000|MAX_TALK_MS\s*=\s*8000/);
    expect(mic).not.toMatch(/SPIFFS\.open/); // recordings never touch flash
  });
  it("spoken reminders are cached in SPIFFS, which Install never writes", () => {
    expect(readFileSync(join(DIR, "mod_speech.h"), "utf8")).toMatch(/SPIFFS/);
    expect(readFileSync(join(DIR, "partitions.csv"), "utf8")).toMatch(/^spiffs,\s*data,\s*spiffs,\s*0x311000/m);
  });
  it("only the five voice intents are handled", () => {
    const v = readFileSync(join(DIR, "mod_voice.h"), "utf8");
    for (const i of ["remind", "time", "next_reminder", "cancel_last", "say_hi"]) expect(v).toContain(`"${i}"`);
    expect(v).toContain("Voice needs Wi-Fi and an install from Poiara.");
  });

  it("the speaker rings the alarm only when Alarm sound is on", () => {
    expect(readFileSync(join(DIR, "mod_buzzer.h"), "utf8")).toMatch(/if \(audioOn && S\.has\(F_ALARM_SOUND\)\)/);
  });
  it("recording drains the microphone and pauses screen redraws", () => {
    expect(readFileSync(join(DIR, "mod_mic.h"), "utf8")).toMatch(/while \(.*i2sIn\.available\(\)/);
    expect(readFileSync(join(DIR, "mod_display.h"), "utf8")).toMatch(/if \(g\.listening\) return;/);
  });
  it("replies are read as plain HTTP/1.0 bodies, never chunked", () => {
    expect(readFileSync(join(DIR, "net.h"), "utf8")).toMatch(/useHTTP10\(true\)/);
  });

  it.skipIf(!hasCli)("compiles once for the ESP32-S3", () => {
    const r = spawnSync("arduino-cli", ["compile", "--fqbn", "esp32:esp32:esp32s3:FlashSize=8M,PartitionScheme=custom,PSRAM=opi", DIR], { encoding: "utf8", timeout: 600_000 });
    expect(r.status, (r.stdout + r.stderr).slice(-3000)).toBe(0);
  }, 620_000);

  describe.skipIf(!hasHost)("servo clamp on the bot", () => {
    let exe = "";
    const nodHost = (...args: string[]) => {
      if (!exe) {
        exe = join(mkdtempSync(join(tmpdir(), "poiara-nod-")), "nod_host");
        const built = spawnSync("g++", ["-std=c++17", "tests/firmware/host/nod_host.cpp", "-I", DIR, "-I", ARDUINOJSON, "-o", exe], { encoding: "utf8" });
        if (built.status !== 0) throw new Error(built.stderr);
      }
      return spawnSync(exe, args, { encoding: "utf8" }).stdout.trim();
    };
    it("the C++ constants equal the TS ones", () => {
      expect(nodHost("consts")).toBe(`${SERVO_SAFE.min} ${SERVO_SAFE.max}`);
    });
    it("parsing clamps 0..180 to 70..110 and swaps 100/80", () => {
      expect(nodHost("parse", '{"nod":{"min":0,"max":180,"every":0}}')).toBe("70 110 0");
      expect(nodHost("parse", '{"nod":{"min":100,"max":80}}')).toBe("80 100 0");
    });
    it("the web handler's clamp maps 0..180 into 70..110 and keeps every", () => {
      expect(nodHost("clamp", "0", "180", "30")).toBe("70 110 30");
      expect(nodHost("clamp", "120", "60", "0")).toBe("70 110 0");
    });
    it("nod module and web page use the shared clamp and the safe limits", () => {
      expect(readFileSync(join(DIR, "mod_nod.h"), "utf8")).toMatch(/clamp_nod\(/);
      const web = readFileSync(join(DIR, "mod_web.h"), "utf8");
      expect(web).toMatch(/clamp_nod\(/);
      expect(web).not.toMatch(/min=0 max=180/);
      expect(web.match(/min=70 max=110/g)).toHaveLength(2);
    });
  });
});
