// @vitest-environment jsdom
/** Opening a project file on the Export tab replaces the whole design. It asks before it loses anything Undo can't bring back. */
import { it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("@/ui/Viewer", () => ({ Viewer: () => null }));
vi.mock("@/firmware/useFirmware", () => ({ useFirmware: () => ({ firmware: null, state: "ready" }), loadFirmware: async () => null }));

import { exportProjectJson, useProject } from "@/model/store";
import type { ProjectDoc } from "@/model/project";
import { ExportStep } from "@/ui/steps/Export";
import { designWith } from "../../_kit/docs";
import { change, mount, type Mounted } from "../../_kit/render";
import { openDesign, openNothing } from "../../_kit/screens";

const at = "2026-12-20T10:00:00.000Z";
const clock = (): ProjectDoc => ({ ...designWith(["clock", "face"], "pod", "a clock"), region: "US", layout: "zones" });
const fileDoc = (): ProjectDoc => ({ ...designWith(["clock"], "rounded-cube", "the file's bot"), region: "US" });
const project = () => useProject.getState().project;
const ask = vi.fn<(question: string) => boolean>(() => false);
let m: Mounted;

async function show(over: Partial<ProjectDoc>) {
  openDesign({ ...clock(), ...over }, "export");
  m = await mount(<ExportStep onStartGuide={() => {}} blockers={[]} onGo={() => {}} />);
}
async function choose(doc: ProjectDoc) {
  const input = m.host.querySelector<HTMLInputElement>('input[type="file"][accept=".json,application/json"]')!;
  Object.defineProperty(input, "files", { value: [{ text: async () => exportProjectJson(doc) }], configurable: true });
  await change(async () => {
    input.dispatchEvent(new Event("change", { bubbles: true }));
    await new Promise((r) => setTimeout(r, 20));
  });
}

beforeEach(() => {
  openNothing();
  ask.mockReset().mockReturnValue(false);
  vi.stubGlobal("confirm", ask);
});
afterEach(async () => {
  await m.unmount();
  vi.unstubAllGlobals();
});

const LOSSES: [string, Partial<ProjectDoc>, string][] = [
  ["a part marked Ordered", { sourcing: { lines: { "ips-2.4-st7789": { status: "ordered", qty: 1, specRev: 1, updatedAt: at } } } }, "what you marked as ordered, received or checked"],
  ["a delivery that did not match", { sourcing: { lines: { "ips-2.4-st7789": { status: "mismatch", qty: 1, specRev: 1, updatedAt: at } } } }, "what you marked as ordered, received or checked"],
  ["a replacement still to order", { sourcing: { lines: {}, replacing: { "ips-2.4-st7789": ["pins"] } } }, "what you marked as ordered, received or checked"],
  ["typed prices", { costs: { overrides: { amazon: { "ips-2.4-st7789": 12 } }, shippingUsd: 5, taxUsd: 2 } }, "your prices and cost choices"],
  ["measured parts", { measured: ["ips-2.4-st7789"] }, "the parts you measured"],
  ["check results", { commission: { checks: { time: { status: "pass", source: "person", fp: "x", at } } } }, "the results of the bot's checks"],
  ["a guide test answered", { guide: { completed: [], current: 0, tests: { time: { answer: "no", fp: "x" } } } }, "the results of the bot's checks"],
  ["a replaced part", { commission: { replaced: { "ips-2.4-st7789": at } } }, "the parts you marked as replaced"],
  ["answers about the build", { intake: { must: ["clock"], budgetUsd: 60, wifi: "yes" } }, "your answers about budget, tools and Wi-Fi"],
  ["a saved simulation", { sim: { script: [{ at: 0, type: "power-on" }] } }, "your simulation"],
  ["ticked guide steps", { guide: { completed: ["kit"], current: 1 } }, "the ticked guide steps"],
  ["an install date", { installedAt: at }, "the install date"],
];

it.each(LOSSES)("asks when the open design has %s, and No keeps it", async (_what, over, named) => {
  await show(over);
  const before = project();
  await choose(fileDoc());
  expect(ask).toHaveBeenCalledOnce();
  const question = ask.mock.calls[0][0];
  expect(question).toContain(named);
  // Only what this design has is named.
  for (const other of new Set(LOSSES.map((l) => l[2]))) if (other !== named) expect(question).not.toContain(other);
  expect(question).toContain("Undo brings back the design, but not");
  expect(question).toContain("New project");
  expect(project()).toEqual(before);
});

it("names everything that goes in one question, and Yes opens the file", async () => {
  ask.mockReturnValue(true);
  await show({ ...LOSSES[0][1], ...LOSSES[3][1], installedAt: at });
  await choose(fileDoc());
  expect(ask).toHaveBeenCalledOnce();
  for (const i of [0, 3, 11]) expect(ask.mock.calls[0][0]).toContain(LOSSES[i][2]);
  expect(project().prompt).toBe("the file's bot");
});

it.each<[string, Partial<ProjectDoc>]>([
  ["nothing but its design", {}],
  ["only what the app records by itself", { intake: { must: ["clock"], nice: [], choice: "x", confirmedAt: at }, commission: { currentId: "kit", op: 0, revision: "b0", steps: ["kit"] }, sourcing: { lines: {}, bought: ["r0"] } }],
])("doesn't ask when the open design has %s", async (_what, over) => {
  await show(over);
  await choose(fileDoc());
  expect(ask).not.toHaveBeenCalled();
  expect(project().prompt).toBe("the file's bot");
});
