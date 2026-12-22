/** What may be said about the version on a device: after an install that broke, and when the device itself says otherwise. */
import { describe, expect, it } from "vitest";
import { installsOf, readingDiffers } from "@/devices/installs";
import type { DeviceRecord, StoredSettings } from "@/devices/types";
import { revisionOf } from "@/model/v1/revision";
import { AT, LATER, LONDON, MAC_A, MAC_B, robot, settingsOf } from "../../v1/i/fixtures";
import { design, FOUR, THREE, unfinished, ZONE } from "./_doc";

const of = (r: DeviceRecord, pending = null as Parameters<typeof installsOf>[3]) => installsOf(design(THREE), [r], ZONE, pending)[0];
const read = (settings: StoredSettings, when = LATER) => robot(MAC_A, THREE, { lastRead: { settings, at: when } });
const without = (s: StoredSettings, ...keys: string[]) => Object.fromEntries(Object.entries(s).filter(([k]) => !keys.includes(k))) as StoredSettings;
const NONE = { revision: null, at: null, changes: [], hardwareSame: false };

describe("an install that did not finish", () => {
  const SAYS = { ...NONE, state: "unfinished", summary: "Last install did not finish. What is on it is not known" };
  it("claims no revision, also when the project is at the recorded one", () => {
    expect(of(robot(MAC_A, THREE), unfinished())).toMatchObject(SAYS);
  });
  it("counts for every device when the installer couldn't tell which it was", () => {
    expect(of(robot(MAC_A, THREE), unfinished(""))).toMatchObject(SAYS);
  });
  it("counts for a linked device too, and goes before what was read from it", () => {
    expect(of(robot(MAC_A, THREE, { installed: null }), unfinished())).toMatchObject(SAYS);
    expect(of(read(settingsOf(FOUR)), unfinished())).toMatchObject(SAYS);
  });
  it("on another device changes nothing here", () => {
    expect(of(robot(MAC_A, THREE), unfinished(MAC_B))).toMatchObject({ state: "installed", revision: revisionOf(THREE), summary: "Nothing to install" });
  });
});

describe("a device that says it has something else", () => {
  const SAYS = { ...NONE, state: "other", summary: "It has another version than the one this browser installed" };
  it("other rules, features or pins drop the revision", () => {
    const s = settingsOf(THREE);
    expect(of(read(settingsOf(FOUR)))).toMatchObject(SAYS);
    expect(of(read({ ...s, features: ["clock"] }))).toMatchObject(SAYS);
    expect(of(read({ ...s, pins: { ...s.pins, button: 21 } }))).toMatchObject(SAYS);
  });
  it("the same settings, or only its own name and time zone, do not", () => {
    for (const s of [settingsOf(THREE), settingsOf(THREE, "Rosie", LONDON), { ...settingsOf(THREE), features: [...settingsOf(THREE).features].reverse() }])
      expect(of(read(s))).toMatchObject({ state: "installed", revision: revisionOf(THREE) });
  });
  it("a reading from before the latest install doesn't count", () => {
    expect(of(read(settingsOf(FOUR), "2026-12-20T10:00:00.000Z"))).toMatchObject({ state: "installed", revision: revisionOf(THREE), at: AT });
  });
  it("what older firmware doesn't report doesn't count", () => {
    const s = settingsOf(THREE);
    expect(readingDiffers(s, without(s, "beh", "display", "body"))).toEqual([]);
  });
  it("a screen, amplifier or microphone that isn't there any more does count: every bot that can be read reports its pins", () => {
    const s = settingsOf(THREE);
    const amp = (bclk: number) => ({ ...s, pins: { ...s.pins, amp: { bclk, lrc: bclk, din: bclk } } });
    expect(readingDiffers(amp(4), s)).toEqual(["pins"]);
    expect(readingDiffers(amp(-1), s)).toEqual([]); // not wired: the bot leaves it out
  });
  it("names what differs", () => {
    expect(readingDiffers(settingsOf(THREE), { ...settingsOf(FOUR), features: ["clock"] })).toEqual(["features", "rules"]);
    expect(readingDiffers(without(settingsOf(THREE), "beh"), settingsOf(THREE))).toEqual(["rules"]);
  });
});
