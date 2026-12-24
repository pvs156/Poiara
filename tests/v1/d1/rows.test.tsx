// @vitest-environment jsdom
/** Item 5, behaviours 6 and 7: the Parts tab's rows and the guide's kit step. */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

vi.mock("@/ui/Viewer", () => ({ Viewer: () => null }));

import { PartsStep } from "@/ui/steps/Parts";
import { GuidePlayer } from "@/ui/guide/GuidePlayer";
import { WorkshopDialog } from "@/ui/ext/Workshop";
import { useInventory } from "@/stores/inventory";
import { useProject } from "@/model/store";
import { EMPTY_INVENTORY, type OwnedItem } from "@/inventory/types";
import { shownTicks } from "@/guide/progress";
import { buildGuide } from "@/guide/steps";
import type { PartId } from "@/model/ids";
import { LEGACY_DOC, olderWith as designWith, saved } from "../_kit/docs";
import type { ProjectDoc } from "@/model/project";
import { openDesign } from "../_kit/screens";
import { click, mount, type Mounted } from "../_kit/render";
import { estimateCost } from "@/cost/estimate";
import { getPart } from "@/catalog/parts";
import { owned } from "./items";

const doc = designWith(["clock", "face", "nod"]);
const BOARD = "esp32s3-devkitc1";
let m: Mounted | null = null;
beforeEach(() => useInventory.setState({ data: EMPTY_INVENTORY, writeError: null }));
afterEach(async () => {
  await m?.unmount();
  m = null;
  document.body.innerHTML = "";
});

const show = async (items: OwnedItem[], d: ProjectDoc = doc) => {
  useInventory.setState({ data: { items } });
  openDesign(d, "parts");
  m = await mount(
    <>
      <PartsStep />
      <WorkshopDialog />
    </>,
  );
};
const row = (partId: PartId) => [...document.querySelectorAll("table.bom tbody tr")].find((r) => r.textContent!.includes(getPart(partId).name))!;
const badge = (partId: PartId) => row(partId).querySelector(".inv-badge")!;
const button = (within: ParentNode, name: string) => [...within.querySelectorAll("button")].find((b) => b.textContent?.trim() === name);

describe("the Parts tab's rows", () => {
  it("nothing owned: need, have and to buy on every row, and no verdict", async () => {
    await show([]);
    expect(badge(BOARD).textContent).toBe("Need 1 · Have 0 · To buy 1");
    expect(badge("screws-m2x8").textContent).toBe("Need 10 · Have 0 · To buy 10");
    expect(document.querySelectorAll(".inv-badge")).toHaveLength(doc.parts.length);
  });
  it("a checked, fitting board: You have this, and only that row changes", async () => {
    await show([owned(BOARD)]);
    expect(badge(BOARD).textContent).toBe("Need 1 · Have 1 · To buy 0 You have this");
    expect(document.body.textContent!.match(/You have this/g)).toHaveLength(1);
  });
  it("part of what is needed: the numbers say it, without a verdict", async () => {
    await show([owned("screws-m2x8", { qty: 4 })]);
    expect(badge("screws-m2x8").textContent).toBe("Need 10 · Have 4 · To buy 6");
  });
  it("ordered parts come off To buy, so the badge and the cost panel say the same", async () => {
    const ordered = (status: "ordered" | "received" | "verified" | "mismatch", partId: PartId, qty: number) => ({ ...doc, sourcing: { lines: { [partId]: { status, qty, specRev: 1, updatedAt: "2026-12-21T10:00:00.000Z" } } } }) as ProjectDoc;
    const costLine = (partId: PartId) => estimateCost({ doc: useProject.getState().project, inventory: useInventory.getState().data.items, pieceVolumesMm3: null }).lines.find((l) => l.key === partId)!;
    for (const status of ["ordered", "received", "verified"] as const) {
      await show([], ordered(status, BOARD, 1));
      expect(badge(BOARD).textContent, status).toBe("Need 1 · Have 0 · To buy 0 (1 ordered)");
      expect(costLine(BOARD).packsToBuy).toBe(0);
      await m!.unmount();
      m = null;
    }
    // some owned, some ordered
    await show([owned("screws-m2x8", { qty: 4 })], ordered("ordered", "screws-m2x8", 5));
    expect(badge("screws-m2x8").textContent).toBe("Need 10 · Have 4 · To buy 1 (5 ordered)");
    expect(costLine("screws-m2x8").packsToBuy).toBe(1);
    await m!.unmount();
    m = null;
    // one that does not match counts for nothing
    await show([], ordered("mismatch", BOARD, 1));
    expect(badge(BOARD).textContent).toBe("Need 1 · Have 0 · To buy 1");
  });
  it("some fit and some do not: it does not call all of them wrong", async () => {
    await show([owned("wires-dupont-ff-20"), owned("wires-dupont-ff-20", { variant: { ends: "male" } })], { ...doc, parts: doc.parts.map((p) => (p.partId === "wires-dupont-ff-20" ? { ...p, qty: 2 } : p)) });
    expect(badge("wires-dupont-ff-20").textContent).toContain("Need 2 · Have 1 · To buy 1");
    expect(badge("wires-dupont-ff-20").textContent).toContain("Some of yours do not fit");
    expect(badge("wires-dupont-ff-20").textContent).not.toContain("Yours does not fit");
  });
  it("not checked: Might be yours, with the reason, and Edit opens that part", async () => {
    await show([owned("servo-sg90", { id: "other" }), owned(BOARD, { id: "b", checked: false, qty: 3 })]);
    expect(badge(BOARD).textContent).toContain("Might be yours: check it");
    expect(badge(BOARD).textContent).toContain("not checked it");
    expect(badge(BOARD).textContent).toContain("To buy 1");
    await click(button(badge(BOARD), "Edit"));
    const dialog = document.querySelector("dialog")!;
    expect(dialog.textContent).toContain("Workshop");
    expect(dialog.querySelector<HTMLInputElement>('input[type="number"]')!.value).toBe("3");
  });
  it("checked but the wrong variant: Yours does not fit, with the reason", async () => {
    await show([owned(BOARD, { variant: { memory: "N8R2", usb: "usb-c-two" } })]);
    expect(badge(BOARD).textContent).toContain("Yours does not fit");
    expect(badge(BOARD).textContent).toContain("N8R2");
    expect(badge(BOARD).textContent).toContain("To buy 1");
  });
  it("Details: I have this opens the Workshop form for that part, not checked", async () => {
    await show([]);
    await click(button(row("servo-sg90").querySelector(".row-details")!, "I have this"));
    const dialog = document.querySelector("dialog")!;
    expect(dialog.querySelector("select")!.value).toBe("servo-sg90");
    expect(dialog.querySelector<HTMLInputElement>('input[type="checkbox"]')!.checked).toBe(false);
  });
  it("Details lists what is already recorded, so the same part is not entered twice by mistake", async () => {
    await show([owned("servo-sg90", { qty: 2 })]);
    const details = row("servo-sg90").querySelector(".row-details")!;
    expect(details.textContent).toContain("You recorded 2 · Checked by you");
    expect(button(details, "I have this")).toBeUndefined();
    expect(button(details, "I have another")).toBeTruthy();
  });
  it("a part only older designs use cannot be recorded: it says so and offers no button", async () => {
    await show([], saved(LEGACY_DOC) as unknown as ProjectDoc);
    const details = row("oled-1.3-sh1106").querySelector(".row-details")!;
    expect(details.textContent).toContain("can't be added");
    expect(button(details, "I have this")).toBeUndefined();
  });
});

describe("the guide's kit step", () => {
  const kit = async (items: OwnedItem[], d: ProjectDoc = doc) => {
    useInventory.setState({ data: { items } });
    openDesign({ ...d, guide: { ...d.guide, current: 0 } });
    m = await mount(<GuidePlayer onExit={() => {}} />);
    return [...document.querySelectorAll(".buy-list li")];
  };
  const line = (lines: Element[], partId: PartId) => lines.find((l) => l.textContent!.startsWith(getPart(partId).name))!.textContent!;

  it("You have this beside a fully owned part, and nowhere else", async () => {
    const lines = await kit([owned(BOARD), owned("screws-m2x8", { qty: 4 }), owned("servo-sg90", { checked: false })]);
    expect(lines).toHaveLength(doc.parts.length);
    expect(line(lines, BOARD)).toContain("You have this");
    expect(lines.filter((l) => l.textContent!.includes("You have this"))).toHaveLength(1);
  });
  it("the needs list and every tick stay as they were", async () => {
    const steps = buildGuide(doc);
    await kit([]);
    // What is in the kit's rows is not listed again under them.
    const before = document.querySelector(".needs")!.textContent;
    expect(before).toContain("cable ties");
    expect(before).not.toContain("DevKitC");
    await click(document.querySelector('.done-box input[type="checkbox"]'));
    await m!.unmount();
    m = null;
    const ticked = useProject.getState().project;
    expect([...shownTicks(ticked, steps, [])]).toContain("kit");
    useInventory.setState({ data: { items: [owned(BOARD)] } });
    m = await mount(<GuidePlayer onExit={() => {}} />);
    expect(document.querySelector(".needs")!.textContent).toBe(before);
    expect(document.querySelector<HTMLInputElement>('.done-box input[type="checkbox"]')!.checked).toBe(true);
    expect(useProject.getState().project).toBe(ticked);
  });
});

describe("the design is left alone", () => {
  it("recording a part does not touch the saved design or its undo", async () => {
    await show([]);
    const { project, rev } = useProject.getState();
    useInventory.getState().setData({ items: [owned(BOARD)] });
    expect(useProject.getState().project).toBe(project);
    expect(useProject.getState().rev).toBe(rev);
  });
});
