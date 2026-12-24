import { describe, expect, it } from "vitest";
import { changeLines } from "@/chat/outcome";
import { restyle } from "@/derive/design";
import { designWith } from "../v1/_kit/docs";

describe("a new body and a new colour in one message", () => {
  const cube = designWith(["clock"], "rounded-cube", "a clock");
  const tv = { ...cube, ...restyle(cube, "retro-tv").patch };
  it("says both", () => {
    const yellow = { ...tv, shell: { ...tv.shell, params: { ...tv.shell.params, color: "#e0a40c" } } };
    const lines = changeLines(cube, yellow);
    expect(lines).toContain("The body is now the Retro TV.");
    expect(lines).toContain("It is yellow now.");
  });
  it("a body's own colour is not a change someone asked for", () => {
    expect(changeLines(cube, tv).join(" ")).not.toMatch(/colour|It is \w+ now/);
  });
});
