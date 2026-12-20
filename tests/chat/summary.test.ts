import { describe, it, expect } from "vitest";
import { newProject, type ProjectDoc } from "@/model/project";
import { STYLES } from "@/geometry/styles";
import { checkFit } from "@/geometry/checks";
import { deriveFor } from "@/ui/steps/apply";
import { designSummary } from "@/chat/summary";

const classic = (): ProjectDoc => {
  const d = newProject("desk bot");
  return { ...d, shell: { styleId: "rounded-cube", params: { ...STYLES["rounded-cube"].defaults } }, ...deriveFor(d, ["clock", "face"], "rounded-cube") };
};
const bytes = (s: string) => new TextEncoder().encode(s).length;

describe("designSummary", () => {
  it("describes a default Classic design", () => {
    const d = classic();
    const s = designSummary(d, checkFit(d.parts, d.shell.styleId, d.shell.params));
    expect(s).toContain("Body: Rounded cube");
    expect(s).toContain('2.4" IPS colour screen');
    expect(s).toContain("SCL → GPIO12");
    expect(s).toContain("built: no");
    expect(bytes(s)).toBeLessThanOrEqual(8192);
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
});
