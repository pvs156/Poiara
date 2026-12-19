import { describe, it, expect } from "vitest";
import { newProject, ProjectDocSchema } from "@/model/project";

describe("ProjectDoc", () => {
  it("newProject parses with the schema", () => {
    const p = newProject("x");
    expect(ProjectDocSchema.parse(p)).toEqual(p);
    expect(p.version).toBe(1);
    expect(p.prompt).toBe("x");
    expect(p.firmware.status).toBe("none");
    expect(p.guide).toEqual({ completed: [], current: 0 });
  });
});
