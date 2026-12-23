// @vitest-environment jsdom
/** A printer picked for a project is that project's; the default changes only when asked. */
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@/geometry/client", () => ({ buildInWorker: () => new Promise(() => {}), openInWorker: () => new Promise(() => {}), buildCouponsInWorker: () => new Promise(() => {}) }));

import { printerFrom } from "@/catalog/printers";
import { applyEdits } from "@/chat/edits";
import { useProject } from "@/model/store";
import { useWorkshop } from "@/stores/workshop";
import { ext } from "@/ui/ext/streams/e";
import { Slot } from "@/ui/ext/Slot";
import { change, click, mount, type Mounted } from "../../v1/_kit/render";
import { openDesign, openNothing } from "../../v1/_kit/screens";
import { designWith } from "../../v1/_kit/docs";
import { PrinterLine } from "@/ui/print/PrinterLine";

const Mount = ext.mount!;
const A1 = printerFrom("bambu-a1-mini"), PRUSA = printerFrom("prusa-mk4s");
const mine = () => useProject.getState().project.printer;
const usual = () => useWorkshop.getState().data.printer;
let ui: Mounted | null = null;
beforeEach(() => {
  localStorage.clear();
  useWorkshop.setState({ data: { printer: null }, writeError: null });
});
afterEach(async () => {
  await ui?.unmount();
  ui = null;
});
const button = (name: string) => [...ui!.host.querySelectorAll("button")].find((b) => b.textContent === name);
const pick = (id: string) =>
  act(async () => {
    const el = ui!.host.querySelector("select")!;
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(el, id);
    el.dispatchEvent(new Event("change", { bubbles: true }));
  });
const scope = () => ui!.host.querySelector(".print-scope")!.textContent!;

describe("the printer card", () => {
  it("picking is for this project; making it the default is a second step", async () => {
    useWorkshop.setState({ data: { printer: PRUSA } });
    openDesign({ ...designWith(["clock"], "pod"), printer: PRUSA }, "export");
    ui = await mount(<Slot name="export.top" />);
    expect(scope()).toMatch(/Prusa MK4S.*your default/i);
    expect(button("Make this my default")).toBeUndefined();
    await pick("bambu-a1-mini");
    expect(mine()).toEqual(A1);
    expect(usual()).toEqual(PRUSA);
    expect(scope()).toMatch(/Bambu Lab A1 mini.*this project's own/i);
    await click(button("Make this my default"));
    expect(usual()).toEqual(A1);
    expect(scope()).toMatch(/your default/i);
    expect(button("Make this my default")).toBeUndefined();
  });
  it("nothing picked: it names the generic sizes it assumes, and that nobody chose them", async () => {
    openDesign(designWith(["clock"], "pod"), "export");
    ui = await mount(<Slot name="export.top" />);
    expect(scope()).toMatch(/Generic FDM.*not chosen/i);
  });
  it("the default can be put back on a project with its own", async () => {
    useWorkshop.setState({ data: { printer: PRUSA } });
    openDesign({ ...designWith(["clock"], "pod"), printer: A1 }, "export");
    ui = await mount(<Slot name="export.top" />);
    await click(button("Use it for this bot"));
    expect(mine()).toEqual(PRUSA);
  });
});

describe("the default", () => {
  it("changed in Workshop, leaves every project that has a printer alone", async () => {
    openDesign({ ...designWith(["clock"], "pod"), printer: A1 });
    ui = await mount(<><Mount /><Slot name="workshop.section" /></>);
    await pick("prusa-mk4s");
    expect(usual()).toEqual(PRUSA);
    expect(mine()).toEqual(A1);
  });
  it("isn't touched by a printer named in chat", () => {
    const doc = applyEdits(designWith(["clock"], "pod"), [{ kind: "set_printer", presetId: "bambu-a1-mini" }]).doc;
    openDesign(doc);
    expect([mine(), usual()]).toEqual([A1, null]);
  });
  it("shows on a new project, with where it comes from", async () => {
    openNothing();
    await change(() => useProject.getState().set({ printer: undefined }));
    ui = await mount(<PrinterLine />);
    expect(ui.host.textContent).toMatch(/Generic FDM.*not chosen/i);
    await change(() => useWorkshop.setState({ data: { printer: PRUSA } }));
    expect(ui.host.textContent).toMatch(/Prusa MK4S.*your default/i);
  });
});
