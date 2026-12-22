/** Saved, installed and pending: what the draft has that the robot does not, field by field. */
import { describe, it, expect } from "vitest";
import { keptOnRobot, pendingFor, PENDING_NOTE } from "@/devices/pending";
import { revisionOf } from "@/model/v1/revision";
import type { ProjectDoc } from "@/model/project";
import { designWith } from "../_kit/docs";
import { GOOD } from "../_kit/fields";
import { LATER, LONDON, MAC_A, NODDER, NYC, POD, robot, settingsOf } from "./fixtures";

const here = { name: "Clocky", timeZone: "America/New_York" };
const kinds = (doc: ProjectDoc, r = robot(), opts = here) => Object.fromEntries(pendingFor(doc, r, opts).map((c) => [c.field, c.kind]));

describe("pendingFor", () => {
  it("nothing is pending right after an install", () => {
    expect(pendingFor(POD, robot(), here)).toEqual([]);
    expect(pendingFor(NODDER, robot(MAC_A, NODDER), here)).toEqual([]);
  });
  it("colour, prompt and guide progress are not something to install", () => {
    const doc = { ...POD, prompt: "other words", guide: { ...POD.guide, completed: ["kit"] }, shell: { ...POD.shell, params: { ...POD.shell.params, color: "#000000" } } };
    expect(pendingFor(doc, robot(), here)).toEqual([]);
  });
  it("editing the draft lists the change and leaves the installed snapshot deep-equal", () => {
    const r = robot();
    const before = JSON.parse(JSON.stringify(r));
    const p = pendingFor({ ...POD, shell: { ...POD.shell, params: { ...POD.shell.params, width: POD.shell.params.width + 6 } } }, r, here);
    expect(p).toEqual([{ field: "body.width", label: "Width", from: `${POD.shell.params.width} mm`, to: `${POD.shell.params.width + 6} mm`, kind: "rebuild" }]);
    expect(JSON.parse(JSON.stringify(r))).toEqual(before);
  });
  it("a change to parts, pins or body needs rewiring or reprinting, then a full install", () => {
    expect(PENDING_NOTE.rebuild).toBe("needs rewiring or reprinting, then a full install");
    const more = { ...designWith(["clock", "face", "alarm-sound"], "pod", "a pod clock"), layout: "zones" as const };
    const p = kinds(more);
    expect(p["feature.alarm-sound"]).toBe("install");
    const added = more.parts.filter((l) => !POD.parts.some((x) => x.partId === l.partId));
    expect(added.length).toBeGreaterThan(0);
    for (const l of added) expect(p[`part.${l.partId}`]).toBe("rebuild");
    expect(kinds({ ...POD, shell: NODDER.shell })["body.style"]).toBe("rebuild");
    const pin = POD.pins.find((x) => x.boardPin.startsWith("GPIO"))!;
    const moved = { ...POD, pins: POD.pins.map((x) => (x === pin ? { ...x, boardPin: "GPIO47" } : x)) };
    const [change, ...rest] = pendingFor(moved, robot(), here);
    expect(rest).toEqual([]);
    expect(change).toMatchObject({ field: `pins.${pin.partId}`, from: `${pin.partPin} ${pin.boardPin}`, to: `${pin.partPin} GPIO47`, kind: "rebuild" });
  });
  it("a new design name or time zone is a settings change, unless the robot has its own", () => {
    expect(pendingFor(POD, robot(), { ...here, name: "Rosie" })).toEqual([{ field: "name", label: "Name", from: "Clocky", to: "Rosie", kind: "settings" }]);
    expect(kinds(POD, robot(), { ...here, timeZone: "Europe/London" })).toEqual({ tz: "settings" });
    const own = robot(MAC_A, POD, { overrides: { name: "Bob", tz: NYC } });
    expect(pendingFor(POD, own, { name: "Rosie", timeZone: "Europe/London" })).toEqual([]);
  });
  it("behavior rules and quiet hours need a full install", () => {
    const p = pendingFor({ ...POD, behavior: { ...GOOD.behavior, timeZone: "America/New_York" } }, robot(), here);
    expect(p.map((c) => [c.field, c.kind])).toEqual([["behavior.rules", "install"], ["behavior.quietHours", "install"]]);
    expect(p[0]).toMatchObject({ from: "none", to: "5 rules" });
  });
  it("a design whose revision differs is never shown as having nothing pending", () => {
    const doc: ProjectDoc = { ...POD, substitutes: GOOD.substitutes };
    expect(revisionOf(doc)).not.toBe(revisionOf(POD));
    expect(pendingFor(doc, robot(), here)).toHaveLength(1);
  });
  it("a robot with nothing installed from here has nothing to compare", () => {
    expect(pendingFor(POD, robot(MAC_A, POD, { installed: null }), here)).toEqual([]);
  });
});

describe("keptOnRobot: where the design and the robot's own value differ", () => {
  const moved = { ...POD, behavior: { timeZone: "Europe/London", rules: [] } };
  it("lists the design's value and the one the robot keeps", () => {
    const own = robot(MAC_A, POD, { overrides: { name: "Bob", tz: NYC } });
    expect(keptOnRobot(moved, own, here)).toEqual([
      { field: "name", label: "Name", from: "Clocky", to: "Bob" },
      { field: "tz", label: "Time zone", from: "Europe/London", to: "America/New_York" },
    ]);
  });
  it("a value that only the design changed is pending, not kept", () => {
    expect(keptOnRobot(moved, robot(), here)).toEqual([]);
    expect(pendingFor(moved, robot(), here).map((c) => c.field)).toContain("tz");
  });
  it("a change seen in the last reading counts as the robot's own, and is not pending as well", () => {
    const read = robot(MAC_A, POD, { lastRead: { settings: settingsOf(POD, "Clocky", LONDON), at: LATER } });
    const tokyo = { ...POD, behavior: { timeZone: "Asia/Tokyo", rules: [] } };
    expect(keptOnRobot(tokyo, read, here)).toMatchObject([{ field: "tz", from: "Asia/Tokyo", to: "Europe/London" }]);
    expect(pendingFor(tokyo, read, here).map((c) => c.field)).not.toContain("tz");
  });
  it("says nothing for a robot that has the design's values, or was not installed from here", () => {
    expect(keptOnRobot(POD, robot(MAC_A, POD, { overrides: { name: "Clocky" } }), here)).toEqual([]);
    expect(keptOnRobot(moved, robot(MAC_A, POD, { installed: null, overrides: { name: "Bob" } }), here)).toEqual([]);
  });
});
