// @vitest-environment jsdom
/**
 * The build guide must keep rendering its three slots, whoever rewrites it: guide.top on every step, guide.kitRow
 * beside each part of the kit step, and guide.install as the body of the install step. Other streams show their
 * work in the guide only through these. This test fails if one disappears.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { act } from "react";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

vi.mock("@/ui/Viewer", () => ({ Viewer: () => null }));
vi.mock("@/geometry/client", () => ({ buildInWorker: () => new Promise(() => {}), openInWorker: () => new Promise(() => {}) }));
vi.mock("@/firmware/useFirmware", () => ({ useFirmware: () => ({ firmware: null, state: "ready" }), loadFirmware: async () => null }));
// Three streams fill the three slots with markers; the other seven register nothing here, whatever their own files hold.
vi.mock("@/ui/ext/streams/a", () => ({ ext: {} }));
vi.mock("@/ui/ext/streams/c", () => ({ ext: {} }));
vi.mock("@/ui/ext/streams/d2", () => ({ ext: {} }));
vi.mock("@/ui/ext/streams/e", () => ({ ext: {} }));
vi.mock("@/ui/ext/streams/f", () => ({ ext: {} }));
vi.mock("@/ui/ext/streams/g", () => ({ ext: {} }));
vi.mock("@/ui/ext/streams/h", () => ({ ext: {} }));
vi.mock("@/ui/ext/streams/b", async () => {
  const { createElement: h } = await import("react");
  return { ext: { slots: { "guide.top": ({ step }: { step: { id: string } }) => h("span", { "data-slot": "guide.top" }, step.id) } } };
});
vi.mock("@/ui/ext/streams/d1", async () => {
  const { createElement: h } = await import("react");
  return { ext: { slots: { "guide.kitRow": ({ partId }: { partId: string }) => h("span", { "data-slot": "guide.kitRow" }, partId) } } };
});
vi.mock("@/ui/ext/streams/i", async () => {
  const { createElement: h } = await import("react");
  return { ext: { slots: { "guide.install": () => h("span", { "data-slot": "guide.install" }, "install") } } };
});

import { GuidePlayer } from "@/ui/guide/GuidePlayer";
import { useProject } from "@/model/store";
import { buildGuide } from "@/guide/steps";
import { designWith } from "../_kit/docs";
import { mount, type Mounted } from "../_kit/render";
import { openDesign, texts } from "../_kit/screens";

const slot = (root: ParentNode, name: string) => texts(root.querySelectorAll(`[data-slot="${name}"]`));
const goTo = async (id: string) => {
  const steps = buildGuide(useProject.getState().project);
  const current = steps.findIndex((s) => s.id === id);
  expect(current, `the guide has no "${id}" step`).toBeGreaterThanOrEqual(0);
  await act(async () => useProject.getState().set({ guide: { ...useProject.getState().project.guide, current } }));
};

let m: Mounted | null = null;
afterEach(async () => {
  await m?.unmount();
  m = null;
});

describe.each([
  ["a nodding bot", designWith(["clock", "face", "nod", "reminders"], "rounded-cube")],
  ["a Pod", designWith(["clock", "face", "speech"], "pod")],
] as const)("the guide for %s", (_name, doc) => {
  it("renders guide.top on every step, with that step", async () => {
    const project = openDesign(doc);
    m = await mount(<GuidePlayer onExit={() => {}} />);
    for (const step of buildGuide(project)) {
      await goTo(step.id);
      expect(slot(m.host, "guide.top"), step.id).toEqual([step.id]);
    }
  });
  it("renders guide.kitRow once for each part on the kit step, with the part's id", async () => {
    const project = openDesign(doc);
    m = await mount(<GuidePlayer onExit={() => {}} />);
    await goTo("kit");
    expect(slot(m.host, "guide.kitRow").sort()).toEqual(project.parts.map((l) => l.partId).sort());
  });
  it("renders guide.install on the install step, and only there", async () => {
    const project = openDesign(doc);
    m = await mount(<GuidePlayer onExit={() => {}} />);
    for (const step of buildGuide(project)) {
      await goTo(step.id);
      expect(slot(m.host, "guide.install"), step.id).toEqual(step.action === "flash" ? ["install"] : []);
    }
  });
});

describe("the guide's source", () => {
  const files = (dir: string): string[] => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? files(join(dir, n)) : /\.tsx?$/.test(n) ? [join(dir, n)] : []));
  const source = files("src/ui/guide").map((f) => readFileSync(f, "utf8")).join("\n");
  it.each(["guide.top", "guide.kitRow", "guide.install"])('still has <Slot name="%s">', (name) => {
    expect(source).toMatch(new RegExp(`<Slot\\s[^>]*name="${name.replace(".", "\\.")}"`));
  });
});
