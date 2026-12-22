// @vitest-environment jsdom
/** Choosing a printer: the Export card, My Workshop, the copy onto a design, the pack lines and the fit-test button. */
import { act } from "react";
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import type { BuiltCoupon } from "@/geometry/coupons";

const cad = vi.hoisted(() => ({ next: null as null | (() => Promise<unknown>), asked: [] as unknown[] }));
vi.mock("@/geometry/client", () => ({
  buildInWorker: () => new Promise(() => {}),
  buildCouponsInWorker: (p: unknown) => (cad.asked.push(p), cad.next!()),
}));

import { Slot } from "@/ui/ext/Slot";
import { ext } from "@/ui/ext/streams/e";
import { ExportStep } from "@/ui/steps/Export";
import { exportBlockers } from "@/ui/workspace/blockers";
import { useChecks } from "@/ui/ext/useChecks";
import { useDerived } from "@/ui/derive";
import { modelKey, useModel } from "@/ui/state";
import { useProject } from "@/model/store";
import { useWorkshop, WORKSHOP_KEY } from "@/stores/workshop";
import { GENERIC_FDM } from "@/print/profile";
import { printerFrom } from "@/catalog/printers";
import type { ProjectDoc } from "@/model/project";
import { change, click, mount, type Mounted } from "../_kit/render";
import { openDesign, openNothing } from "../_kit/screens";
import { bot, boxMesh } from "./mesh";

const Mount = ext.mount!;
let ui: Mounted | null = null;
beforeEach(() => {
  localStorage.clear();
  useWorkshop.setState({ data: { printer: null }, writeError: null });
  cad.asked = [];
});
afterEach(async () => {
  await ui?.unmount();
  ui = null;
  vi.restoreAllMocks();
});

/** Opens the design with pieces of about the real sizes as its built model. */
function open(doc: ProjectDoc) {
  const p = openDesign(doc, "export");
  const { width: w, depth: d, height: h } = p.shell.params;
  const mesh = (positions: Float32Array) => ({ positions, normals: new Float32Array(positions.length) });
  useModel.getState().set({
    pieces: [
      { name: "body", volume: 150_000, stl: new Uint8Array(84), mesh: mesh(boxMesh([-w / 2, -d / 2, 0], [w / 2, d / 2 - 2, h])) },
      { name: "back", volume: 15_000, stl: new Uint8Array(84), mesh: mesh(boxMesh([-w / 2, d / 2 - 2, 0], [w / 2, d / 2, h])) },
    ],
    builtKey: modelKey(useProject.getState().project),
    status: "ready",
  });
}
function Tab() {
  const d = useDerived();
  return <ExportStep onStartGuide={() => {}} onGo={() => {}} blockers={exportBlockers(d, useChecks())} />;
}
const q = <T extends Element = HTMLElement>(sel: string) => ui!.host.querySelector<T>(sel)!;
const field = (label: string, root: ParentNode = ui!.host) => {
  const l = [...root.querySelectorAll("label")].find((x) => x.textContent!.startsWith(label));
  if (!l) throw new Error(`no field "${label}"`);
  return l.querySelector<HTMLInputElement | HTMLSelectElement>("input, select")!;
};
/** Types or picks a value the way React hears it. */
async function put(el: HTMLInputElement | HTMLSelectElement, value: string) {
  await act(async () => {
    const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, value);
    el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
  });
}
const printer = () => useProject.getState().project.printer;
const card = () => q(".print-card");

describe("the Your printer card", () => {
  it("nothing picked: it says what it assumes, and still checks the pieces, counts plates and estimates", async () => {
    open(bot("pod"));
    ui = await mount(<Tab />);
    expect(field("Printer").value).toBe("");
    const t = card().textContent!;
    expect(t).toMatch(/Until you pick one, we assume a generic 220 × 220 × 220 mm printer/);
    expect(t).toMatch(/Every piece fits a printer this size/);
    expect(t).not.toMatch(/✓|Saved with this design/); // no tick, and nothing saved, for a printer nobody picked
    expect(t).toMatch(/plate/);
    expect(t).toMatch(/\d+ g of PLA/);
    expect(t).toContain("estimate, not sliced; your slicer's numbers are the real ones");
    expect(t).not.toMatch(/head|neck|\bpin/i);
    expect(t).not.toMatch(/as exported|about under/);
    expect(printer()).toBeUndefined();
  });
  it("picking one writes the design and the browser default, leaves chat Undo alone, and says where the sizes come from", async () => {
    open(bot("pod"));
    ui = await mount(<Tab />);
    const rev = useProject.getState().rev;
    await put(field("Printer"), "bambu-a1");
    expect(printer()).toEqual(printerFrom("bambu-a1"));
    expect(useWorkshop.getState().data.printer).toEqual(printerFrom("bambu-a1"));
    expect(JSON.parse(localStorage.getItem(WORKSHOP_KEY)!)).toEqual({ printer: printerFrom("bambu-a1") });
    expect(useProject.getState().rev).toBe(rev);
    expect(card().textContent).toContain("from the maker's published specs, not test-printed by us");
    expect(card().textContent).toMatch(/Saved .*in this browser only/);
  });
  it("nozzle, material and slicer can each be changed", async () => {
    open(bot("pod"));
    ui = await mount(<Tab />);
    await put(field("Printer"), "prusa-mk4s");
    await put(field("Nozzle"), "0.6");
    await put(field("Material"), "PETG");
    await put(field("Slicer"), "OrcaSlicer");
    expect(printer()).toEqual({ ...printerFrom("prusa-mk4s"), nozzleMm: 0.6, material: "PETG", slicer: "OrcaSlicer" });
    expect(card().textContent).toMatch(/g of PETG/);
  });
  it("a custom 120 mm bed names the piece that is too big with its size, and the export is blocked until it is changed back", async () => {
    open(bot("pod"));
    ui = await mount(<Tab />);
    const button = () => [...ui!.host.querySelectorAll("button")].find((b) => b.textContent === "Download build pack")!;
    expect(button().disabled).toBe(false);
    await put(field("Printer"), "custom");
    await put(field("Bed width"), "120");
    await put(field("Bed depth"), "120");
    expect(printer()).toMatchObject({ presetId: "custom", bed: { x: 120, y: 120, z: 220 } });
    expect(card().textContent).toMatch(/Too big for this printer: body \(124 × 127 × 108\.5 mm\)/);
    expect(q("#blockers-title").parentElement!.textContent).toMatch(/Print bed: The body \(/);
    expect(button().disabled).toBe(true);
    await put(field("Printer"), "generic-fdm");
    expect(printer()).toEqual(GENERIC_FDM);
    expect(button().disabled).toBe(false);
  });
  it("a bed size that makes no sense is refused in words, and the last good one is kept", async () => {
    open(bot("pod"));
    ui = await mount(<Tab />);
    await put(field("Printer"), "custom");
    for (const bad of ["", "7", "99999", "-5"]) {
      await put(field("Bed width"), bad);
      expect(printer()!.bed.x, bad).toBe(220);
      expect(card().textContent, bad).toMatch(/between 80 and 1000 mm/i);
    }
    await put(field("Bed width"), "300");
    expect(printer()!.bed.x).toBe(300);
    expect(card().textContent).not.toMatch(/between 80 and 1000 mm/i);
    await put(field("Name"), "Garage printer");
    expect(printer()!.name).toBe("Garage printer");
    await put(field("Name"), "  ");
    expect(printer()!.name).toBe("My printer");
  });
  it("shows a printer it doesn't know as a custom one, with its own sizes", async () => {
    open({ ...bot("pod"), printer: { ...GENERIC_FDM, presetId: "from-the-future", name: "Future One", nozzleMm: 0.5 } });
    ui = await mount(<Tab />);
    expect(field("Printer").value).toBe("custom");
    expect(field("Name").value).toBe("Future One");
    expect(field("Nozzle").value).toBe("0.5");
  });
  it("while the model is building, or can't be built, it says so instead of guessing", async () => {
    open(bot("pod"));
    ui = await mount(<Tab />);
    await change(() => useModel.getState().set({ status: "building" }));
    expect(card().textContent).toMatch(/once the model is built/);
    expect(card().textContent).not.toMatch(/Every piece fits/);
    await change(() => useModel.getState().set({ status: "error", error: "boom" }));
    expect(card().textContent).toMatch(/couldn't be built/);
    await change(() => {
      const { shell } = useProject.getState().project;
      useProject.getState().set({ shell: { ...shell, params: { ...shell.params, width: 60 } } });
    });
    expect(card().textContent).toMatch(/shape doesn't fit its parts/);
  });
  it("no parts yet: the choice is kept as the browser default only", async () => {
    openNothing();
    ui = await mount(<Slot name="export.top" />);
    expect(card().textContent).toMatch(/no parts yet/);
    await put(field("Printer"), "bambu-a1");
    expect(printer()).toBeUndefined();
    expect(useWorkshop.getState().data.printer!.presetId).toBe("bambu-a1");
    expect(field("Printer").value).toBe("bambu-a1");
    // The design holds nothing yet, so the card doesn't say it was saved with it.
    expect(card().textContent).not.toMatch(/Saved with this design/);
    expect(card().textContent).toMatch(/Saved in this browser only/);
  });
  it("sizes typed for a custom printer are still there after trying a listed one", async () => {
    open(bot("pod"));
    ui = await mount(<Tab />);
    await put(field("Printer"), "custom");
    await put(field("Bed width"), "310");
    await put(field("Name"), "Garage printer");
    await put(field("Printer"), "prusa-mk4s");
    await put(field("Material"), "PETG");
    await put(field("Printer"), "custom");
    expect(printer()).toMatchObject({ presetId: "custom", name: "Garage printer", bed: { x: 310, y: 220, z: 220 }, material: "PETG" });
  });
  it("shows it when the browser couldn't save the choice", async () => {
    open(bot("pod"));
    ui = await mount(<Tab />);
    await change(() => useWorkshop.setState({ writeError: "Couldn't save this in your browser." }));
    expect(card().querySelector("[role=alert]")!.textContent).toMatch(/Couldn't save/);
  });
});

describe("My Workshop's printer", () => {
  it("shows the browser default, and picking one changes the open design too", async () => {
    open(bot("pod"));
    ui = await mount(<Slot name="workshop.section" />);
    expect(ui.host.textContent).toMatch(/My printer/);
    expect(ui.host.textContent).toMatch(/Saved in this browser only/);
    await put(field("Printer"), "creality-ender-3-v3-se");
    expect(useWorkshop.getState().data.printer!.presetId).toBe("creality-ender-3-v3-se");
    expect(printer()!.presetId).toBe("creality-ender-3-v3-se");
    expect(ui.host.textContent).toMatch(/open design uses it too/);
  });
});

describe("the default on a new design", () => {
  it("is copied onto an open design that has parts and no printer, without counting as a design change", async () => {
    useWorkshop.setState({ data: { printer: printerFrom("bambu-a1") } });
    openNothing();
    ui = await mount(<Mount />);
    expect(printer()).toBeUndefined(); // nothing to print yet
    await change(() => useProject.getState().set({ ...bot("pod") }));
    const rev = useProject.getState().rev;
    expect(printer()).toEqual(printerFrom("bambu-a1"));
    await change(() => useProject.getState().set({ printer: undefined }));
    expect(printer()).toEqual(printerFrom("bambu-a1"));
    expect(useProject.getState().rev).toBe(rev);
  });
  it("never replaces a design's own printer, and does nothing when no default was picked", async () => {
    useWorkshop.setState({ data: { printer: printerFrom("bambu-a1") } });
    open({ ...bot("pod"), printer: printerFrom("prusa-mk4s") });
    ui = await mount(<Mount />);
    expect(printer()!.presetId).toBe("prusa-mk4s");
    await change(() => useWorkshop.setState({ data: { printer: null } }));
    await change(() => useProject.getState().set({ printer: undefined }));
    expect(printer()).toBeUndefined();
  });
});

describe("the pack list", () => {
  it("counts the plates for this printer, and says nothing it doesn't know while the model is building", async () => {
    open({ ...bot("pod"), printer: printerFrom("bambu-a1") });
    ui = await mount(<ul><Slot name="export.packList" /></ul>);
    expect([...ui.host.querySelectorAll("li")].map((l) => l.textContent).join("\n")).toMatch(/\d print plates?, laid out for Bambu Lab A1/);
    expect(ui.host.textContent).toMatch(/[Ff]it-test pieces/);
    await change(() => useModel.getState().set({ status: "building" }));
    expect(ui.host.textContent).not.toMatch(/\d print plate/);
    expect(ui.host.textContent).toMatch(/counted once the model is built/);
  });
  it("doesn't promise plates for a printer a piece is too big for", async () => {
    open({ ...bot("pod"), printer: { ...GENERIC_FDM, presetId: "custom", name: "Little printer", bed: { x: 120, y: 120, z: 220 } } });
    ui = await mount(<ul><Slot name="export.packList" /></ul>);
    expect(ui.host.textContent).not.toMatch(/laid out for/);
    expect(ui.host.textContent).toMatch(/the body and the back are too big for Little printer/);
  });
});

describe("Download fit-test pieces", () => {
  const one: BuiltCoupon[] = [{ id: "screen-mount", from: "body", positions: boxMesh([0, 0, 0], [10, 10, 10]), volume: 1000 }];
  const button = () => q<HTMLButtonElement>(".print-coupons button");
  function catchSave() {
    const saved: { name: string; blob: Blob }[] = [];
    let blob: Blob;
    vi.spyOn(URL, "createObjectURL").mockImplementation((b) => ((blob = b as Blob), "blob:test"));
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      saved.push({ name: this.download, blob });
    });
    return saved;
  }
  it("saves the slices without the full pack, even when the pack itself is blocked", async () => {
    open({ ...bot("pod"), printer: { ...GENERIC_FDM, presetId: "custom", bed: { x: 120, y: 120, z: 120 } } });
    cad.next = async () => one;
    ui = await mount(<Tab />);
    const saved = catchSave();
    expect(button().disabled).toBe(false);
    await click(button());
    await vi.waitFor(() => expect(saved).toHaveLength(1));
    await change(() => {});
    expect(saved[0].name).toBe("poiara-pod-fit-test.zip");
    expect(saved[0].blob.size).toBeGreaterThan(200);
    expect(q(".print-coupons").textContent).toMatch(/Saved poiara-pod-fit-test\.zip/);
    expect(cad.asked).toHaveLength(1);
  });
  it("shows it is working, then a failure in words, and can be tried again", async () => {
    open(bot("pod"));
    let fail!: (e: Error) => void;
    cad.next = () => new Promise((_, reject) => (fail = reject));
    ui = await mount(<Tab />);
    catchSave();
    await click(button());
    expect(button().disabled).toBe(true);
    expect(button().textContent).toMatch(/Cutting/);
    expect(q(".print-coupons [role=status]").textContent).toMatch(/can take a minute/);
    await change(() => fail(new Error("no solid")));
    expect(q(".print-coupons [role=alert]").textContent).toMatch(/couldn't be made.*no solid/i);
    expect(button().disabled).toBe(false);
  });
  it("is off, with the reason, when there are no parts or the shape doesn't fit them", async () => {
    openNothing();
    ui = await mount(<Slot name="export.bottom" />);
    expect(button().disabled).toBe(true);
    expect(q(".print-coupons").textContent).toMatch(/at least one feature/);
    await change(() => {
      const p = bot("pod");
      useProject.getState().replace({ ...p, shell: { ...p.shell, params: { ...p.shell.params, width: 60 } } });
    });
    expect(button().disabled).toBe(true);
    expect(q(".print-coupons").textContent).toMatch(/shape doesn't fit/);
  });
});
