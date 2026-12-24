// @vitest-environment jsdom
/** History and the Parts tab give the same parts total for the same design, and History says what it leaves out. */
import { afterEach, beforeEach, expect, it } from "vitest";
import { SOLD_BY } from "@/catalog/packs";
import { getPart } from "@/catalog/parts";
import { estimateCost } from "@/cost/estimate";
import { TEMPLATES } from "@/catalog/templates";
import { capture } from "@/history/version";
import { openSource } from "@/model/designs";
import { useProject } from "@/model/store";
import { saveNamed, useHistory } from "@/stores/history";
import { instantiateTemplate } from "@/templates/instantiate";
import { Compare } from "@/ui/history/Compare";
import { HistoryDialog } from "@/ui/history/HistoryDialog";
import type { ProjectDoc } from "@/model/project";
import { olderWith as designWith } from "../../_kit/docs";
import { mount, type Mounted } from "../../_kit/render";
import { openDesign, openNothing } from "../../_kit/screens";

const WIRES = getPart("wires-dupont-ff-20").name;
const meta = { id: "v-1", designId: "d-1", createdAt: "2026-12-21T10:00:00.000Z", kind: "named" as const, label: "Clock", designName: "a clock" };
const partsTab = (doc: ProjectDoc) =>
  estimateCost({ doc, inventory: [], pieceVolumesMm3: null })
    .lines.filter((l) => l.group === "electronics" || l.group === "connectors")
    .reduce((a, l) => a + (l.fullCents ?? 0), 0);

let m: Mounted | null = null;
beforeEach(() => {
  openNothing();
  useHistory.setState({ data: { byDesign: {} }, writeError: null });
});
afterEach(async () => {
  await m?.unmount();
  m = null;
  delete SOLD_BY["wires-dupont-ff-20"];
});

it.each(TEMPLATES.map((t) => [t.id, t] as const))("%s: a version's total is the Parts tab's", (_id, t) => {
  const doc = instantiateTemplate(t);
  expect(capture(doc, meta).partsCents).toBe(partsTab(doc));
});

it("the History list and Compare name the part whose price isn't counted", async () => {
  SOLD_BY["wires-dupont-ff-20"] = "pack"; // no part is sold this way today
  openDesign({ ...designWith(["clock", "face"], "rounded-cube", "a clock"), region: "US" });
  const id = saveNamed(openSource(useProject.getState()), "Clock")!;
  m = await mount(<HistoryDialog onClose={() => {}} />);
  expect(document.body.textContent).toContain(`Not counted, no price yet: ${WIRES}.`);
  await m.unmount();
  m = await mount(<Compare versionId={id} />);
  expect(document.body.textContent).toContain(`Not counted, no price yet: ${WIRES}.`);
});
