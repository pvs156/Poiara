/** What the bot's own screen code (mod_display.h, compiled for this computer) draws, against the simulator's picture of it. */
import { it, expect } from "vitest";
import { settingsFor, type DisplayKind } from "@/firmware/settings";
import type { FeatureId } from "@/model/ids";
import { drawView, SCREEN_SIZE, type Pen, type PenColor } from "@/sim/screen";
import type { ScreenView } from "@/sim/types";
import { describeHost, hostCpp } from "../_kit/hostCpp";
import { rgb565 } from "../../../scripts/build-emoji";
import { olderWith as designWith } from "../_kit/docs";

const host = hostCpp("tests/v1/g/host/display_host.cpp", { flags: ["-I", "tests/v1/g/host/shim"] });
const KINDS = Object.keys(SCREEN_SIZE) as DisplayKind[];
const LETTER = [0, 10, 14, 26];
/** A colour the way the fake screens name it. */
const ink = (c: PenColor) => (c.startsWith("#") ? `#${rgb565(c)}` : c);

function onBot(kind: DisplayKind, features: FeatureId[], ...state: string[]): string[] {
  const s = settingsFor(designWith(features, "pod"), { timeZone: "UTC" });
  const pins = { ...s.pins, sda: 8, scl: 9 };
  const r = host.run(host.file(JSON.stringify({ ...s, pins, display: kind }), "settings.json"), ...state);
  expect(r.status, r.stderr).toBe(0);
  return r.stdout.split("\n").filter(Boolean);
}
function inBrowser(kind: DisplayKind, view: ScreenView): string[] {
  const did: string[] = [];
  const pen: Pen = {
    width: (s, size) => s.length * LETTER[size],
    box: (x, y, w, h, r, c) => void did.push(`box ${x},${y} ${w}x${h} r${r} ${ink(c)}`),
    disc: (x, y, r, c) => void did.push(`disc ${x},${y} r${r} ${ink(c)}`),
    tri: (a, b, c, d, e, f, k) => void did.push(`tri ${a},${b} ${c},${d} ${e},${f} ${ink(k)}`),
    text: (x, y, s, size) => void did.push(`text ${x},${y} ${size} ${s}`),
  };
  drawView(pen, view, kind, { ms: 1000, blinkS: 5 });
  return did;
}
/** The one-colour screen has one kind of lit pixel, and rounds a corner no further than half the box. */
const plain = (lines: string[]) => lines.map((l) => l.replace(/ r\d+ (?=white|black)/, " "));

const home: Extract<ScreenView, { kind: "home" }> = { kind: "home", face: false, happy: false, clock: "09:05", note: "" };
const LONG = "Time to drink some water and stand up for a bit";
const CASES: [string, FeatureId[], string[], ScreenView][] = [
  ["the time", ["clock"], ["clock=09:05"], home],
  ["the time under a face", ["clock", "face"], ["clock=09:05"], { ...home, face: true }],
  ["a clock that is not set, on a bot with timed rules", ["clock"], ["note=time not set"], { ...home, clock: "syncing time...", note: "time not set" }],
  ["the same under a face", ["clock", "face"], ["note=time not set"], { ...home, face: true, clock: "syncing time...", note: "time not set" }],
  ["a rule's message", ["clock"], ["clock=09:05", `alert=|${LONG}`], { kind: "alert", title: "", text: LONG, face: false }],
  ["a rule's message with a smile", ["clock"], ["clock=09:05", "alert=|Well done", "face"], { kind: "alert", title: "", text: "Well done", face: true }],
  ["an emoji over the words", ["clock"], ["clock=09:05", "alert=|💧 Drink some water, it is time now"], { kind: "alert", title: "", text: "💧 Drink some water, it is time now", face: false }],
  ["emoji in place of the smile and the title", ["clock"], ["clock=09:05", "alert=Reminder|☀️ Good morning ☕", "face"], { kind: "alert", title: "Reminder", text: "☀️ Good morning ☕", face: true }],
  ["three emoji and no words", ["clock"], ["clock=09:05", "alert=|🎉🎂😊🔥"], { kind: "alert", title: "", text: "🎉🎂😊🔥", face: false }],
  ["a reminder", ["clock"], ["clock=09:05", "alert=Reminder|Call home"], { kind: "alert", title: "Reminder", text: "Call home", face: false }],
  ["an alarm without words", ["clock"], ["clock=09:05", "alert=Alarm|Press the button to stop"], { kind: "alert", title: "Alarm", text: "Press the button to stop", face: false }],
  ["a smile on a bot without a face", ["clock"], ["clock=09:05", "smile"], { kind: "smile" }],
  ["a status line", ["clock"], ["status=No Wi-Fi - working offline."], { kind: "status", text: "No Wi-Fi - working offline." }],
];

describeHost(host, "mod_display.h", () => {
  for (const kind of KINDS)
    it.each(CASES)(`${kind}: draws %s as the simulator does`, (_name, features, state, view) => {
      const bot = onBot(kind, features, ...state);
      expect(bot.length).toBeGreaterThan(0);
      expect(plain(bot)).toEqual(plain(inBrowser(kind, view)));
    });

  it.each(KINDS)("%s: says TEST CLOCK, with the test time, whatever else is showing, inside the screen and clear of the words", (kind) => {
    const { w: W, h: H } = SCREEN_SIZE[kind];
    const on = ["clock=16:20", "test=08:59", "note=TEST CLOCK"];
    const states: [FeatureId[], string[]][] = [[["clock"], []], [["clock", "face"], []], [["clock"], ["alert=|Drink"]], [["clock"], ["alert=Reminder|Call home"]], [["clock"], ["alert=|Hi", "face"]], [["clock"], ["smile"]], [["clock"], ["status=Listening..."]]];
    for (const [features, more] of states) {
      const texts = onBot(kind, features, ...on, ...more).flatMap((l) => {
        const m = /^text (-?\d+),(-?\d+) (\d) (.*)$/.exec(l);
        return m ? [{ x: +m[1], y: +m[2], size: +m[3], s: m[4] }] : [];
      });
      const note = texts.find((t) => t.s === "TEST CLOCK")!;
      expect(note, `${features} ${more}`).toBeDefined();
      expect(note.x).toBeGreaterThanOrEqual(0);
      expect(note.x + note.s.length * LETTER[note.size]).toBeLessThanOrEqual(W);
      expect(note.y).toBeLessThanOrEqual(H);
      expect(texts.some((t) => t.s === "16:20")).toBe(false);
      if (!more.length) expect(texts.map((t) => t.s)).toContain("08:59");
      for (const t of texts) if (t !== note) expect(Math.abs(t.y - note.y), `${more}: ${t.s}`).toBeGreaterThanOrEqual(10);
    }
  });
});
