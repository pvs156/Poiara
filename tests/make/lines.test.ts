/** The live steps in the chat: only what has really happened, never a timer. */
import { describe, expect, it } from "vitest";
import { linesOf } from "@/ui/make/lines";
import { designWith } from "../v1/_kit/docs";

const doc = designWith(["clock", "face"], "retro-tv");
const text = (xs: ReturnType<typeof linesOf>) => xs.map((x) => `${x.now ? "… " : ""}${x.text}${x.note ? ` (${x.note})` : ""}`);

describe("the steps of a message", () => {
  it("a new robot: one line at a time, and a line has its result only once it is over", () => {
    expect(text(linesOf("reading", false, doc))).toEqual(["… Reading your request"]);
    expect(text(linesOf("choosing", false, doc))).toEqual(["Reading your request", "… Choosing the parts"]);
    expect(text(linesOf("building", false, doc))).toEqual(["Reading your request", `Choosing the parts (${doc.parts.length} parts)`, "… Drawing the body"]);
    expect(text(linesOf("wiring", false, doc)).at(-1)).toBe("… Planning the wires");
  });
  it("when it is over it says how many wires there are and what the power check found", () => {
    const all = linesOf("done", false, doc);
    expect(all.every((l) => !l.now)).toBe(true);
    expect(text(all).slice(3)).toEqual([`Planning the wires (${doc.pins.length} wires)`, expect.stringMatching(/^Checking the power \(OK, \d+% used\)$/)]);
  });
  it("a change to a robot doesn't claim to choose parts", () => {
    expect(text(linesOf("building", true, doc))).toEqual(["Reading your request", "… Drawing the body"]);
  });
});
