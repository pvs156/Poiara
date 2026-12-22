import { describe, it, expect } from "vitest";
import { readinessOf, READINESS_COPY, TESTED_CONFIGS } from "@/model/readiness";
import { newProject, type ProjectDoc } from "@/model/project";
import { selectParts } from "@/derive/selectParts";
import { assignPins } from "@/derive/assignPins";
import type { FeatureId } from "@/model/ids";

const F: FeatureId[] = ["clock", "face", "nod"];
function design(): ProjectDoc {
  const p = newProject("desk bot");
  p.features = F.map((id) => ({ id, enabled: true }));
  p.parts = selectParts(F);
  p.pins = assignPins(p.parts);
  return p;
}
const issue = { message: "too tight" };

describe("readinessOf", () => {
  it("ships with no tested configurations", () => expect(TESTED_CONFIGS).toEqual([]));
  it("no parts is draft", () => expect(readinessOf(newProject("x"), [], [])).toBe("draft"));
  it("a fit issue is invalid", () => expect(readinessOf(design(), [issue], [])).toBe("invalid"));
  it("an export blocker is invalid", () => expect(readinessOf(design(), [], [{ text: "no pins" }])).toBe("invalid"));
  it("a valid design is experimental", () => expect(readinessOf(design(), [], [])).toBe("experimental"));
  it("an exact TESTED_CONFIGS match is tested", () => {
    const d = design();
    const cfg = [{ styleId: d.shell.styleId, features: [...F].sort(), parts: d.parts.map((x) => x.partId).sort() }];
    expect(readinessOf(d, [], [], cfg)).toBe("tested");
  });
  it("one different part id is experimental", () => {
    const d = design();
    const parts = d.parts.map((x) => x.partId).sort();
    parts[0] = "not-a-part" as never;
    expect(readinessOf(d, [], [], [{ styleId: d.shell.styleId, features: [...F].sort(), parts }])).toBe("experimental");
  });
  it("invalid beats tested", () => {
    const d = design();
    const cfg = [{ styleId: d.shell.styleId, features: [...F].sort(), parts: d.parts.map((x) => x.partId).sort() }];
    expect(readinessOf(d, [issue], [], cfg)).toBe("invalid");
  });
  it("has the four strings verbatim", () => {
    expect(READINESS_COPY.invalid).toBe("Not ready — fix the issues listed on the Export tab first.");
    expect(READINESS_COPY.draft).toBe("Draft — describe your bot to start.");
    expect(READINESS_COPY.tested).toBe("Tested — this combination has been built and checked.");
    expect(READINESS_COPY.experimental).toBe("Experimental — this combination hasn't been built and tested yet. The part sizes, print and wiring come from Poiara's catalogue, not from a finished build; check fit as you go.");
  });
});
