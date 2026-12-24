// @vitest-environment jsdom
/** Item 6 in the Parts tab: the preview, Cancel, the swap, the row above the list and the way back, on the real store. */
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";

vi.mock("@/ui/Viewer", () => ({ Viewer: () => null }));
vi.mock("@/geometry/client", () => ({ buildInWorker: () => new Promise(() => {}), openInWorker: () => new Promise(() => {}) }));
/** Stand-ins for the history and the guide streams' contracts. */
const fake = vi.hoisted(() => ({ checkpoint: vi.fn(), restoreVersion: vi.fn(), invalidateFor: vi.fn() }));
vi.mock("@/stores/checkpoint", () => ({ checkpoint: fake.checkpoint, restoreVersion: fake.restoreVersion }));
vi.mock("@/commission/invalidate", () => ({ invalidateFor: fake.invalidateFor }));

import { PartsStep } from "@/ui/steps/Parts";
import { SUBSTITUTES } from "@/catalog/substitutes";
import { buildGuide } from "@/guide/steps";
import { shownDone, tick } from "@/guide/progress";
import { useProject } from "@/model/store";
import { designSnapshot, type DesignSnapshot } from "@/model/v1/revision";
import type { PartId } from "@/model/ids";
import { ProjectDocSchema, type ProjectDoc } from "@/model/project";
import { olderWith as designWith, saved } from "../_kit/docs";
import { change, click, mount, type Mounted } from "../_kit/render";
import { openDesign } from "../_kit/screens";

const BIG = "ips-2.4-st7789" as const;
const SMALL = "ips-1.69-st7789" as const;
let m: Mounted;
let versions: Record<string, DesignSnapshot> = {};
/** What was called, in order: the version must be saved before the design changes. */
let log: string[] = [];
let stop = () => {};
const entries = [...SUBSTITUTES];
beforeEach(() => {
  versions = {};
  log = [];
  fake.checkpoint.mockReset().mockImplementation((reason: string) => {
    log.push(`checkpoint ${reason}`);
    const id = `v-${Object.keys(versions).length + 1}`;
    versions[id] = designSnapshot(useProject.getState().project);
    return id;
  });
  fake.restoreVersion.mockReset().mockImplementation((id: string) => {
    if (!versions[id]) return false;
    useProject.getState().set({ substitutes: undefined, ...saved(versions[id]) });
    return true;
  });
  fake.invalidateFor.mockReset().mockReturnValue({});
});
afterEach(async () => {
  stop();
  SUBSTITUTES.splice(0, SUBSTITUTES.length, ...entries);
  await m?.unmount();
});

const open = async (doc: ProjectDoc = designWith(["clock", "face", "nod"])) => {
  openDesign(doc, "parts");
  m = await mount(<PartsStep />);
};
const doc = () => useProject.getState().project;
const rev = () => useProject.getState().rev;
const ids = () => doc().parts.map((l) => l.partId);
const detail = (id: PartId) => m.host.querySelector(`[data-spec="${id}"]`)!;
const button = (root: Element, name: string) => [...root.querySelectorAll("button")].find((b) => b.textContent === name);
const panel = () => m.host.querySelector(".sub-panel");
const row = () => m.host.querySelector(".sub-row");
const openPanel = () => click(button(detail(BIG), "See what changes"));
const use = async () => {
  await openPanel();
  await click(button(panel()!, "Use this screen"));
};

describe("Seller has a different one?", () => {
  it("a part with no approved alternative says why, with nothing to press", async () => {
    await open();
    const none = detail("servo-sg90").querySelector(".sub-none")!;
    expect(none.textContent).toContain("Seller has a different one?");
    expect(none.textContent).toContain("No approved alternative yet for the SG90 servo.");
    expect(none.querySelector("button")).toBeNull();
  });
  it("the preview shows sizes, mounting, pins, wires, software, price, prints and the label", async () => {
    await open();
    await openPanel();
    const text = panel()!.textContent!;
    for (const t of ["Alternative screen. Not built and tested.", "70 × 43 × 4.6 mm", "31.5 × 39 × 4.5 mm", "Behind the window in the head", "Same labels", "No wire moves", "needs an install after the swap", "$2.00 less", "head", "No current figure"]) expect(text, t).toContain(t);
    expect(text).not.toMatch(/reprint these pieces and reinstall/);
  });
  it("Cancel writes nothing: the stored design is the same JSON and rev has not moved", async () => {
    await open();
    const before = JSON.stringify(doc()), r = rev();
    const sets = vi.fn();
    stop = useProject.subscribe(sets);
    await openPanel();
    await click(button(panel()!, "Cancel"));
    expect(panel()).toBeNull();
    expect(JSON.stringify(doc())).toBe(before);
    expect(rev()).toBe(r);
    expect(sets).not.toHaveBeenCalled();
    expect(fake.checkpoint).not.toHaveBeenCalled();
  });
  it("a built design is told it must reprint and reinstall", async () => {
    await open({ ...designWith(["clock", "face", "nod"]), installedAt: "2026-12-01T10:00:00.000Z" });
    await openPanel();
    expect(panel()!.textContent).toContain("You will need to reprint these pieces and reinstall.");
  });
  it("says that the old screen was already ordered, before the swap", async () => {
    await open();
    await openPanel();
    expect(panel()!.textContent).not.toContain("You marked");
    await m.unmount();
    await open({ ...designWith(["clock", "face", "nod"]), sourcing: { lines: { [BIG]: { status: "ordered", qty: 1, specRev: 1, updatedAt: "x" } } } });
    await openPanel();
    expect(panel()!.textContent).toContain("You marked the 2.4-inch screen as “Ordered”. This design won't use it after the swap: cancel or return it, or keep it for another bot.");
  });
  it("a swap that can't be made says why and can only be closed", async () => {
    await open({ ...designWith(["clock", "face", "nod"]), layout: "legacy" });
    await openPanel();
    expect(panel()!.querySelector('[role="alert"]')!.textContent).toMatch(/older body/);
    expect(button(panel()!, "Use this screen")).toBeUndefined();
    await click(button(panel()!, "Close"));
    expect(panel()).toBeNull();
  });
  it("names the ticked guide steps that will need doing again", async () => {
    const d = designWith(["clock", "face", "nod"]);
    await open(buildGuide(d).slice(0, 4).reduce((x, s) => ({ ...x, ...tick(x, s, true) }), d));
    await openPanel();
    expect(panel()!.textContent).toContain("Check your kit");
    expect(panel()!.textContent).not.toContain("Mount the ESP32 board");
  });
});

describe("Use this screen", () => {
  it("saves a version first, then changes the design once, with that version's id on the swap", async () => {
    await open();
    stop = useProject.subscribe((s, p) => void (s.project !== p.project && log.push("set")));
    const r = rev();
    await use();
    expect(log).toEqual(["checkpoint before-substitution", "set"]);
    expect(rev()).toBe(r + 1);
    expect(ids()).toContain(SMALL);
    expect(ids()).not.toContain(BIG);
    expect(doc().substitutes).toMatchObject([{ from: BIG, to: SMALL, checkpoint: "v-1" }]);
    expect(Number.isNaN(Date.parse(doc().substitutes![0].at))).toBe(false);
    expect(doc().firmware).toEqual({ status: "none", files: {} });
  });
  it("still works when no version could be saved", async () => {
    fake.checkpoint.mockReturnValue(null);
    await open();
    await use();
    expect(ids()).toContain(SMALL);
    expect(doc().substitutes![0].checkpoint).toBeUndefined();
  });
  it("unticks only the steps that changed, plus what invalidateFor returns", async () => {
    const d = designWith(["clock", "face", "nod"]);
    fake.invalidateFor.mockImplementation((x: ProjectDoc) => ({ guide: { ...x.guide, completed: x.guide.completed.filter((id) => id !== "board") } }));
    await open(buildGuide(d).reduce((x, s) => ({ ...x, ...tick(x, s, true) }), d));
    await use();
    const done = shownDone(doc(), buildGuide(doc()));
    expect(done.has("prep")).toBe(true);
    expect(done.has("board")).toBe(false);
    expect(done.has("display")).toBe(false);
    expect(fake.invalidateFor.mock.calls.at(-1)![1]).toEqual([BIG, SMALL]);
  });
  it("offers it beside the replacement of a screen that did not match", async () => {
    await open({ ...designWith(["clock", "face", "nod"]), sourcing: { lines: { [BIG]: { status: "mismatch", qty: 1, specRev: 1, updatedAt: "x", failedChecks: ["size"] } } } });
    const bad = m.host.querySelector(".src-bad")!;
    await click(button(bad, "See what changes"));
    await click(button(bad, "Use this screen"));
    expect(ids()).toContain(SMALL);
  });
  it("a made-up pair says part, not screen", async () => {
    SUBSTITUTES.push({ from: "servo-sg90", to: "buzzer-passive-12mm", label: "Made up", evidence: "datasheet", note: "Only here." });
    await open();
    await click(button(detail("servo-sg90"), "See what changes"));
    await click(button(panel()!, "Use this part"));
    expect(ids()).toContain("buzzer-passive-12mm");
    expect(row()!.textContent).toContain("Using the buzzer.");
  });
});

describe("the row above the list", () => {
  it("names the screen, the pieces to print again and the label, and the new row points back to it", async () => {
    await open();
    expect(row()).toBeNull();
    await use();
    expect(row()!.textContent).toContain("Using the 1.69-inch screen. Reprint: head, screen frame.");
    expect(row()!.textContent).toContain("Alternative screen. Not built and tested.");
    expect(row()!.textContent).toContain("The “Draws about” line below the list leaves this part out: there is no current figure for it yet.");
    expect(detail(SMALL).textContent).toContain("You chose this in place of the 2.4-inch screen.");
    expect(detail(SMALL).textContent).not.toContain("No approved alternative yet");
  });
  it("is still there after a save and reload", async () => {
    await open();
    await use();
    const back = saved(doc());
    await m.unmount();
    await open(back);
    expect(row()!.textContent).toContain("Using the 1.69-inch screen.");
  });
  it("is still there when account sync hands the design back", async () => {
    await open();
    await use();
    const { designs, openId } = useProject.getState();
    const synced = saved(designs).map((d) => ({ ...d, doc: ProjectDocSchema.parse(d.doc) }));
    await change(() => useProject.getState().apply({ designs: synced, openId }));
    expect(ids()).toContain(SMALL);
    expect(row()!.textContent).toContain("Using the 1.69-inch screen.");
    await click(button(row()!, "Switch back"));
    expect(fake.restoreVersion).toHaveBeenCalledWith("v-1");
  });
  it("is hidden while the design has no screen, and says so when the alternative was withdrawn", async () => {
    await open();
    await use();
    SUBSTITUTES.length = 0;
    await change(() => useProject.getState().set({ shell: { ...doc().shell } }));
    expect(row()!.textContent).toContain("no longer on the approved list");
    await change(() => useProject.getState().set({ parts: doc().parts.filter((l) => l.partId !== SMALL) }));
    expect(row()).toBeNull();
  });
});

describe("Switch back", () => {
  it("restores the saved version when nothing changed since: parts, pins and shell as before", async () => {
    await open();
    const before = saved(designSnapshot(doc()));
    await use();
    await click(button(row()!, "Switch back"));
    expect(fake.restoreVersion).toHaveBeenCalledWith("v-1");
    expect(saved(designSnapshot(doc()))).toEqual(before);
    expect(row()).toBeNull();
    expect(m.host.querySelector(".sub-done")!.textContent).toContain("Switched back to the 2.4-inch screen.");
  });
  it("marks both screens for a new check", async () => {
    await open();
    await use();
    fake.invalidateFor.mockReset().mockReturnValue({ commission: { op: 3 } });
    await click(button(row()!, "Switch back"));
    expect(fake.invalidateFor.mock.calls[0][1]).toEqual([BIG, SMALL]);
    expect(doc().commission).toEqual({ op: 3 });
  });
  it.each([
    ["no version was saved", () => fake.checkpoint.mockReturnValue(null)],
    ["the version is gone", () => fake.restoreVersion.mockReturnValue(false)],
  ])("re-derives when %s, without asking, because there are no edits to lose", async (_, arrange) => {
    arrange();
    await open();
    const { parts, pins, shell } = saved(doc());
    await use();
    await click(button(row()!, "Switch back"));
    expect(saved({ parts: doc().parts, pins: doc().pins, shell: doc().shell })).toEqual({ parts, pins, shell });
    expect(saved(doc())).not.toHaveProperty("substitutes");
    expect(row()).toBeNull();
  });
  it("asks when the design changed after the swap; keeping the screen changes nothing", async () => {
    await open();
    await use();
    await change(() => useProject.getState().set({ shell: { ...doc().shell, params: { ...doc().shell.params, color: "#123456" } } }));
    await click(button(row()!, "Switch back"));
    expect(row()!.textContent).toContain("You changed the design after this swap");
    const before = JSON.stringify(doc());
    await click(button(row()!, "Keep the 1.69-inch screen"));
    expect(JSON.stringify(doc())).toBe(before);
    await click(button(row()!, "Switch back"));
    await click(button(row()!, "Switch back and keep my changes"));
    expect(fake.restoreVersion).not.toHaveBeenCalled();
    expect(ids()).toContain(BIG);
    expect(doc().shell.params.color).toBe("#123456");
  });
  it("asks on a built bot, which has to be printed and installed again", async () => {
    await open();
    await use();
    await change(() => useProject.getState().markInstalled(useProject.getState().openId, "2026-12-21T12:00:00.000Z"));
    await click(button(row()!, "Switch back"));
    expect(row()!.textContent).toContain("reprint these pieces and reinstall");
    expect(ids()).toContain(SMALL);
    await click(button(row()!, "Switch back anyway"));
    expect(ids()).toContain(BIG);
  });
  it("says why when the old part no longer fits, and changes nothing", async () => {
    await open(designWith(["clock", "face"], "pod"));
    await use();
    const s = doc().shell;
    await change(() => useProject.getState().set({ shell: { ...s, params: { ...s.params, height: 45, width: 60, depth: 60 } } }));
    const before = JSON.stringify(doc());
    await click(button(row()!, "Switch back"));
    await click(button(row()!, "Switch back and keep my changes"));
    expect(row()!.querySelector('[role="alert"]')!.textContent).toMatch(/fit/);
    expect(JSON.stringify(doc())).toBe(before);
  });
});
