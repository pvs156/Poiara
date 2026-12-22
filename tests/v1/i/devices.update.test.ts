/** Robot records around an update: the backup, an install that did not finish, and what the bot says after its restart. */
import { describe, it, expect } from "vitest";
import { DevicesStateSchema, type PendingInstall } from "@/devices/types";
import { installedVersion, recordInstall, UNKNOWN_VERSION } from "@/devices/logic";
import { docOf, finishInstall, reinstallOf, retryOf, startInstall } from "@/devices/recovery";
import { inspectRobot, versionAfterRestart } from "@/devices/usb";
import { fakeLink } from "@/flash/fakeDevice";
import { settingsFor } from "@/firmware/settings";
import { designSnapshot, revisionOf } from "@/model/v1/revision";
import { AT, KEY, LATER, LONDON, MAC_A, MAC_B, NODDER, NYC, POD, robot, settingsOf } from "./fixtures";

const started = (mac = MAC_A, over: Partial<PendingInstall> = {}) => ({ mac, version: "abc1234", startedAt: LATER, designId: "d-1", designName: "Clocky", snapshot: designSnapshot(POD), keep: true, timeZone: "Europe/London", ...over });

describe("an install that starts", () => {
  it("is stored as pending, with the backup also on the robot's record", () => {
    const backup = settingsOf(POD, "Rosie", LONDON);
    const other = robot(MAC_B);
    const s = startInstall({ devices: [robot(), other], pending: null }, { ...started(), backup: { settings: backup, at: LATER } });
    expect(s.pending).toMatchObject({ mac: MAC_A, version: "abc1234", startedAt: LATER, backup: { settings: backup, at: LATER } });
    expect(s.devices[0]).toEqual({ ...robot(), backup: { settings: backup, at: LATER } });
    expect(s.devices[1]).toBe(other);
  });
  it("adds no robot that was not there, and leaves an older backup alone when none was found", () => {
    expect(startInstall({ devices: [], pending: null }, started()).devices).toEqual([]);
    const had = robot(MAC_A, POD, { backup: { settings: settingsOf(POD), at: AT } });
    expect(startInstall({ devices: [had], pending: null }, started()).devices).toEqual([had]);
  });
  it("survives a reload whole; a part it can't read is dropped alone, and a key is never kept", () => {
    const pending = { ...started(), backup: { settings: { ...settingsOf(POD), device: KEY }, at: LATER } };
    const read = DevicesStateSchema.parse(JSON.parse(JSON.stringify({ devices: [], pending })));
    expect(read.pending).toEqual({ ...pending, backup: { settings: settingsOf(POD), at: LATER } });
    expect(DevicesStateSchema.parse({ devices: [], pending: { ...pending, snapshot: 5, backup: "x" } }).pending).toEqual({ ...started(), snapshot: undefined, backup: undefined });
    // as written before the newer fields
    expect(DevicesStateSchema.parse({ devices: [], pending: { mac: MAC_A, version: "v", startedAt: AT } }).pending).toEqual({ mac: MAC_A, version: "v", startedAt: AT });
  });
});

describe("an install that ends", () => {
  it("clears its own pending, and brings back another robot's that it replaced", () => {
    const a = started(MAC_A);
    expect(finishInstall(null, MAC_A)).toBeNull();
    expect(finishInstall(a, MAC_A)).toBeNull();
    expect(finishInstall(a, MAC_B)).toEqual(a);
    expect(finishInstall(started(""), MAC_A)).toBeNull(); // a robot that could not be told apart: any finished install ends it
    expect(finishInstall(a, null)).toEqual(a);
  });
  it("records the robot's own values and the backup", () => {
    const facts = { mac: MAC_A, designId: "d", designName: "X", revision: "r", snapshot: designSnapshot(POD), settings: settingsOf(POD, "Rosie"), firmwareVersion: "v", at: LATER, ownAddress: true };
    const had = robot(MAC_A, POD, { overrides: { blink: 9 } });
    const [kept] = recordInstall([had], { ...facts, own: { name: "Rosie" }, backup: settingsOf(NODDER) });
    expect(kept).toMatchObject({ overrides: { name: "Rosie" }, backup: { settings: settingsOf(NODDER), at: LATER } });
    expect(kept.overrides).not.toHaveProperty("blink");
    expect(recordInstall([kept], { ...facts, own: {}, backup: null })[0]).toMatchObject({ overrides: {}, backup: kept.backup });
  });
});

describe("what to install again", () => {
  it("a reinstall from the card is the installed design, not the edited draft, on that robot only", () => {
    const r = robot(MAC_A, NODDER);
    const t = reinstallOf(r, "Asia/Tokyo")!;
    expect(t).toMatchObject({ designId: "d-1", designName: "Clocky", mac: MAC_A, timeZone: "America/New_York" });
    expect(designSnapshot(t.doc)).toEqual(designSnapshot(NODDER));
    expect(revisionOf(t.doc)).toBe(r.installed!.revision);
    expect(settingsFor(t.doc, { name: "Clocky", tz: NYC })).toEqual(settingsFor(NODDER, { name: "Clocky", tz: NYC }));
    expect(reinstallOf({ ...r, zone: undefined }, "Asia/Tokyo")!.timeZone).toBe("Asia/Tokyo");
    expect(reinstallOf({ ...r, installed: null }, "Asia/Tokyo")).toBeNull();
  });
  it("the zone picked for the robot itself is not taken for the design's", () => {
    const r = robot(MAC_A, POD, { overrides: { tz: LONDON }, zone: "Europe/London" });
    expect(reinstallOf(r, "Asia/Tokyo")!.timeZone).toBe("Asia/Tokyo");
  });
  it("a retry is the design that was being installed, with the same choice about the bot's settings", () => {
    const t = retryOf(started(MAC_A, { keep: false }), "Asia/Tokyo")!;
    expect(t).toMatchObject({ designId: "d-1", designName: "Clocky", mac: MAC_A, keep: false, timeZone: "Europe/London" });
    expect(designSnapshot(t.doc)).toEqual(designSnapshot(POD));
    expect(retryOf(started(""), "x")!.mac).toBeUndefined();
    expect(retryOf({ mac: MAC_A, version: "v", startedAt: AT }, "x")).toBeNull();
  });
  it("an installed copy without a layout is read as a new design's", () => {
    expect(docOf({ ...designSnapshot(POD), layout: undefined }).layout).toBe("zones");
  });
});

describe("the installed version", () => {
  it("is the bot's word, else this browser's record, else unknown", () => {
    expect(installedVersion(robot(), "0f0f0f0")).toBe("0f0f0f0 (the robot said so)");
    expect(installedVersion(robot(), null)).toBe("abc1234 (from this browser's record)");
    expect(installedVersion({ ...robot(), reportedFirmware: "0f0f0f0" }, null)).toBe("0f0f0f0 (from this browser's record)");
    expect(installedVersion({ ...robot(), installed: null }, null)).toBe(UNKNOWN_VERSION);
    expect(UNKNOWN_VERSION).toBe("unknown or custom build");
  });
});

describe("after the restart", () => {
  const FAST = { openAfter: [0, 0, 0], tryMs: 5, totalMs: 5 };
  const says = (fw: string, mac = MAC_A) => async () => fakeLink({}, { hello: { fw, mac } });
  const expected = { mac: MAC_A, version: "abc1234" };
  it("the same version, another version, and another robot are told apart", async () => {
    expect(await versionAfterRestart(says("abc1234"), expected, FAST)).toEqual({ kind: "same", version: "abc1234", mac: MAC_A });
    expect(await versionAfterRestart(says("0ld"), expected, FAST)).toEqual({ kind: "different", version: "0ld", mac: MAC_A });
    expect(await versionAfterRestart(says("abc1234", MAC_B), expected, FAST)).toEqual({ kind: "other", mac: MAC_B });
    expect(await versionAfterRestart(says("abc1234", MAC_B), { ...expected, mac: null }, FAST)).toEqual({ kind: "same", version: "abc1234", mac: MAC_B });
  });
  it("a port that is not back yet is tried again", async () => {
    let n = 0;
    expect((await versionAfterRestart(async () => { if (++n === 1) throw new Error("gone"); return n === 2 ? null : says("abc1234")(); }, expected, FAST)).kind).toBe("same");
    expect(n).toBe(3);
  });
  it("no answer is no answer: silent, never confirmed", async () => {
    expect(await versionAfterRestart(async () => null, expected, FAST)).toEqual({ kind: "silent" });
    expect(await versionAfterRestart(async () => fakeLink({ hello: () => new Promise(() => {}) }), expected, FAST)).toEqual({ kind: "silent" });
  });
  it("inspecting gives the version, the chip and the settings format, and only for the robot that was meant", async () => {
    expect(await inspectRobot(await says("0ld")(), MAC_A)).toEqual({ kind: "ok", mac: MAC_A, fw: "0ld", chip: "ESP32-S3", settingsFormat: 1 });
    expect(await inspectRobot(await says("0ld", MAC_B)(), MAC_A)).toEqual({ kind: "other", mac: MAC_B, fw: "0ld" });
    expect((await inspectRobot(fakeLink({ hello: () => new Promise(() => {}) }), MAC_A, { tryMs: 5, totalMs: 5 })).kind).toBe("failed");
  });
});
