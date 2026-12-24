/** "Tested" needs an exact match, sizes included, with an entry nobody has added yet. */
import { describe, it, expect } from "vitest";
import { TESTED_CONFIGS, readinessOf, type TestedConfig } from "@/model/readiness";
import { TEMPLATES, getTemplate } from "@/catalog/templates";
import { instantiateTemplate } from "@/templates/instantiate";
import type { ProjectDoc } from "@/model/project";

const clock = getTemplate("desk-clock")!;
const doc = instantiateTemplate(clock);
const ENTRY: TestedConfig = {
  styleId: clock.styleId,
  features: clock.features,
  parts: doc.parts.map((l) => l.partId),
  params: clock.params,
  evidence: { builtOn: "2027-01-15", notes: "an example for this test only", templateId: "desk-clock", templateVersion: 1 },
};
const read = (d: ProjectDoc, tested?: TestedConfig[]) => readinessOf(d, [], [], tested);
const sized = (params: Partial<ProjectDoc["shell"]["params"]>): ProjectDoc => ({ ...doc, shell: { ...doc.shell, params: { ...doc.shell.params, ...params } } });

describe("readinessOf with sizes and evidence", () => {
  it("an injected entry that matches the clock reads tested; colour does not matter", () => {
    expect(read(doc, [ENTRY])).toBe("tested");
    expect(read(sized({ color: "#000000" }), [ENTRY])).toBe("tested");
  });
  it.each(["width", "depth", "height", "cornerRadius", "headHeight", "neckGap", "faceScale"] as const)("one changed size (%s) reads experimental", (k) => {
    expect(read(sized({ [k]: doc.shell.params[k] + 0.5 }), [ENTRY])).toBe("experimental");
  });
  it("one changed part reads experimental", () => {
    expect(read({ ...doc, parts: doc.parts.map((l) => (l.partId === "ips-2.4-ili9341" ? { ...l, partId: "ips-1.69-st7789" as const } : l)) }, [ENTRY])).toBe("experimental");
    expect(read({ ...doc, parts: doc.parts.slice(1) }, [ENTRY])).toBe("experimental");
  });
  it("an entry without sizes still matches any size, as before", () => {
    const { params: _p, evidence: _e, ...old } = ENTRY;
    void _p;
    void _e;
    expect(read(sized({ width: 140 }), [old])).toBe("tested");
  });
  it("the shipped list is empty, so no template reads tested", () => {
    expect(TESTED_CONFIGS).toEqual([]);
    for (const t of TEMPLATES) expect(read(instantiateTemplate(t))).toBe("experimental");
  });
});
