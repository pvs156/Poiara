/** The settings backup file: what it holds, what it never holds, and what a restore may send. */
import { describe, it, expect } from "vitest";
import { backupName, backupText, readBackup } from "@/devices/backup";
import { AT, KEY, NODDER, MAC_A, POD, robot, settingsOf } from "./fixtures";

const read = (over: object = {}) => robot(MAC_A, NODDER, { lastRead: { settings: { ...settingsOf(NODDER), ...over }, at: AT } });

describe("the backup file", () => {
  it("holds the last read settings, with no device key, no server and no Wi-Fi details", () => {
    const text = backupText(read({ device: KEY, server: "https://poiara.example" }), AT)!;
    const file = JSON.parse(text);
    expect(file.settings).toEqual(settingsOf(NODDER));
    expect(text).not.toMatch(/"(device|server|ssid|password|wifi)"/i);
    expect(text).not.toContain(KEY);
    expect(file.robot).toEqual({ name: "Clocky", suffix: "E4F5" });
    expect(backupName(read())).toBe("poiara-clocky-e4f5-settings.json");
  });
  it("there is none before the robot was read", () => {
    expect(backupText(robot(MAC_A, POD), AT)).toBeNull();
  });
  it("the settings from before the last install make a file of their own, without the key", () => {
    const r = robot(MAC_A, NODDER, { backup: { settings: { ...settingsOf(NODDER, "Rosie"), device: KEY } as never, at: AT } });
    const text = backupText(r, AT, "before")!;
    expect(JSON.parse(text)).toMatchObject({ readAt: AT, settings: settingsOf(NODDER, "Rosie") });
    expect(text).not.toContain(KEY);
    expect(readBackup(text)).toMatchObject({ ok: true, values: { name: "Rosie" } });
    expect(backupName(r, "before")).toBe("poiara-clocky-e4f5-settings-before-install.json");
    expect(backupText(robot(MAC_A, NODDER), AT, "before")).toBeNull();
  });
  it("a restore gives back exactly name, time zone, blink and nod", () => {
    const r = readBackup(backupText(read({ name: "Rosie", blink: 9 }), AT)!);
    expect(r).toEqual({ ok: true, from: { name: "Clocky", suffix: "E4F5" }, readAt: AT, values: { name: "Rosie", tz: settingsOf(NODDER).tz, blink: 9, nod: { min: 70, max: 110, every: 0 } } });
  });
  it("an edited file is kept inside what the robot accepts", () => {
    const file = JSON.parse(backupText(read(), AT)!);
    file.settings.nod = { min: 0, max: 180, every: 99999 };
    file.settings.blink = 900;
    file.settings.name = "x".repeat(60);
    expect(readBackup(JSON.stringify(file))).toMatchObject({ ok: true, values: { nod: { min: 70, max: 110, every: 3600 }, blink: 60, name: "x".repeat(24) } });
  });
  it("refuses anything that is not a Poiara settings backup, in plain words", () => {
    for (const text of ["", "hello", "[]", "{}", JSON.stringify({ kind: "poiara-settings-backup", version: 1, settings: { name: 3 } })]) expect(readBackup(text)).toEqual({ ok: false, message: "This file is not a Poiara settings backup." });
    const newer = JSON.stringify({ ...JSON.parse(backupText(read(), AT)!), version: 2 });
    expect(readBackup(newer)).toEqual({ ok: false, message: "This backup was made by a newer version of Poiara. Reload the page and try again." });
  });
});
