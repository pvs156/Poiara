import { describe, expect, it } from "vitest";
import { applyEdits } from "@/chat/edits";
import { requirementsOf } from "@/check/requirements";
import { designWith } from "../v1/_kit/docs";

const silent = () =>
  applyEdits(designWith(["clock"]), [
    { kind: "set_exclusions", add: [{ what: "sound", said: "silent" }], remove: [], origin: "described" },
    { kind: "set_rule", on: true, when: { kind: "at", time: "15:00", days: [1, 2, 3, 4, 5] }, do: [{ kind: "message", text: "Stretch" }], origin: "described" },
  ]).doc;
const statuses = (d: Parameters<typeof requirementsOf>[0]) => Object.fromEntries(requirementsOf(d).map((r) => [r.id.replace(/^rule\..+/, "rule"), r.status]));

describe("requirements are worked out from the design as it is", () => {
  it("met, with stable ids", () => {
    expect(statuses(silent())).toEqual({ "exclude.sound": "met", rule: "met" });
    expect(requirementsOf(silent()).map((r) => r.id)).toEqual(requirementsOf(silent()).map((r) => r.id));
  });
  it("a buzzer that got in anyway breaks it, by name", () => {
    const d = silent();
    const broken = { ...d, parts: [...d.parts, { partId: "buzzer-passive-12mm" as const, qty: 1, role: "sound" }] };
    const r = requirementsOf(broken).find((x) => x.id === "exclude.sound")!;
    expect(r.status).toBe("broken");
    expect(r.detail).toMatch(/buzzer/i);
  });
  it("a rule that is off is a draft, and a deleted one asks for nothing", () => {
    const d = silent();
    expect(statuses({ ...d, behavior: { ...d.behavior!, rules: d.behavior!.rules.map((r) => ({ ...r, on: false })) } }).rule).toBe("draft");
    expect(statuses({ ...d, behavior: { ...d.behavior!, rules: [] } })).toEqual({ "exclude.sound": "met" });
  });
  it("something left out before passes once the design does it", () => {
    const d = { ...designWith(["clock"]), unsupported: ["speaks out loud", "waters my plants"] };
    expect(statuses(d)).toEqual({ "unsupported.0": "unsupported", "unsupported.1": "unsupported" });
    expect(statuses({ ...d, ...applyEdits(d, [{ kind: "set_features", add: ["speech"], remove: [] }]).doc })).toEqual({ "unsupported.0": "met", "unsupported.1": "unsupported" });
  });
});
