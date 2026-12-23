// @vitest-environment jsdom
/** The default printer is copied into a project once, with its first parts. A named printer with no known bed size is kept as that. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@/geometry/client", () => ({ buildInWorker: () => new Promise(() => {}), openInWorker: () => new Promise(() => {}), buildCouponsInWorker: () => new Promise(() => {}) }));

import { customPrinter, printerFrom } from "@/catalog/printers";
import { statusOf } from "@/check/status";
import { useChat } from "@/chat/store";
import { sendChat, startChat } from "@/chat/send";
import { runChecks } from "@/feasibility/registry";
import { startProject } from "@/landing/start";
import type { LocalDesign } from "@/model/designs";
import { ProjectDocSchema, type ProjectDoc } from "@/model/project";
import { useProject } from "@/model/store";
import { EMPTY_BRIEF } from "@/model/v1/brief";
import { printPrep } from "@/print/prep";
import { settingsText } from "@/print/settingsText";
import { useWorkshop } from "@/stores/workshop";
import { PrinterLine } from "@/ui/print/PrinterLine";
import { choosePrinter } from "@/ui/print/usePrinter";
import { ext } from "@/ui/ext/streams/e";
import { liveActions } from "@/ui/workspace/chatActions";
import { designWith, saved } from "../../v1/_kit/docs";
import { FAKE_PIECES } from "../../v1/_kit/pack";
import { change, mount, type Mounted } from "../../v1/_kit/render";
import { prepareBrowser } from "../../v1/_kit/screens";

const Mount = ext.mount!;
const PRUSA = printerFrom("prusa-mk4s"), A1 = printerFrom("bambu-a1-mini");
const s = () => useProject.getState();
const mine = () => s().project.printer;
const usual = (printer: typeof PRUSA | null) => useWorkshop.setState({ data: { printer }, writeError: null });
const bot = (): ProjectDoc => designWith(["clock"], "pod");
const local = (id: string, doc: ProjectDoc): LocalDesign => ({ id, name: id, doc, updatedAt: "2026-12-20T10:00:00.000Z", baseUpdatedAt: null, dirty: true });
let ui: Mounted | null = null;
beforeEach(() => {
  prepareBrowser();
  localStorage.clear();
  useChat.setState({ byDesign: {} });
  usual(PRUSA);
  vi.stubGlobal("fetch", async () => Promise.reject(new Error("offline")));
});
afterEach(async () => {
  await ui?.unmount();
  ui = null;
  vi.unstubAllGlobals();
});

describe("the default printer", () => {
  it("is never put into a project that already has parts: not on open, not on a switch, not when the default changes, not with an edit", async () => {
    s().apply({ designs: [local("a", bot()), local("b", bot())], openId: "a" });
    ui = await mount(<Mount />);
    expect(mine()).toBeUndefined();
    await change(() => s().open("b"));
    expect(mine()).toBeUndefined();
    await change(() => usual(customPrinter())); // Workshop > Custom, before a size is typed
    await change(() => usual({ ...customPrinter(), bed: { x: 300, y: 220, z: 220 } }));
    await change(() => s().set({ prompt: "edited" }));
    await change(() => s().set({ parts: designWith(["clock", "nod"], "pod").parts }));
    expect(s().designs.map((d) => d.doc.printer)).toEqual([undefined, undefined]);
  });
  it("goes into a new project with its first parts, once", async () => {
    startProject("pod");
    ui = await mount(<Mount />);
    expect(mine()).toBeUndefined();
    await change(() => startChat("a desk clock"));
    expect(s().project.parts.length).toBeGreaterThan(0);
    expect(mine()).toEqual(PRUSA);
    await change(() => usual(A1));
    expect(mine()).toEqual(PRUSA);
    // The reply is about what was said: nobody said a printer.
    expect(JSON.stringify(useChat.getState().byDesign[s().openId])).not.toMatch(/Prusa/);
    await change(() => sendChat("make it wider"));
    expect(JSON.stringify(useChat.getState().byDesign[s().openId])).not.toMatch(/Prusa/);
  });
  it("goes into the example, which starts with its parts", () => {
    startProject("silent-stretch-tv");
    expect(mine()).toEqual(PRUSA);
  });
  it("stays out of parts that came from another tab or the account, and of ones that Undo or Redo brings back", async () => {
    s().apply({ designs: [{ ...local("a", { ...bot(), parts: [], prompt: "" }), dirty: false }], openId: "a" });
    ui = await mount(<Mount />);
    await change(() => s().apply({ designs: [local("a", bot())], openId: "a" }));
    expect(s().project.parts.length).toBeGreaterThan(0);
    expect(mine()).toBeUndefined();
    await change(() => s().reset());
    await change(() => void s().undo());
    expect(s().project.parts.length).toBeGreaterThan(0);
    expect(mine()).toBeUndefined();
    await change(() => void s().undo());
    expect(s().project.parts).toEqual([]);
    await change(() => void s().redo());
    expect(s().project.parts.length).toBeGreaterThan(0);
    expect(mine()).toBeUndefined();
  });
});

describe("a printer that was named and has no known bed size", () => {
  const named = (doc = bot()): ProjectDoc => ({ ...doc, brief: { ...EMPTY_BRIEF, printerName: "Zorb 9" } });
  const ACTION = [{ kind: "printer" as const, label: "Add your printer" }];
  it("is a soft field: kept up to 80 characters, dropped alone when it is wrong, and not needed by an old design", () => {
    expect(ProjectDocSchema.parse(saved(named())).brief?.printerName).toBe("Zorb 9");
    for (const printerName of ["x".repeat(81), 7, null, {}]) {
      const brief = { exclude: [{ what: "sound", origin: "described" }], rules: [], blocked: [], printerName };
      const read = ProjectDocSchema.parse(saved({ ...bot(), brief })).brief!;
      expect(read.printerName).toBeUndefined();
      expect(read.exclude).toHaveLength(1);
    }
    const old = { exclude: [], rules: [], blocked: [] };
    expect(ProjectDocSchema.parse(saved({ ...bot(), brief: old })).brief).toEqual(old);
  });
  it("keeps the default out, and Add your printer there, until one is picked by hand", async () => {
    s().apply({ designs: [{ ...local("a", { ...bot(), parts: [] }) }], openId: "a" });
    ui = await mount(<><Mount /><PrinterLine /></>);
    await change(() => s().set({ brief: { ...EMPTY_BRIEF, printerName: "Zorb 9" }, parts: bot().parts }));
    expect(mine()).toBeUndefined();
    expect(liveActions(ACTION, s().project)).toEqual(ACTION);
    expect(ui.host.textContent).toBe("Printer: Zorb 9, whose bed size isn't known, so a default 220 × 220 × 220 mm bed is assumed.");
    await change(() => choosePrinter(A1));
    expect(mine()).toEqual(A1);
    expect(liveActions(ACTION, s().project)).toEqual([]);
    expect(ui.host.textContent).toBe("Printer: Bambu Lab A1 mini, this project's own printer.");
  });
  it("is said before there are parts too, over the default", async () => {
    s().apply({ designs: [local("a", named({ ...bot(), parts: [] }))], openId: "a" });
    ui = await mount(<PrinterLine />);
    expect(ui.host.textContent).toMatch(/^Printer: Zorb 9, whose bed size isn't known/);
  });
  it("is said by the print answer and the print settings", () => {
    const check = (doc: ProjectDoc) => runChecks({ doc, pieces: FAKE_PIECES.map((p) => ({ name: p.name, positions: p.mesh.positions, volume: p.volume })) } as unknown as Parameters<typeof runChecks>[0]);
    const print = (doc: ProjectDoc) => statusOf(check(doc), doc).lines.find((l) => l.id === "print")!;
    expect(print(named())).toMatchObject({ state: "unknown", text: expect.stringMatching(/Zorb 9.*bed size isn't known, so a default 220 × 220 × 220 mm bed is assumed/) });
    expect(print(bot()).text).not.toMatch(/isn't known/);
    const prep = printPrep(named(), []);
    expect(settingsText(named(), prep, null)).toMatch(/Zorb 9.*bed size isn't known/);
    expect(settingsText(named(), prep, null)).not.toContain("haven't picked a printer");
  });
});
