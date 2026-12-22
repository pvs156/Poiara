import { describe, it, expect } from "vitest";
import { CHAPTERS, REST, chapterAt, storyState, restScroll, factsFor } from "../../src/landing/story";

describe("story timeline", () => {
  it("has the five chapters in order", () => {
    expect(CHAPTERS.map((c) => c.word)).toEqual(["NOD", "SHAPE", "WIRE", "CODE", "BUILD"]);
  });

  it("each resting point belongs to its own chapter", () => {
    REST.forEach((p, i) => expect(chapterAt(p)).toBe(i));
  });

  it("starts assembled and still", () => {
    const s = storyState(0);
    for (const k of ["apart", "out", "ghost", "wired", "alive", "zoom", "typed"] as const) expect(s[k]).toBe(0);
  });

  it("Shape rests with the shell apart and the parts out, shell still solid", () => {
    const s = storyState(REST[1]);
    expect(s).toMatchObject({ chapter: 1, apart: 1, out: 1, ghost: 0, wired: 0 });
  });

  it("Wire rests close up with the parts mounted, shell ghosted and wires drawn", () => {
    expect(storyState(REST[2])).toMatchObject({ chapter: 2, apart: 0, out: 0, ghost: 1, wired: 1, zoom: 1, alive: 0 });
  });

  it("Code rests with the screen awake and the code fully typed", () => {
    expect(storyState(REST[3])).toMatchObject({ chapter: 3, apart: 0, alive: 1, typed: 1, ghost: 1 });
  });

  it("Build rests assembled and pulled back", () => {
    expect(storyState(REST[4])).toMatchObject({ chapter: 4, apart: 0, ghost: 0, zoom: 0, out: 0 });
  });

  it("every value stays between 0 and 1 across the scroll", () => {
    for (let p = 0; p <= 1; p += 0.005) {
      const s = storyState(p);
      for (const k of ["apart", "out", "ghost", "wired", "alive", "zoom", "typed", "nod"] as const) {
        expect(s[k]).toBeGreaterThanOrEqual(0);
        expect(s[k]).toBeLessThanOrEqual(1);
      }
    }
  });

  it("reduced motion snaps to the chapter's resting state, with no nod", () => {
    expect(storyState(0.45, true)).toEqual({ ...storyState(REST[2]), nod: 0 });
    expect(storyState(0.95, true).nod).toBe(0);
  });

  it("restScroll maps a chapter to a scroll offset inside the track", () => {
    expect(restScroll(0, 5000, 1000)).toBe(0);
    expect(restScroll(2, 5000, 1000)).toBeCloseTo(REST[2] * 4000);
  });
});

describe("chapter facts", () => {
  const data = { styleName: "Rounded cube", size: [80, 80, 127] as [number, number, number], pieces: 5, parts: 5, wires: 11, solder: "Some displays ship with loose pins.", lines: 83, guideSteps: 13, bed: "119 × 119 mm", printTime: "7.5–21.5 h", handsOn: "Not timed yet" };

  it("are real values, never filler", () => {
    for (const id of ["shape", "wire", "code", "build"] as const) {
      const facts = factsFor(id, data);
      expect(facts.length).toBeGreaterThan(0);
      for (const [, v] of facts) expect(v).not.toMatch(/^(yes|no)$/i);
    }
  });

  it("Build shows the guide step count, this body's printer bed, and printing apart from hands-on time", () => {
    const f = Object.fromEntries(factsFor("build", data));
    expect(f["Guide steps"]).toBe("13");
    expect(f["Printer bed"]).toBe("At least 119 × 119 mm");
    expect(f["Print time"]).toBe("7.5–21.5 h, estimate");
    expect(f["Hands-on time"]).toBe("Not timed yet");
  });

  it("Shape shows the size in millimetres", () => {
    expect(Object.fromEntries(factsFor("shape", data))["Size"]).toBe("80 × 80 × 127 mm");
  });

  it("Shape counts the printed pieces it is given, hinge pin included", () => {
    expect(Object.fromEntries(factsFor("shape", data))["Printed pieces"]).toBe("5");
    expect(CHAPTERS[1].body).not.toMatch(/four pieces/);
  });

  it("hero has no facts", () => {
    expect(factsFor("hero", data)).toEqual([]);
  });
});
