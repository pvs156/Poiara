import { describe, it, expect } from "vitest";
import { exportProjectJson, importProjectJson, STORAGE_KEY, DESIGNS_KEY } from "@/model/store";
import { newProject } from "@/model/project";

describe("project import/export", () => {
  it("rejects invalid JSON with a readable message", () => {
    expect(() => importProjectJson("{bad")).toThrow(/not a Poiara project/);
  });
  it("rejects valid JSON that is not a project", () => {
    expect(() => importProjectJson('{"hello":1}')).toThrow(/not a Poiara project/);
  });
  it("round-trips", () => {
    const p = newProject("desk robot");
    expect(importProjectJson(exportProjectJson(p))).toEqual(p);
  });
  it("uses the v1 storage key", () => {
    expect(STORAGE_KEY).toBe("poiara.project.v1");
  });
  it("keeps several designs under the designs key", () => {
    expect(DESIGNS_KEY).toBe("poiara.designs.v1");
  });
});
