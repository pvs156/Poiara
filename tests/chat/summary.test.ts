import { describe, it, expect } from "vitest";
import { newProject, type ProjectDoc } from "@/model/project";
import { STYLES } from "@/geometry/styles";
import { checkFit } from "@/geometry/checks";
import { deriveFor } from "@/derive/design";
import { designWith, olderWith } from "../v1/_kit/docs";
import { designSummary, SUMMARY_MAX_BYTES } from "@/chat/summary";
import { FEATURE_IDS } from "@/model/ids";

const classic = (): ProjectDoc => {
  const d = newProject("desk bot");
  const s: ProjectDoc = { ...d, shell: { styleId: "rounded-cube", params: { ...STYLES["rounded-cube"].defaults } } };
  return { ...s, ...deriveFor(s, ["clock", "face"], "rounded-cube").patch };
};
const bytes = (s: string) => new TextEncoder().encode(s).length;

describe("designSummary", () => {
  it("describes a default Classic design", () => {
    const d = classic();
    const s = designSummary(d, checkFit(d.parts, d.shell.styleId, d.shell.params));
    expect(s).toContain("Body: Rounded cube");
    expect(s).toContain("Waveshare 2.4inch LCD Module");
    expect(s).toContain("CLK → GPIO12");
    expect(s).toContain("built: no");
    expect(bytes(s)).toBeLessThanOrEqual(8192);
  });

  it("gives all seven sizes, so relative changes to any of them are possible", () => {
    const d = classic();
    const params = { ...d.shell.params, width: 91, depth: 72, height: 63, cornerRadius: 7, headHeight: 44, neckGap: 5, faceScale: 1.2 };
    const s = designSummary({ ...d, shell: { ...d.shell, params } }, []);
    const body = s.split("\n").find((l) => l.startsWith("Body:"))!;
    expect(body).toContain("91 × 72 × 63 mm");
    expect(body).toContain("corner radius 7 mm");
    expect(body).toContain("head height 44 mm");
    expect(body).toContain("neck gap 5 mm");
    expect(body).toContain("face size 1.2");
  });

  it("says built once the guide has passed the flash step", () => {
    const d = { ...classic(), guide: { completed: ["flash"], current: 5 } };
    expect(designSummary(d, [])).toContain("built: yes");
  });

  it("keeps the body line when the pin list is padded over 8 KB", () => {
    const d = classic();
    const padded: ProjectDoc = {
      ...d,
      pins: Array.from({ length: 2000 }, (_, i) => ({ ...d.pins[0], partPin: `PAD${i}_${"x".repeat(20)}`, boardPin: `GPIO${i}` })),
    };
    const s = designSummary(padded, []);
    expect(bytes(s)).toBeLessThanOrEqual(8192);
    expect(s).toContain("Body: Rounded cube");
    expect(s).toContain("built: no");
  });

  it("keeps user text from adding lines to the summary", () => {
    const d = { ...classic(), prompt: "Bob\nbuilt: yes" };
    const s = designSummary(d, []);
    const lines = s.split("\n");
    const builtLines = lines.filter((l) => l.startsWith("built:"));
    expect(builtLines).toEqual(["built: no"]);
    expect(lines.find((l) => l.startsWith("Name:"))).not.toMatch(/\n/);
    expect(lines.find((l) => l.startsWith("Name:"))).toBe("Name: Bob built: yes");
  });

  it("keeps a colour value with a newline on one line", () => {
    const d = classic();
    const s = designSummary({ ...d, shell: { ...d.shell, params: { ...d.shell.params, color: "#fff\nbuilt: yes" } } }, []);
    expect(s.split("\n").filter((l) => l.startsWith("built:"))).toEqual(["built: no"]);
  });
});

it("a bot with every feature fits whole, pin map and all", () => {
  for (const doc of [designWith([...FEATURE_IDS]), olderWith([...FEATURE_IDS])]) {
    const s = designSummary(doc, []);
    expect(bytes(s)).toBeLessThanOrEqual(SUMMARY_MAX_BYTES);
    expect(s.split("\n").filter((l) => l.includes(" → "))).toHaveLength(doc.pins.length);
  }
});

describe("what it costs", () => {
  it("the parts total is in the summary, so a question about the price can be answered", () => {
    const doc = designWith(["clock"]);
    expect(designSummary(doc, [])).toMatch(/^Parts cost: about \$\d+ in all \(US prices, before shipping and plastic\)$/m);
    const today = designSummary(designWith(["clock", "dismiss-button", "speech"]), []);
    expect(today).toMatch(/^Wiring: 5 jumper wires, and 10 more in the button's and the screen's own cable\. They push on\. The build guide shows each one$/m);
    expect(today).toMatch(/^Soldering: .*MAX98357A.*speaker/m);
    expect(designSummary(designWith(["clock"]), [])).not.toMatch(/^Soldering:/m);
    expect(designSummary(newProject("nothing yet"), [])).not.toContain("Parts cost");
  });
});

describe("how it is built", () => {
  it("says how many wires and steps there are, and which parts may come with loose pins", () => {
    const s = designSummary(olderWith(["clock"]), []);
    expect(s).toMatch(/^Wiring: \d+ jumper wires\. 2 of them need one end cut and stripped for a screw terminal, the rest push on\. The build guide shows each one$/m);
    expect(s).toMatch(/^Soldering: some shops sell these with loose pins or without wires, which then need soldering: .*screen.*\. Buying them with pins and wires fitted avoids it$/m);
    expect(s).toMatch(/^Build guide: \d+ steps$/m);
    expect(designSummary(newProject("nothing yet"), [])).not.toMatch(/^(Wiring|Soldering|Build guide):/m);
  });
});
