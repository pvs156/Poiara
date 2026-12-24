/** The rules in the settings image, and the time zone a design installs with. */
import { describe, it, expect } from "vitest";
import { behaviorSettings, designTimeZone } from "@/behavior/settings";
import { hydrationReminder } from "@/behavior/preset";
import { crc32, decodeSettings, encodeSettings, hasTimeZoneRule, posixTz, settingsFor, TIME_ZONES } from "@/firmware/settings";
import { addFirmware } from "@/export/buildPack";
import { ProjectDocSchema } from "@/model/project";
import type { Behavior } from "@/model/v1/behavior";
import JSZip from "jszip";
import { olderWith as designWith } from "../_kit/docs";
import { GOOD } from "../_kit/fields";
import { FAKE_FIRMWARE } from "../_kit/pack";

const cube = designWith(["clock", "face", "nod", "reminders", "alarm-sound", "dismiss-button"], "rounded-cube", "a cute desk robot that nods");
const pod = designWith(["clock", "reminders", "alarm-sound", "dismiss-button"], "pod");

describe("behaviorSettings", () => {
  it("compiles the rules that are on, and the quiet hours, under one key with short names", () => {
    expect(behaviorSettings({ ...cube, behavior: GOOD.behavior })).toEqual({
      beh: {
        q: [1320, 420],
        r: [
          { i: "r1", w: "s", x: ["h"] },
          { i: "r2", w: "a", t: 540, d: 0b0111110, x: ["mStand up", "c"] },
          { i: "r4", w: "b", x: ["a"] },
          { i: "r5", w: "r", x: ["h"] },
        ],
      },
    });
    expect(behaviorSettings({ ...pod, behavior: { rules: [hydrationReminder("water")] } })).toEqual({ beh: { r: [{ i: "water", w: "e", t: 540, u: 1020, n: 60, d: 62, x: ["mTime to drink some water", "a"] }] } });
  });
  it("leaves out a rule that cannot run on this bot, and keeps the others", () => {
    const behavior: Behavior = { rules: [hydrationReminder("water"), { id: "nod", on: true, when: { kind: "button" }, do: [{ kind: "nod" }] }] };
    expect(behaviorSettings({ ...pod, behavior }).beh?.r.map((r) => r.i)).toEqual(["water"]);
    expect(behaviorSettings({ ...cube, behavior }).beh?.r.map((r) => r.i)).toEqual(["water", "nod"]);
  });
  it("quiet hours reach the bot without any rule: its own reminders respect them", () => {
    expect(behaviorSettings({ ...pod, behavior: { quietHours: { from: "22:00", to: "07:00" }, rules: [] } })).toEqual({ beh: { q: [1320, 420], r: [] } });
  });
  it("adds nothing when there is nothing to add", () => {
    const off = { ...hydrationReminder("water"), on: false };
    for (const behavior of [undefined, { rules: [] }, { rules: [off] }, { timeZone: "Europe/London", rules: [] }, { quietHours: { from: "08:00", to: "08:00" }, rules: [] }] as (Behavior | undefined)[]) expect(behaviorSettings({ ...pod, behavior })).toEqual({});
  });
});

describe("the settings image", () => {
  it("with rules decodes to the same settings, and its format byte stays 1", () => {
    const s = settingsFor({ ...cube, behavior: GOOD.behavior }, { timeZone: "America/New_York" });
    const image = encodeSettings(s);
    expect(image[4]).toBe(1);
    expect(s.beh?.r).toHaveLength(4);
    expect(decodeSettings(image)).toEqual(s);
  });
  it("without rules is byte-identical to the one from before there were rules", () => {
    // the checksum the foundation pinned for this design, before stream G
    for (const behavior of [undefined, { rules: [] }]) expect(crc32(encodeSettings(settingsFor({ ...cube, behavior }, { timeZone: "Europe/London" }))).toString(16)).toBe("74a75ed0");
  });
});

describe("the design's time zone", () => {
  const london: Behavior = { timeZone: "Europe/London", rules: [] };
  it("wins over the browser's, in designTimeZone and in settingsFor", () => {
    expect(designTimeZone({ behavior: london }, "America/New_York")).toBe("Europe/London");
    expect(designTimeZone({}, "America/New_York")).toBe("America/New_York");
    expect(settingsFor({ ...pod, behavior: london }, { timeZone: "America/New_York" }).tz).toBe(posixTz("Europe/London"));
    expect(settingsFor({ ...pod, behavior: london }).tz).toBe(posixTz("Europe/London"));
    expect(settingsFor(pod, { timeZone: "America/New_York" }).tz).toBe(posixTz("America/New_York"));
    expect(settingsFor(pod).tz).toBe("UTC0");
  });
  it("loses to a POSIX string set for one robot", () => {
    expect(settingsFor({ ...pod, behavior: london }, { timeZone: "America/New_York", tz: "JST-9" }).tz).toBe("JST-9");
  });
  it("is what the build pack's settings image carries, though the pack passes the browser's zone", async () => {
    const zip = new JSZip();
    addFirmware(zip, { ...pod, behavior: london }, FAKE_FIRMWARE, "America/New_York");
    expect(decodeSettings(await zip.file("poiara-settings.bin")!.async("uint8array"))?.tz).toBe(posixTz("Europe/London"));
  });
  it("can be picked from a list with a rule for every zone, one name per place", () => {
    expect(TIME_ZONES.length).toBeGreaterThan(60);
    expect(TIME_ZONES.every(hasTimeZoneRule)).toBe(true);
    expect([...TIME_ZONES].sort()).toEqual(TIME_ZONES);
    expect(TIME_ZONES).toContain("Asia/Kolkata");
    expect(TIME_ZONES).not.toContain("Asia/Calcutta");
    expect(hasTimeZoneRule("Asia/Calcutta")).toBe(true);
    expect(hasTimeZoneRule("Pacific/Chatham")).toBe(false);
    expect(hasTimeZoneRule("toString")).toBe(false);
  });
});

describe("saved designs", () => {
  it("keep their rules through a save and a load, and one bad rule is dropped alone", () => {
    const doc = JSON.parse(JSON.stringify({ ...cube, behavior: GOOD.behavior }));
    expect(ProjectDocSchema.parse(doc).behavior).toEqual(GOOD.behavior);
    doc.behavior.rules[1].when.time = "25:00";
    expect(ProjectDocSchema.parse(doc).behavior?.rules.map((r) => r.id)).toEqual(["r1", "r3", "r4", "r5"]);
  });
});
