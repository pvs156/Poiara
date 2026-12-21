import { describe, it, expect } from "vitest";
import { newProject } from "@/model/project";
import { deriveFor, restyle } from "@/derive/design";
import { deriveProject } from "@/ui/derive";
import { exportBlockers } from "@/ui/workspace/blockers";

const classic = () => {
  // as the chat's first message does: pick the body (its defaults), then the features
  const start = newProject("a desk clock");
  const doc = { ...start, ...restyle(start, "rounded-cube").patch };
  return { ...doc, ...deriveFor(doc, ["clock", "face"], "rounded-cube").patch };
};

describe("exportBlockers", () => {
  it("has nothing to fix for the default Classic body with parts", () => {
    const doc = classic();
    expect(doc.shell.styleId).toBe("rounded-cube");
    expect(doc.parts.length).toBeGreaterThan(0);
    expect(exportBlockers(deriveProject(doc))).toEqual([]);
  });

  it("points a fit issue at the Bot tab, as one blocker", () => {
    const doc = classic();
    doc.shell = { ...doc.shell, params: { ...doc.shell.params, width: 40 } };
    const d = deriveProject(doc);
    expect(d.issues.length).toBeGreaterThan(0);
    const b = exportBlockers(d);
    expect(b).toHaveLength(1);
    expect(b[0].tab).toBe("bot");
    expect(b[0].text).toMatch(/width|fit|shape/i);
  });

  it("asks for parts when there are none", () => {
    const b = exportBlockers(deriveProject(newProject("")));
    expect(b).toHaveLength(1);
    expect(b[0].tab).toBe("bot");
  });
});
