/** Robot records: who they are, what was installed, and what may be said about them. Pure. */
import { describe, it, expect } from "vitest";
import { DeviceRecordSchema, DevicesStateSchema } from "@/devices/types";
import { CONNECTED, NOT_CONNECTED, addRobot, addressOf, changedOnRobot, expectedSettings, firmwareOf, fitName, keepRobotValues, recordApplied, recordContact, recordInstall, removeDevice, replaceValues, statusText, suffixOf, upsertDevice } from "@/devices/logic";
import { deviceForDesign } from "@/devices/query";
import { designSnapshot, revisionOf } from "@/model/v1/revision";
import { AT, KEY, LATER, LONDON, MAC_A, MAC_B, NODDER, POD, robot, settingsOf } from "./fixtures";

describe("a robot's record", () => {
  it("installing records the exact design, settings, firmware and time, and forgets an older reading", () => {
    const before = robot(MAC_A, POD, { lastRead: { settings: settingsOf(POD, "Old"), at: AT }, backup: { settings: settingsOf(POD, "Before"), at: AT } });
    const [r] = recordInstall([before], { mac: MAC_A, designId: "d-2", designName: "Nodder", revision: revisionOf(NODDER), snapshot: designSnapshot(NODDER), settings: settingsOf(NODDER, "Nodder"), firmwareVersion: "def5678", at: LATER, timeZone: "Europe/London", ownAddress: true });
    expect(r).toMatchObject({ mac: MAC_A, nickname: "Nodder", designId: "d-2", designName: "Nodder", lastContactAt: LATER, lastRead: null });
    expect(r.installed).toEqual({ revision: revisionOf(NODDER), snapshot: designSnapshot(NODDER), settings: settingsOf(NODDER, "Nodder"), firmwareVersion: "def5678", at: LATER });
    expect(r.backup).toEqual(before.backup);
    expect(DeviceRecordSchema.parse(JSON.parse(JSON.stringify(r)))).toEqual(r);
  });
  it("never keeps the device key or the server, whatever it is handed", () => {
    const settings = { ...settingsOf(POD), device: KEY, server: "https://poiara.example" };
    const list = recordInstall([], { mac: MAC_A, designId: "d", designName: "X", revision: "r", snapshot: designSnapshot(POD), settings, firmwareVersion: "v", at: AT, ownAddress: false });
    const read = recordContact(list, { mac: MAC_A, at: LATER, fw: "v", settings });
    expect(JSON.stringify(read)).not.toContain(KEY);
    expect(JSON.stringify(read)).not.toContain("poiara.example");
  });
  it("two robots are two records; changing or removing one leaves the other as it was", () => {
    const a = robot(MAC_A);
    const b = robot(MAC_B);
    const list = upsertDevice(upsertDevice([], a), b);
    expect(list.map((r) => suffixOf(r.mac)).sort()).toEqual(["0A1B", "E4F5"]);
    const named = recordApplied(list, MAC_A, { name: "Rosie" }, LATER);
    expect(named.find((r) => r.mac === MAC_A)!.nickname).toBe("Rosie");
    expect(named.find((r) => r.mac === MAC_B)).toBe(b);
    expect(removeDevice(named, MAC_A)).toEqual([b]);
  });
  it("deviceForDesign finds the robot a design was last installed on", () => {
    const old = robot(MAC_A);
    const recent = robot(MAC_B);
    recent.installed!.at = LATER;
    expect(deviceForDesign([old, recent], "d-1")?.mac).toBe(MAC_B);
    expect(deviceForDesign([recent, old], "d-1")?.mac).toBe(MAC_B);
    expect(deviceForDesign([old], "other")).toBeNull();
    expect(deviceForDesign([robot(MAC_A, POD, { designId: null })], "d-1")).toBeNull();
  });
  it("one broken record is dropped alone, and a record from before the newer fields still loads", () => {
    const plain = JSON.parse(JSON.stringify(robot())) as Record<string, unknown>;
    for (const k of ["designName", "zone", "ownAddress", "reportedFirmware"]) delete plain[k];
    const s = DevicesStateSchema.parse({ devices: [plain, { mac: "nope" }], pending: null });
    expect(s.devices).toHaveLength(1);
    expect(addressOf(s.devices[0])).toBeNull();
  });
});

describe("the name", () => {
  it("fits the robot's 24 bytes without cutting a character in half", () => {
    expect(fitName("  Clocky ")).toBe("Clocky");
    expect(fitName("a".repeat(30))).toBe("a".repeat(24));
    expect(fitName("é".repeat(13))).toBe("é".repeat(12));
    expect(fitName("Desk robot number one 🤖🤖")).toBe("Desk robot number one");
    expect(fitName("two\nlines\t")).toBe("two lines");
  });
});

describe("what the status line may say", () => {
  it("without a live link to this robot it is always the not-connected line", () => {
    const r = { ...robot(), lastContactAt: new Date().toISOString() };
    expect(statusText(r, null)).toBe("Not connected. Showing what was last installed or read.");
    expect(statusText(r, MAC_B)).toBe(NOT_CONNECTED);
    expect(statusText(r, MAC_A)).toBe(CONNECTED);
  });
  it("the address is the robot's own, and only for firmware that has it", () => {
    expect(addressOf(robot())).toBe("poiara-e4f5.local");
    expect(addressOf(robot(MAC_A, POD, { ownAddress: false }))).toBeNull();
  });
});

describe("changed on the robot since install", () => {
  const read = (over: object, at = LATER) => ({ ...robot(MAC_A, NODDER), lastRead: { settings: { ...settingsOf(NODDER), ...over }, at } });
  it("lists name, time zone, blink and nod, field by field, and nothing else", () => {
    expect(changedOnRobot(read({}))).toEqual([]);
    const all = changedOnRobot(read({ name: "Rosie", tz: LONDON, blink: 9, nod: { min: 80, max: 100, every: 60 }, features: ["clock"] }));
    expect(all.map((c) => c.field)).toEqual(["name", "tz", "blink", "nod"]);
    expect(all[0]).toMatchObject({ label: "Name", from: "Clocky", to: "Rosie" });
    expect(all[2]).toMatchObject({ from: "every 5 s", to: "every 9 s" });
    expect(all[3]).toMatchObject({ from: "70° to 110°, only when something happens", to: "80° to 100°, every 60 s" });
  });
  it("says nothing before a robot was read, or when nothing was installed from here", () => {
    expect(changedOnRobot(robot())).toEqual([]);
    expect(changedOnRobot({ ...read({ name: "Rosie" }), installed: null })).toEqual([]);
  });
  it("keeping the robot's values copies the changed ones into its own settings; the installed record is untouched", () => {
    const r = read({ name: "Rosie", blink: 9 });
    const kept = keepRobotValues(r);
    expect(kept.overrides).toEqual({ name: "Rosie", blink: 9 });
    expect(kept.nickname).toBe("Rosie");
    expect(kept.installed).toEqual(r.installed);
    expect(changedOnRobot(kept)).toEqual([]);
  });
  it("replacing them sends back only the changed fields, with the values this browser has", () => {
    expect(replaceValues(read({ name: "Rosie", blink: 9 }))).toEqual({ name: "Clocky", blink: 5 });
  });
});

describe("after settings were applied over USB", () => {
  it("they become the robot's own values, the last reading follows, and Installed stays the same", () => {
    const r = { ...robot(), lastRead: { settings: settingsOf(POD), at: AT } };
    const [n] = recordApplied([r], MAC_A, { name: "Rosie", tz: LONDON }, LATER, "Europe/London");
    expect(n.overrides).toEqual({ name: "Rosie", tz: LONDON });
    expect(n).toMatchObject({ nickname: "Rosie", zone: "Europe/London", lastContactAt: LATER });
    expect(n.lastRead).toEqual({ settings: settingsOf(POD, "Rosie", LONDON), at: LATER });
    expect(n.installed).toEqual(r.installed);
    expect(expectedSettings(n)).toMatchObject({ name: "Rosie", tz: LONDON, blink: 5 });
  });
  it("putting back an installed value does not pin it, but never drops a value that was already the robot's own", () => {
    expect(recordApplied([robot()], MAC_A, { name: "Clocky" }, LATER)[0].overrides).toEqual({});
    const own = robot(MAC_A, POD, { overrides: { name: "Clocky" } });
    expect(recordApplied([own], MAC_A, { name: "Clocky" }, LATER)[0].overrides).toEqual({ name: "Clocky" });
  });
});

describe("a USB check", () => {
  it("records the time, the reading and the firmware the robot reported", () => {
    const [r] = recordContact([robot()], { mac: MAC_A, at: LATER, fw: "zzz9999", settings: settingsOf(POD, "Rosie") });
    expect(r).toMatchObject({ lastContactAt: LATER, reportedFirmware: "zzz9999", nickname: "Clocky" });
    expect(r.lastRead).toEqual({ settings: settingsOf(POD, "Rosie"), at: LATER });
    expect(firmwareOf(r)).toEqual({ version: "zzz9999", source: "robot" });
    expect(firmwareOf(robot())).toEqual({ version: "abc1234", source: "install" });
  });
  it("without a settings reply it keeps the older reading", () => {
    const before = { ...robot(), lastRead: { settings: settingsOf(POD), at: AT } };
    expect(recordContact([before], { mac: MAC_A, at: LATER, fw: "v", settings: null })[0].lastRead).toEqual(before.lastRead);
  });
  it("never adds a robot by itself; adding one is its own step, with no install claimed", () => {
    expect(recordContact([], { mac: MAC_B, at: AT, fw: "v", settings: null })).toEqual([]);
    const [r] = addRobot([], { mac: MAC_B, at: AT, fw: "v", settings: settingsOf(POD, "Rosie") });
    expect(r).toMatchObject({ mac: MAC_B, nickname: "Rosie", designId: null, installed: null, overrides: {}, reportedFirmware: "v", ownAddress: true });
    expect(addRobot([], { mac: MAC_B, at: AT, fw: "v", settings: null })[0].nickname).toBe("Robot 0A1B");
    expect(addRobot([r], { mac: MAC_B, at: LATER, fw: "v", settings: null })).toHaveLength(1);
  });
});
