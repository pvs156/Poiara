/** Building the real one, a step at a time in the chat. It keeps the same record as the full guide. */
import { beforeEach, describe, expect, it } from "vitest";
import { buildGuide } from "@/guide/steps";
import { guideTicks } from "@/commission/checks";
import { resumeIndex } from "@/commission/resume";
import { useProject } from "@/model/store";
import { advance, buildAt, goBack, isYes, sceneOf } from "@/ui/make/build";
import { designWith, olderWith } from "../v1/_kit/docs";

const doc = () => useProject.getState().project;
const at = () => buildGuide(doc())[resumeIndex(doc())].id;
const goTo = (id: string) => { for (let n = 0; at() !== id; n++) {
    if (n > 200) throw new Error(`the guide never gets to ${id}`);
    advance(true);
  }
};
beforeEach(() => useProject.getState().replace(designWith(["clock", "face", "nod"], "rounded-cube")));

describe("one thing at a time", () => {
  it("a step without wires is done with one yes, and is ticked in the guide too", () => {
    expect(at()).toBe("kit");
    advance();
    expect(at()).toBe("print");
    advance();
    expect(at()).toBe("prep");
    expect(guideTicks(doc()).has("kit")).toBe(true);
  });
  it("wires go in one by one; the step is ticked with the last", () => {
    goTo("wire-ips-2.4-ili9341");
    const { operations } = buildAt(doc());
    for (let i = 0; i < operations.length; i++) {
      expect(at()).toBe("wire-ips-2.4-ili9341");
      expect(buildAt(doc()).op).toBe(i);
      expect(guideTicks(doc()).has("wire-ips-2.4-ili9341")).toBe(false);
      advance();
    }
    expect(at()).not.toBe("wire-ips-2.4-ili9341");
    expect(guideTicks(doc()).has("wire-ips-2.4-ili9341")).toBe(true);
  });
  it("back goes to the wire before, and from a step's first to the step before", () => {
    goTo("wire-ips-2.4-ili9341");
    advance();
    goBack();
    expect(buildAt(doc())).toMatchObject({ op: 0 });
    goBack();
    expect(at()).not.toBe("wire-ips-2.4-ili9341");
  });
  it("the test step isn't passed while a check has no answer", () => {
    goTo("test");
    advance();
    expect(at()).toBe("test");
    expect(guideTicks(doc()).has("test")).toBe(false);
  });
});

describe("what the robot shows meanwhile", () => {
  it("the wires that are in, with the part in hand standing out", () => {
    goTo("wire-ips-2.4-ili9341");
    const first = sceneOf(doc());
    expect(first).toMatchObject({ inside: true, about: "ips-2.4-ili9341" });
    // The first lines say where to hold things and in what order: then come the wires.
    while (buildAt(doc()).operations[buildAt(doc()).op].wire === undefined) advance();
    expect(sceneOf(doc()).strands!.length).toBeGreaterThan(0);
  });
  it("closed for printing and once it is switched on; open while the bare board gets its software", () => {
    goTo("print");
    expect(sceneOf(doc())).toMatchObject({ inside: false, printing: true });
    goTo("prep");
    expect(sceneOf(doc())).toMatchObject({ inside: false, printing: false });
    goTo("flash");
    expect(sceneOf(doc())).toMatchObject({ inside: true, printing: false });
    goTo("close");
    expect(sceneOf(doc())).toMatchObject({ inside: false, printing: false });
  });
  it("cut open again for the hinge, which can't be seen from outside", () => {
    useProject.getState().replace(olderWith(["clock", "face", "nod"], "rounded-cube"));
    goTo("head");
    expect(sceneOf(doc())).toMatchObject({ inside: true, hinge: true });
    advance();
    expect(sceneOf(doc())).toMatchObject({ inside: false });
  });
});

describe("saying yes in the chat", () => {
  it.each(["It's in", "done", "Next!", "I have the parts", "it’s printed", "ok"])("%s", (t) => expect(isYes(t)).toBe(true));
  it.each(["make it blue", "it's in the wrong pin", "is it done?", "next to the board?"])("not: %s", (t) => expect(isYes(t)).toBe(false));
});
