/** The "What you asked for" rows: always from the design as it is now, each with a way out. */
import { describe, expect, it } from "vitest";
import { applyEdits } from "@/chat/edits";
import { askedText } from "@/check/reportText";
import { requirementsOf, violations } from "@/check/requirements";
import { runChecks } from "@/feasibility/registry";
import type { ProjectDoc } from "@/model/project";
import { exportBlockers } from "@/ui/workspace/blockers";
import { deriveProject } from "@/ui/derive";
import { designWith } from "../../v1/_kit/docs";
import { ctxOf } from "../../v1/f/_ctx";

const silent = () =>
  applyEdits(designWith(["clock", "face"]), [
    { kind: "set_exclusions", add: [{ what: "sound", said: "silent" }], remove: [], origin: "described" },
    { kind: "set_rule", on: true, when: { kind: "at", time: "15:00", days: [1, 2, 3, 4, 5] }, do: [{ kind: "message", text: "Stretch" }], said: "stretch at 3 pm", origin: "chat" },
  ]).doc;
const rows = (d: ProjectDoc) => runChecks(ctxOf(d)).filter((c) => c.group === "requirements");
const row = (d: ProjectDoc, start: string) => rows(d).find((c) => c.id.startsWith(start))!;
/** A buzzer, its feature and a sounding rule, put in behind the exclusion's back, as an opened file can hold. */
const smuggled = (): ProjectDoc => {
  const d = silent();
  const loud = designWith(["clock", "face", "alarm-sound"]);
  return { ...d, features: loud.features, parts: loud.parts, pins: loud.pins, behavior: { ...d.behavior!, rules: d.behavior!.rules.map((r) => ({ ...r, do: [...r.do, { kind: "sound" as const, sound: "alarm" as const }] })) } };
};

describe("the rows for what was asked for", () => {
  it("met requests pass, beside the features, with where they came from in the person's words", () => {
    const d = silent();
    expect(rows(d).map((c) => [c.id.replace(/^f\.rule\..+/, "f.rule"), c.status])).toEqual([
      ["f.requirement.clock", "pass"],
      ["f.requirement.face", "pass"],
      ["f.exclude.sound", "pass"],
      ["f.rule", "pass"],
    ]);
    expect(askedText(row(d, "f.exclude"))).toBe("From your description: “silent”");
    expect(askedText(row(d, "f.rule"))).toBe("From the chat: “stretch at 3 pm”");
    expect(askedText(row(d, "f.requirement"))).toBeNull();
  });
  it("a broken exclusion fails and stops the export, and its fix takes the sound out and keeps the rest", () => {
    const d = smuggled();
    const r = row(d, "f.exclude.sound");
    expect(r).toMatchObject({ status: "fail", blocks: true });
    expect(exportBlockers(deriveProject(d), runChecks(ctxOf(d))).map((b) => b.text).join()).toMatch(/No sound: .*buzzer/i);
    const fixed = { ...d, ...r.fix!.patch!(d) };
    expect(violations(fixed, "sound")).toEqual([]);
    expect(row(fixed, "f.exclude.sound").status).toBe("pass");
    expect(fixed.features.filter((f) => f.enabled).map((f) => f.id)).toEqual(["clock", "face"]);
    expect(fixed.behavior!.rules[0]).toMatchObject({ on: true, do: [{ kind: "message", text: "Stretch" }] });
    expect(fixed.brief).toEqual(d.brief);
  });
  it("also takes out a buzzer that no feature asked for", () => {
    const d = silent();
    const stray = { ...d, parts: [...d.parts, { partId: "buzzer-passive-12mm" as const, qty: 1, role: "" }] };
    expect(violations({ ...stray, ...row(stray, "f.exclude.sound").fix!.patch!(stray) }, "sound")).toEqual([]);
  });
  it("a draft is unknown and opens its own rule on Behavior", () => {
    const d = silent();
    const off = { ...d, behavior: { ...d.behavior!, rules: d.behavior!.rules.map((r) => ({ ...r, on: false })) } };
    expect(row(off, "f.rule")).toMatchObject({ status: "unknown", fix: { tab: "behavior", ruleId: d.behavior!.rules[0].id } });
  });
  it("something ruled out in the same breath is unknown and points at the Bot tab, with no parts too", () => {
    const d: ProjectDoc = { ...silent(), brief: { ...silent().brief!, blocked: ["speech"] } };
    expect(row(d, "f.feature.speech")).toMatchObject({ status: "unknown", fix: { tab: "bot" } });
    const empty = { ...d, brief: { ...d.brief!, rules: [] }, parts: [], pins: [], features: [] };
    expect(rows(empty).map((c) => c.id)).toEqual(["f.feature.speech"]);
  });
  it("what is left out passes once the design does it, and can be dropped by hand", () => {
    const d = { ...designWith(["clock"]), unsupported: ["speaks out loud", "waters my plants"] };
    expect(row(d, "f.unsupported.0")).toMatchObject({ status: "fail" });
    expect(row(d, "f.unsupported.0").blocks).toBeFalsy();
    const talks = applyEdits(d, [{ kind: "set_features", add: ["speech"], remove: [] }]).doc;
    expect(row(talks, "f.unsupported.0").status).toBe("pass");
    expect(row(talks, "f.unsupported.0").fix).toBeUndefined();
    expect(row(d, "f.unsupported.1").fix!.patch!(d)).toEqual({ unsupported: ["speaks out loud"] });
  });
  it("says what requirementsOf says, every time", () => {
    for (const d of [silent(), smuggled()]) for (const r of requirementsOf(d)) expect(rows(d).find((c) => c.id === `f.${r.id}`)?.status, r.id).toBe(r.status === "met" ? "pass" : "fail");
  });
});
