/**
 * The bot shows its address (or that it has no Wi-Fi) for 8 seconds after it starts, and the guide tells the builder to
 * write it down then. A start-up rule's message or alarm waits for it on the screen: in the firmware, compiled for this
 * computer, and in the simulator.
 */
import { describe, it, expect } from "vitest";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { settingsFor, type DisplayKind } from "@/firmware/settings";
import type { Action, Behavior, Rule } from "@/model/v1/behavior";
import type { SimEvent } from "@/model/v1/sim";
import type { FeatureId } from "@/model/ids";
import { BOOT_MS, ringingAt, simulate, viewAt } from "@/sim/engine";
import { describeHost, FIRMWARE_DIR, hostCpp } from "../../_kit/hostCpp";
import { designWith } from "../../_kit/docs";

/** alert_start() and alert_stop() exactly as poiara.ino has them. */
function inoAlerts(): string {
  const ino = readFileSync(`${FIRMWARE_DIR}/poiara.ino`, "utf8");
  const from = ino.indexOf("void alert_start(const char* text) {");
  const stop = ino.indexOf("void alert_stop() {");
  if (from < 0 || stop < from) throw new Error("alert_start/alert_stop moved in poiara.ino");
  const dir = mkdtempSync(join(tmpdir(), "poiara-ino-"));
  writeFileSync(join(dir, "ino_alerts.h"), ino.slice(from, ino.indexOf("\n}", stop) + 2));
  return dir;
}
const host = hostCpp("tests/v1/review/firmware-time/host/startup_screen_host.cpp", { flags: ["-I", "tests/v1/g/host", "-I", "tests/v1/g/host/shim", "-I", inoAlerts()] });

const ADDRESS = "Connected! Open http://poiara-e4f5.local or http://192.168.1.42";
const SETUP = "On your phone, join Wi-Fi Poiara-Setup-E4F5";
const WITH_BUTTON: FeatureId[] = ["clock", "reminders", "alarm-sound", "dismiss-button"];
const NO_BUTTON: FeatureId[] = ["clock"];
const onStart = (...does: Action[]): Behavior => ({ rules: [{ id: "s", on: true, when: { kind: "startup" }, do: does } satisfies Rule] });
const HELLO = onStart({ kind: "message", text: "Hello!" });
const ALARM = onStart({ kind: "sound", sound: "alarm" });

/** The words on the screen after each step. */
function screen(behavior: Behavior, features: FeatureId[], steps: string[], kind: DisplayKind = "ips-2.4"): string[] {
  const s = settingsFor({ ...designWith(features, "pod"), behavior }, { timeZone: "UTC" });
  const r = host.run(host.file(JSON.stringify({ ...s, pins: { ...s.pins, sda: 8, scl: 9 }, display: kind }), "settings.json"), ...steps);
  expect(r.status, r.stderr).toBe(0);
  return r.stdout.split("\n").map((l) => l.slice(l.indexOf(" |") + 2).trim());
}
/** A long address is cut where the screen ends: the letters are what counts. */
const letters = (s: string) => s.replaceAll(" ", "");

describeHost(host, "a start-up rule on the bot's screen", () => {
  it.each<[string, FeatureId[]]>([["with a button", WITH_BUTTON], ["without a button", NO_BUTTON]])("the address stays for its 8 seconds, then the message comes: a bot %s", (_n, features) => {
    for (const kind of ["ips-2.4", "ips-1.69", "oled-1.3"] as const) {
      const [boot, soon, late, after] = screen(HELLO, features, [`boot:${ADDRESS}`, "at:500", "at:7800", "at:8300"], kind);
      expect([boot, soon, late].map(letters), kind).toEqual(Array(3).fill(letters(ADDRESS)));
      expect(after, kind).toBe("Hello!");
    }
  });
  it("how to set up Wi-Fi stays for as long as the bot needs it, and the alarm's words come after it", () => {
    const [, , soon, late, , after] = screen(ALARM, WITH_BUTTON, [`wifi:${SETUP}||1`, "boot:", "at:3500", "at:30000", "wifi:||0", "at:30100"]);
    for (const s of [soon, late]) expect(letters(s)).toBe(letters(SETUP));
    expect(after).toBe("Alarm Press the button to stop");
  });
  it("while the first attempt to join runs, the clock shows and the message waits; it does not wait for a router that is away", () => {
    const [, , first, , later] = screen(HELLO, WITH_BUTTON, ["wifi:|Joining Wi-Fi|1", "boot:", "at:6000", "wifi:|No Wi-Fi, retrying|0", "at:20000"]);
    expect(first).toContain("Joining Wi-Fi");
    expect(first).not.toContain("Hello!");
    expect(later).toBe("Hello!");
  });
  it("without a button the message still leaves a minute after the start", () => {
    const [, shown, gone] = screen(HELLO, NO_BUTTON, [`boot:${ADDRESS}`, "at:59000", "at:62000"]);
    expect(shown).toBe("Hello!");
    expect(gone).not.toContain("Hello!");
  });
  it("a reminder, or a rule someone asked for with the button, does not wait", () => {
    expect(screen(HELLO, WITH_BUTTON, [`boot:${ADDRESS}`, "at:1000", "remind:Call home", "at:1200"])[3]).toBe("Reminder Call home");
    expect(screen({ rules: [] }, WITH_BUTTON, [`wifi:${SETUP}||1`, "boot:", "at:9000", "remind:Call home", "at:9200"])[4]).toBe("Reminder Call home");
    const both: Behavior = { rules: [...HELLO.rules, { id: "b", on: true, when: { kind: "button" }, do: [{ kind: "message", text: "Hi there" }] }] };
    const out = screen(both, WITH_BUTTON, [`boot:${ADDRESS}`, "at:1000", "press", "at:1200", "press", "at:1400"]);
    expect(letters(out[3])).toBe(letters(ADDRESS)); // the first press dismisses the start-up message
    expect(out[5]).toBe("Hi there");
  });
  it("a later line on the screen does not hide the message again", () => {
    expect(screen(HELLO, WITH_BUTTON, [`boot:${ADDRESS}`, "at:20000", "status:Thinking...", "at:20200"])[3]).toBe("Hello!");
  });
});

describe("a start-up rule on the simulated screen", () => {
  const run = (behavior: Behavior, features: FeatureId[], script: SimEvent[]) =>
    simulate(settingsFor({ ...designWith(features, "pod"), behavior }, { timeZone: "UTC" }), behavior, script, { until: 400_000 });
  const ON: SimEvent = { at: 0, type: "power-on" };

  it.each<[string, FeatureId[]]>([["with a button", WITH_BUTTON], ["without a button", NO_BUTTON]])("shows the address for 8 seconds, then the message: a bot %s", (_n, features) => {
    const t = run(HELLO, features, [ON]);
    for (const ms of [0, 500, 7900]) expect(viewAt(t, BOOT_MS + ms)).toMatchObject({ kind: "status", text: expect.stringContaining("Connected!") });
    expect(viewAt(t, BOOT_MS + 8000)).toEqual({ kind: "alert", title: "", text: "Hello!", face: false });
  });
  it("without Wi-Fi there is no address to wait for", () => {
    const t = run(ALARM, WITH_BUTTON, [{ at: 0, type: "wifi-off" }, ON]);
    expect(ringingAt(t, BOOT_MS + 1000)).toBe(true);
    expect(viewAt(t, BOOT_MS + 1000)).toMatchObject({ kind: "alert", title: "Alarm" });
    expect(t.entries.find((e) => e.trace?.name === "alert.start")!.text).toBe("The screen shows an alarm and the alarm sounds.");
  });
  it("the log says that the message waits", () => {
    const said = (b: Behavior) => run(b, WITH_BUTTON, [ON]).entries.find((e) => e.trace?.name === "alert.start")!.text;
    expect(said(HELLO)).toBe('The screen shows "Hello!" 8 seconds later, after the Wi-Fi message.');
    expect(said(ALARM)).toBe("The alarm sounds, and the screen shows an alarm 8 seconds later, after the Wi-Fi message.");
  });
  it("a button rule does not wait", () => {
    const both: Behavior = { rules: [...HELLO.rules, { id: "b", on: true, when: { kind: "button" }, do: [{ kind: "message", text: "Hi there" }] }] };
    const t = run(both, WITH_BUTTON, [ON, { at: 4, type: "button" }, { at: 5, type: "button" }]);
    expect(viewAt(t, 4500)).toMatchObject({ kind: "status" });
    expect(viewAt(t, 5500)).toMatchObject({ kind: "alert", text: "Hi there" });
  });
  it("a later line on the screen does not hide the message again", () => {
    const voice: FeatureId[] = [...WITH_BUTTON, "speech", "voice"];
    const t = run(HELLO, voice, [ON, { at: 20, type: "voice-hold" }]);
    expect(viewAt(t, 23_000)).toMatchObject({ kind: "alert", text: "Hello!" });
  });
});
