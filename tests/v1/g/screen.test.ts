/** The picture of the bot's screen: the same shapes in the same places as the firmware draws them. */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { describeView, drawView, SCREEN_SIZE, type Pen } from "@/sim/screen";
import type { ScreenView } from "@/sim/types";
import { FIRMWARE_DIR } from "../_kit/hostCpp";

/** Writes down what is drawn. A letter is 10, 14 or 26 px wide. */
function pen() {
  const did: string[] = [];
  const width = (s: string, size: 1 | 2 | 3) => s.length * [0, 10, 14, 26][size];
  const p: Pen = {
    width,
    box: (x, y, w, h, r, c) => void did.push(`box ${x},${y} ${w}x${h} r${r} ${c}`),
    disc: (x, y, r, c) => void did.push(`disc ${x},${y} r${r} ${c}`),
    tri: () => undefined,
    text: (x, y, s, size) => void did.push(`text ${x},${y} ${size} ${s}`),
  };
  return { p, did };
}
const draw = (view: ScreenView, kind: keyof typeof SCREEN_SIZE = "ips-2.4", ms = 1000) => {
  const { p, did } = pen();
  drawView(p, view, kind, { ms, blinkS: 5 });
  return did;
};
const home = { kind: "home", face: false, happy: false, clock: "09:05", note: "" } as const;

describe("the simulated screen", () => {
  it("is as large as each screen", () => {
    expect(SCREEN_SIZE["ips-2.4"]).toMatchObject({ w: 320, h: 240 });
    expect(SCREEN_SIZE["ips-1.69"]).toMatchObject({ w: 240, h: 280 });
    expect(SCREEN_SIZE["oled-1.3"]).toMatchObject({ w: 128, h: 64 });
  });
  it("draws the time in large digits where the firmware does", () => {
    expect(draw(home)).toEqual(["text 95,165 3 09:05"]);
    expect(draw({ ...home, face: true }).at(-1)).toBe("text 95,232 3 09:05");
  });
  it("draws 'syncing time...' small, with the rules' note at the top", () => {
    expect(draw({ ...home, clock: "syncing time...", note: "time not set" })).toEqual(["text 85,165 1 syncing time...", expect.stringMatching(/^box .* black$/), "text 100,18 1 time not set"]);
  });
  it("draws a message large, a reminder with its title, and a smiling face above both", () => {
    expect(draw({ kind: "alert", title: "", text: "Time to drink some water", face: false })).toEqual(["text 8,34 2 Time to drink some", "text 8,66 2 water"]);
    expect(draw({ kind: "alert", title: "Reminder", text: "Call home", face: false })).toEqual(["text 8,30 2 Reminder", "text 8,62 1 Call home"]);
    const happy = draw({ kind: "alert", title: "", text: "Well done", face: true });
    expect(happy.filter((l) => l.startsWith("disc")).length).toBe(4);
    expect(happy.at(-1)).toBe("text 8,124 1 Well done");
  });
  it("cuts a word that is wider than the screen", () => {
    expect(draw({ kind: "alert", title: "", text: "W".repeat(47), face: false }).length).toBe(3);
  });
  it("the face blinks and glances", () => {
    const eyes = (ms: number) => draw({ ...home, face: true, clock: null }, "ips-2.4", ms).filter((l) => l.startsWith("box"));
    expect(eyes(1000)[0]).toContain("52x126");
    expect(eyes(5050)[0]).toContain("52x6");
    expect(eyes(6600)[0]).not.toBe(eyes(1000)[0]);
  });
  it("draws nothing on a screen without power", () => {
    expect(draw({ kind: "off" })).toEqual([]);
  });
  it("uses the numbers in mod_display.h and face_core.h", () => {
    const display = readFileSync(`${FIRMWARE_DIR}/mod_display.h`, "utf8");
    for (const s of ["H * 40 / 64", "H * 62 / 64", "H / 16, H * 56 / 64", "H * 44 / 64", "big ? 34 : 14, big ? 32 : 15, 2", "big ? 62 : 30, big ? 22 : 12", "H * 24 / 64 + (big ? 34 : 12)"]) expect(display).toContain(s);
    expect(readFileSync(`${FIRMWARE_DIR}/face_core.h`, "utf8")).toContain("GLANCE_EVERY_MS = 7000, GLANCE_FOR_MS = 600");
  });
  it("can be said in words, for people who can't see it", () => {
    expect(describeView({ kind: "off" })).toBe("The screen is off.");
    expect(describeView({ kind: "none" })).toBe("This bot has no screen.");
    expect(describeView({ kind: "status", text: "Hello!" })).toBe('The screen says "Hello!"');
    expect(describeView({ kind: "alert", title: "Reminder", text: "Call home", face: false })).toBe('The screen shows "Reminder: Call home".');
    expect(describeView({ ...home, face: true, happy: true })).toBe("The screen shows a smiling face and 09:05.");
    expect(describeView({ ...home, clock: "syncing time...", note: "time not set" })).toBe('The screen shows "syncing time..." and "time not set".');
  });
});
