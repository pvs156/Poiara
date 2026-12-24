// @vitest-environment jsdom
/** Every place that says where the part sizes come from says the same as FEASIBILITY.txt: the catalogue, not a datasheet. */
import { readFileSync } from "node:fs";
import { describe, it, expect, vi, afterEach } from "vitest";

vi.mock("@/ui/Viewer", () => ({ Viewer: () => null }));

import { printSettings } from "@/export/buildPack";
import { READINESS_COPY } from "@/model/readiness";
import { printPrep } from "@/print/prep";
import { settingsText } from "@/print/settingsText";
import { PartsStep } from "@/ui/steps/Parts";
import { olderWith as designWith } from "../../_kit/docs";
import { mount, type Mounted } from "../../_kit/render";
import { openDesign } from "../../_kit/screens";

const doc = designWith(["clock"], "pod");
let m: Mounted | null = null;
afterEach(async () => {
  await m?.unmount();
  m = null;
});

describe("part sizes are the catalogue's, and some of those are nominal", () => {
  const honest = (text: string) => {
    expect(text).toMatch(/sizes[^.;]*Poiara's catalogue/);
    expect(text).not.toMatch(/(sizes|parts)[^.;]*come from datasheets/i);
  };
  it("in PRINT-SETTINGS.txt", () => {
    const cube = { name: "body" as const, positions: new Float32Array([0, 0, 0, 10, 0, 0, 0, 10, 10]), volume: 1000 };
    honest(settingsText(doc, printPrep(doc, [cube]), null));
  });
  it("in the print settings of a pack made without a printer", () => honest(printSettings(doc, ["body", "back"])));
  it("on the Parts tab", async () => {
    openDesign(doc, "parts");
    m = await mount(<PartsStep />);
    honest(m.host.textContent!);
  });
  it("in the Experimental note", () => honest(READINESS_COPY.experimental));
  it("in the README", () => honest(readFileSync("README.md", "utf8")));
});
