/** The new screen, board and microphone wire: what the settings carry, how the picture is corrected, and what fits on 8 MB. */
import { describe, it, expect } from "vitest";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { decodeSettings, encodeSettings, settingsFor, SETTINGS_OFFSET, SETTINGS_SIZE, startupLine, type BotSettings } from "@/firmware/settings";
import { MIN_FLASH_BYTES } from "@/firmware/manifest";
import { checkCompatibility } from "@/firmware/compat";
import { withLook } from "@/firmware/merge";
import { explainFlashError } from "@/flash/flasher";
import type { ProjectDoc } from "@/model/project";
import { describeHost, FIRMWARE_DIR, hostCpp } from "../_kit/hostCpp";
import { designWith, olderWith } from "../_kit/docs";

const look = hostCpp("tests/v1/firmware/host/look_host.cpp");
const settings = hostCpp("tests/firmware/host/settings_host.cpp");
const display = hostCpp("tests/v1/g/host/display_host.cpp", { flags: ["-I", "tests/v1/g/host", "-I", "tests/v1/g/host/shim"] });
const MB = 1024 * 1024;

const LABELS = { SCL: "CLK", SDA: "DIN", RES: "RST", BLK: "BL" } as Record<string, string>;
/** A design with the ILI9341 module, wired as the parts list says, and the microphone's L/R on GPIO42. */
function newParts(): ProjectDoc {
  const doc = designWith(["clock", "face", "speech", "voice"], "pod");
  const id = "ips-2.4-ili9341" as const;
  return {
    ...doc,
    parts: doc.parts.map((l) => (l.partId === "ips-2.4-st7789" ? { ...l, partId: id } : l)),
    pins: [
      ...doc.pins.filter((p) => !(p.partId === "mic-inmp441" && p.partPin === "L/R")).map((p) => (p.partId === "ips-2.4-st7789" ? { ...p, partId: id, partPin: LABELS[p.partPin] ?? p.partPin } : p)),
      { partId: "mic-inmp441" as const, partPin: "L/R", boardPin: "GPIO42", color: "white" },
    ],
  };
}
const TFT = { sck: 12, mosi: 11, cs: 10, dc: 13, rst: 14, bl: 21 };

describe("settings for the ILI9341 screen and the microphone's L/R pin", () => {
  const s = settingsFor(newParts());
  it("name the screen, its six pins by their labels, and GPIO42", () => {
    expect(s.display).toBe("ips-2.4-ili9341");
    expect(s.pins.tft).toEqual(TFT);
    expect(s.pins.mic).toMatchObject({ lr: 42 });
    expect(startupLine(s, "dev")).toContain("2.4in display (ILI9341) on GPIO12/11/10/13/14/21");
  });
  it("a design whose L/R goes to GND has no such field, as before", () => {
    const old = settingsFor(olderWith(["clock", "face", "speech", "voice"], "pod"));
    expect(old.pins.mic).not.toHaveProperty("lr");
    expect(old.display).toBe("ips-2.4");
  });
  describeHost(settings, "on the bot", () => {
    it.each<[string, BotSettings]>([["as installed", s], ["corrected", { ...s, look: 5 }]])("they read the same, and are written back unchanged: %s", (_n, given) => {
      const out = join(mkdtempSync(join(tmpdir(), "poiara-look-")), "out.bin");
      const image = join(mkdtempSync(join(tmpdir(), "poiara-look-")), "in.bin");
      writeFileSync(image, encodeSettings(given));
      const r = settings.run(image, out);
      expect(r.stdout).toBe(`ok ${startupLine(given, "dev")}`);
      expect(decodeSettings(new Uint8Array(readFileSync(out)))).toEqual(given);
    });
  });
});

describeHost(look, "older settings", () => {
  const old = { features: ["voice"], pins: { sda: -1, scl: -1, buzzer: -1, button: 5, servo: -1, tft: TFT, mic: { sck: 39, ws: 40, sd: 41 } }, tz: "UTC0", name: "x", nod: { min: 70, max: 110, every: 0 }, blink: 5, display: "ips-2.4" };
  const read = (o: object) => look.run("settings", JSON.stringify(o)).stdout;
  it("without the new fields mean no L/R pin, no correction, and the screen they always had", () => {
    expect(read(old)).toBe("display 3 look 0 lr -1 model ST7789");
    expect(read({ ...old, display: "ips-2.4-ili9341", look: 255, pins: { ...old.pins, mic: { ...old.pins.mic, lr: 42 } } })).toBe("display 4 look 15 lr 42 model ILI9341");
  });
});

describeHost(look, "the picture, and how loud", () => {
  const rotation = (base: number, bits: number) => Number(look.run("rotation", String(base), String(bits)).stdout);
  /** What each LovyanGFX rotation does: [columns reversed, rows reversed, columns and rows exchanged]. */
  const MADCTL = [[0, 0, 0], [1, 0, 1], [1, 1, 0], [0, 1, 1], [0, 1, 0], [0, 0, 1], [1, 0, 0], [1, 1, 1]];
  /** Where the picture's right and down go on the glass. */
  const axes = (r: number) => {
    const [mx, my, mv] = MADCTL[r];
    const col = mx ? -1 : 1, row = my ? -1 : 1;
    return mv ? { right: [0, row], down: [col, 0] } : { right: [col, 0], down: [0, row] };
  };
  const back = (v: number[]) => v.map((n) => (n ? -n : 0));
  it.each([0, 1])("upside down reverses both directions, mirrored only left and right, from rotation %i", (base) => {
    const was = axes(base);
    expect(axes(rotation(base, 0))).toEqual(was);
    expect(axes(rotation(base, 1))).toEqual({ right: back(was.right), down: back(was.down) });
    expect(axes(rotation(base, 2))).toEqual({ right: back(was.right), down: was.down });
    expect(axes(rotation(base, 3))).toEqual({ right: was.right, down: back(was.down) });
    expect(rotation(base, 12)).toBe(base); // colours do not turn it
  });
  it("the test picture has a line and TOP LEFT at the top, and each colour over its own name, inside the screen", () => {
    for (const [w, h] of [[320, 240], [240, 280]]) {
      const out = look.run("picture", String(w), String(h), "1").stdout.split("\n");
      expect(out[0]).toBe(`box 0 0 ${w} 6 FFFF`);
      expect(out[1]).toBe("text 12 36 2 TOP LEFT");
      expect(out.slice(2).map((l) => l.split(" ").at(-1))).toEqual(["F800", "RED", "07E0", "GREEN", "001F", "BLUE"]);
      for (const l of out.slice(1)) expect(Number(l.split(" ")[2])).toBeLessThan(h);
    }
    expect(look.run("picture", "128", "64", "0").stdout.split("\n")).toHaveLength(2);
  });
  it("a clip at full scale is played at half, and a broken last byte is left alone", () => {
    expect(look.run("quieter", "32767", "-32768", "1000", "-1").stdout).toBe("16383 -16384 500 0 77");
  });
});

describeHost(display, "the test picture on the bot's screen", () => {
  const shown = (...args: string[]) => display.run(display.file(JSON.stringify(settingsFor(newParts())), "settings.json"), "clock=09:05", ...args).stdout;
  it("replaces the face, but not a reminder", () => {
    expect(shown("picture")).toContain("TOP LEFT");
    expect(shown("picture", "alert=Reminder|Call home")).not.toContain("TOP LEFT");
    expect(shown()).not.toContain("TOP LEFT");
  });
  it("Wi-Fi: a message takes the screen, a note goes over the clock, and a reminder goes over both", () => {
    expect(shown("wifi=On your phone, join Wi-Fi Poiara-Setup-E4F5")).toContain("phone");
    const noted = shown("wifinote=No Wi-Fi, retrying");
    expect(noted).toContain("No Wi-Fi, retrying");
    expect(noted).toContain("09:05");
    expect(shown("wifi=On your phone", "alert=Reminder|Call home")).toContain("Call home");
  });
  it("starts with the maker's settings: landscape, blue first, not inverted; a correction changes only its own part", () => {
    expect(shown("look=8")).toContain("rotation 3 rgb 0 invert 1");
    expect(shown("look=5")).toContain("rotation 1 rgb 1 invert 0");
  });
});

describe("an install keeps the correction", () => {
  const design = settingsFor(newParts());
  it("whatever else it replaces, while the screen is the same model", () => {
    expect(withLook(design, { ...design, look: 3 }).look).toBe(3);
    expect(withLook(design, { ...design, display: "ips-2.4", look: 3 })).toEqual(design);
    for (const bad of [0, 16, -1, 1.5, "3"]) expect(withLook(design, { ...design, look: bad as number })).toEqual(design);
    expect(withLook(design, null)).toEqual(design);
  });
});

describe("a board with 8 MB of flash (N8R8), as well as one with 16", () => {
  const rows = readFileSync(`${FIRMWARE_DIR}/partitions.csv`, "utf8").split("\n").filter((l) => l && !l.startsWith("#")).map((l) => l.split(",").map((c) => c.trim()));
  const areas = rows.map(([name, , , at, size]) => ({ name, at: Number(at), end: Number(at) + Number(size) }));
  it("the whole layout fits in 8 MB, in order and without overlaps", () => {
    areas.forEach((a, i) => i && expect(a.at, a.name).toBeGreaterThanOrEqual(areas[i - 1].end));
    expect(areas.at(-1)!.end).toBeLessThanOrEqual(8 * MB);
    expect(MIN_FLASH_BYTES).toBe(8 * MB);
  });
  it("the settings go where the partition is, and nothing an install writes touches Wi-Fi and reminders", () => {
    expect(areas.find((a) => a.name === "poiara")).toEqual({ name: "poiara", at: SETTINGS_OFFSET, end: SETTINGS_OFFSET + SETTINGS_SIZE });
    expect(areas.find((a) => a.name === "nvs")).toEqual({ name: "nvs", at: 0x9000, end: 0xe000 });
  });
  it.each([8, 16])("%i MB passes the check before an install, and the build is made for 8 with its fast memory on", (n) => {
    expect(checkCompatibility({ chip: "ESP32-S3", minFlashBytes: MIN_FLASH_BYTES, settingsFormat: 1 }, { chip: "ESP32-S3", flashBytes: n * MB, settingsFormatOnBot: null }).ok).toBe(true);
    expect(readFileSync("scripts/build-firmware.ts", "utf8")).toContain("FlashSize=8M,PartitionScheme=custom,PSRAM=opi");
  });
  it("two ports for one board: the words name the one to pick", () => {
    const closed = Object.assign(new Error("No port selected by the user."), { name: "NotFoundError" });
    expect(explainFlashError(closed).hint).toMatch(/lists two ports for the board, pick the one called USB Single Serial, CH343 or CP210x/);
  });
});

const ports = hostCpp("tests/v1/firmware/host/ports_host.cpp", { flags: ["-I", "tests/v1/firmware/host/ports"] });
describeHost(ports, "the log and the link on both USB ways in", () => {
  const out = (...steps: string[]) => ports.run(...steps).stdout.split("\n");
  it("the log and the events go to both", () => {
    expect(out("log:Poiara dev", "event")).toEqual(["uart:Poiara dev|@evt beh.fire {}|", "usb:Poiara dev|@evt beh.fire {}|"]);
  });
  it("a request is answered where it came from, and there alone", () => {
    expect(out("usb:@poi 1 ping|", "loop")).toEqual(["uart:", 'usb:@poi 1 ok {"uptimeMs":61000}|']);
    expect(out("uart:@poi 2 ping|", "loop")).toEqual(['uart:@poi 2 ok {"uptimeMs":61000}|', "usb:"]);
  });
  it("two computers asking at once do not mix their letters", () => {
    const [uart, usb] = out("uart:@poi 1 pi", "usb:@poi 2 he", "loop", "uart:ng|", "usb:llo|", "loop");
    expect(uart).toBe('uart:@poi 1 ok {"uptimeMs":61000}|');
    expect(usb).toMatch(/^usb:@poi 2 ok \{.*"mac":"A0B1C2D3E4F5"/);
  });
  it("a computer that is plugged in and does not read costs the other port nothing", () => {
    expect(out("full", "log:Hello")).toEqual(["uart:Hello|", "usb:"]);
  });
  it("every module's Serial is the pair", () => {
    expect(readFileSync(`${FIRMWARE_DIR}/poiara.ino`, "utf8")).toMatch(/#include <Arduino\.h>\n#include "mod_serial\.h"/);
  });
});
