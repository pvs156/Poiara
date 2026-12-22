/** Gap 14: which revision of a project is on which device, what is not on it yet, and the way back. */
import { describe, it, expect } from "vitest";
import { installsOf, matchesDevice, sameHardware } from "@/devices/installs";
import { linkDevice, otherDesign, recordInstall } from "@/devices/logic";
import { currentOf, earlierOf } from "@/devices/recovery";
import { DeviceRecordSchema, type DeviceRecord } from "@/devices/types";
import type { LocalDesign } from "@/model/designs";
import type { ProjectDoc } from "@/model/project";
import { designSnapshot, revisionOf } from "@/model/v1/revision";
import { designWith } from "../../v1/_kit/docs";
import { AT, LATER, MAC_A, MAC_B, robot, settingsOf } from "../../v1/i/fixtures";

const ZONE = "America/New_York";
const at = (time: string, text = "Stretch"): ProjectDoc => ({
  ...designWith(["clock", "reminders", "dismiss-button", "alarm-sound"], "retro-tv", "a tv that reminds me to stretch"),
  layout: "zones",
  behavior: { timeZone: ZONE, rules: [{ id: "stretch", on: true, when: { kind: "at", time, days: [1, 2, 3, 4, 5] }, do: [{ kind: "message", text }] }] },
});
const design = (doc: ProjectDoc): LocalDesign => ({ id: "d-1", name: "Clocky", doc, updatedAt: AT, baseUpdatedAt: null, dirty: true });
const THREE = at("15:00");
const FOUR = at("16:00");
const again = (r: DeviceRecord, doc: ProjectDoc) =>
  recordInstall([r], { mac: r.mac, designId: "d-1", designName: "Clocky", revision: revisionOf(doc), snapshot: designSnapshot(doc), settings: settingsOf(doc), firmwareVersion: "abc1234", at: LATER, timeZone: ZONE, ownAddress: true })[0];

describe("a project's devices", () => {
  it("names the device, its exact revision, and that nothing is waiting", () => {
    const [i, ...rest] = installsOf(design(THREE), [robot(MAC_A, THREE), robot(MAC_B, THREE, { designId: "other" })], ZONE);
    expect(rest).toEqual([]);
    expect(i).toMatchObject({ revision: revisionOf(THREE), at: AT, changes: [], summary: "Nothing to install" });
    expect(i.record.mac).toBe(MAC_A);
  });
  it("moving a reminder to 4 PM is one change, hardware unchanged, and says which", () => {
    const [i] = installsOf(design(FOUR), [robot(MAC_A, THREE)], ZONE);
    expect(i.summary).toBe("1 change to install, hardware unchanged");
    expect(i.hardwareSame).toBe(true);
    expect(i.changes).toEqual([{ field: "rule.stretch", label: "“Stretch”", from: "at 3 PM, Monday to Friday", to: "at 4 PM, Monday to Friday", kind: "install" }]);
  });
  it("another text, a switched-off rule, a new one and a removed one each count", () => {
    const rules = THREE.behavior!.rules;
    const changes = (next: typeof rules) => installsOf(design({ ...THREE, behavior: { timeZone: ZONE, rules: next } }), [robot(MAC_A, THREE)], ZONE)[0].changes.map((c) => `${c.label}: ${c.from} > ${c.to}`);
    expect(changes([{ ...rules[0], on: false }])).toEqual(["“Stretch”: on > off"]);
    expect(changes([{ ...rules[0], do: [{ kind: "message", text: "Stand up" }] }])).toEqual(["Rule at 3 PM, Monday to Friday: “Stretch” > “Stand up”"]);
    expect(changes([...rules, { ...rules[0], id: "n", when: { kind: "startup" } }])).toEqual(["“Stretch”: not on it > when the bot starts"]);
    expect(changes([])).toEqual(["“Stretch”: at 3 PM, Monday to Friday > removed"]);
  });
  it("a changed body says that the hardware changes too", () => {
    const wide = { ...FOUR, shell: { ...FOUR.shell, params: { ...FOUR.shell.params, width: FOUR.shell.params.width + 5 } } };
    const [i] = installsOf(design(wide), [robot(MAC_A, THREE)], ZONE);
    expect(i.hardwareSame).toBe(false);
    expect(i.summary).toBe("2 changes to install, 1 needs rewiring or reprinting");
  });
  it("a linked device that was not installed from here never claims a revision", () => {
    const [i] = installsOf(design(THREE), [robot(MAC_A, THREE, { installed: null })], ZONE);
    expect(i).toMatchObject({ revision: null, at: null, changes: [], hardwareSame: false });
    expect(i.summary).toBe("Installed version not known in this browser");
  });
});

describe("the earlier version", () => {
  it("is kept on an install, survives storage, and can be swapped back and forth", () => {
    const first = robot(MAC_A, THREE);
    expect(earlierOf(first, ZONE)).toBeNull();
    const second = again(first, FOUR);
    expect(DeviceRecordSchema.parse(JSON.parse(JSON.stringify(second))).previous?.revision).toBe(revisionOf(THREE));
    const back = earlierOf(second, ZONE)!;
    expect(revisionOf(back.doc)).toBe(revisionOf(THREE));
    expect(back).toMatchObject({ mac: MAC_A, designId: "d-1", keep: true });
    expect(again(second, back.doc).previous?.revision).toBe(revisionOf(FOUR));
  });
  it("reinstalling the same version does not lose it", () => {
    expect(again(again(robot(MAC_A, THREE), FOUR), FOUR).previous?.revision).toBe(revisionOf(THREE));
  });
  it("is forgotten when the device gets another project", () => {
    const [r] = recordInstall([again(robot(MAC_A, THREE), FOUR)], { mac: MAC_A, designId: "d-2", designName: "Other", revision: revisionOf(THREE), snapshot: designSnapshot(THREE), settings: settingsOf(THREE), firmwareVersion: "x", at: LATER, ownAddress: true });
    expect(r.previous).toBeUndefined();
  });
  it("is not offered when parts, wiring or body differ", () => {
    const pod = { ...designWith(["clock", "face"], "pod", "a pod"), layout: "zones" as const };
    expect(sameHardware(pod, THREE)).toBe(false);
    expect(earlierOf(again(robot(MAC_A, pod), THREE), ZONE)).toBeNull();
  });
});

describe("installing the project as it is now", () => {
  it("goes to that device only, and only with the same hardware", () => {
    expect(currentOf(design(FOUR), robot(MAC_A, THREE), ZONE)).toMatchObject({ doc: FOUR, designId: "d-1", designName: "Clocky", timeZone: ZONE, mac: MAC_A, keep: true });
    const pod = { ...designWith(["clock", "face"], "pod", "a pod"), layout: "zones" as const };
    expect(currentOf(design(pod), robot(MAC_A, THREE), ZONE)).toBeNull();
    expect(currentOf(design(FOUR), robot(MAC_A, THREE, { installed: null }), ZONE)).toBeNull();
  });
});

describe("a device from another browser", () => {
  const added = robot(MAC_A, THREE, { installed: null, designId: null, designName: undefined, lastRead: { settings: settingsOf(THREE, "Rosie"), at: AT } });
  it("is compared by features, pins and rules, not by name", () => {
    expect(matchesDevice(THREE, added)).toBe(true);
    expect(matchesDevice(FOUR, added)).toBe(false);
    expect(matchesDevice(THREE, { ...added, lastRead: null })).toBe(false);
  });
  it("can be linked to its project, without inventing an installed revision", () => {
    const [r] = linkDevice([added], MAC_A, "d-1", "Clocky");
    expect(r).toMatchObject({ designId: "d-1", designName: "Clocky", installed: null });
    expect(otherDesign(r, "Pod")).toContain("linked to another project in this browser: Clocky");
    // a device installed from here keeps the project it was installed with
    expect(linkDevice([robot(MAC_A, THREE)], MAC_A, "d-9", "X")[0].designId).toBe("d-1");
  });
});
