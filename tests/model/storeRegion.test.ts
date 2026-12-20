import { describe, it, expect } from "vitest";
import { useProject } from "@/model/store";
import { isCountry } from "@/catalog/regions";
import { newProject } from "@/model/project";

describe("store regions", () => {
  it("gives every design a region: new, applied and replaced ones", () => {
    useProject.getState().newDesign("a lamp");
    expect(isCountry(useProject.getState().project.region)).toBe(true);
    const at = "2026-12-01T00:00:00.000Z";
    useProject.getState().apply({ designs: [{ id: "x", name: null, doc: newProject("old"), updatedAt: at, baseUpdatedAt: null, dirty: false }], openId: "x" });
    expect(isCountry(useProject.getState().project.region)).toBe(true);
    useProject.getState().replace(newProject("imported"));
    expect(isCountry(useProject.getState().project.region)).toBe(true);
  });
});
