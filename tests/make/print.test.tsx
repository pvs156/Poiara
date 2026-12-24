// @vitest-environment jsdom
/** The print step, in the chat and in the guide: one printer question, one download, the fit test first, and what it takes. */
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/guide/steps", async (original) => {
  const real = await original<typeof import("@/guide/steps")>();
  return {
    ...real,
    buildGuide: (p: Parameters<typeof real.buildGuide>[0]) => {
      const steps = real.buildGuide(p);
      const print = { ...steps[1], id: "print", title: "Print the pieces", instructions: ["Print the fit test first."], needs: [], action: "print", scene: { ...steps[1].scene, exploded: undefined } } as unknown as (typeof steps)[number];
      return steps.some((s) => (s.action as string) === "print") ? steps : [steps[0], print, ...steps.slice(1)];
    },
  };
});
vi.mock("@/geometry/client", () => ({ buildInWorker: () => new Promise(() => {}), openInWorker: () => new Promise(() => {}) }));
vi.mock("@/firmware/useFirmware", () => ({ useFirmware: () => ({ firmware: null, state: "ready" }), loadFirmware: async () => null }));

import { useProject } from "@/model/store";
import { GuidePlayer } from "@/ui/guide/GuidePlayer";
import { Build } from "@/ui/make/BuildSteps";
import { modelKey, useModel } from "@/ui/state";
import { designWith } from "../v1/_kit/docs";
import { FAKE_PIECES } from "../v1/_kit/pack";
import { click, mount, type Mounted } from "../v1/_kit/render";
import { openDesign, prepareBrowser } from "../v1/_kit/screens";

let m: Mounted;
beforeEach(prepareBrowser);
afterEach(async () => void (await m.unmount()));

const doc = () => ({ ...designWith(["clock", "face"], "rounded-cube"), commission: undefined });
const open = async (where: "chat" | "guide", built = true) => {
  const p = openDesign(doc());
  const { set, project } = useProject.getState();
  set({ guide: { ...project.guide, current: 1 } });
  useModel.getState().set(built ? { pieces: FAKE_PIECES, status: "ready", builtKey: modelKey(p) } : { pieces: null, status: "building", builtKey: undefined });
  m = await mount(where === "chat" ? <ul><Build name="Pip" onGuide={() => {}} /></ul> : <GuidePlayer onExit={() => {}} />);
};
const buttons = () => [...m.host.querySelectorAll("button")].filter((b) => /download/i.test(b.textContent!));

describe.each(["chat", "guide"] as const)("the print step in the %s", (where) => {
  it("asks which printer, and keeps the answer with the design", async () => {
    await open(where);
    const select = m.host.querySelector<HTMLSelectElement>(".ps select")!;
    expect(select.closest("label")!.textContent).toContain("Printer");
    expect(select.closest("details")).toBeNull();
    await act(async () => {
      select.value = "prusa-mk4s";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(useProject.getState().project.printer?.presetId).toBe("prusa-mk4s");
  });
  it("has one download, and says to print the fit test first", async () => {
    await open(where);
    expect(buttons()).toHaveLength(1);
    expect(buttons()[0].disabled).toBe(false);
    expect([...m.host.querySelectorAll(".ps-order b")].map((b) => b.textContent)).toEqual(["First, the fit test", "Then the pieces"]);
  });
  it("gives the time and the plastic, as an estimate", async () => {
    await open(where);
    const facts = m.host.querySelector(".ps-facts")!.textContent!;
    expect(facts).toMatch(/Time.*(h|min)/);
    expect(facts).toMatch(/PLA.* g/);
    expect(m.host.querySelector(".ps")!.textContent).toContain("estimate, not sliced");
  });
  it("while the pieces are being made there is nothing to download, and it says so", async () => {
    await open(where, false);
    expect(buttons()[0].disabled).toBe(true);
    expect(m.host.querySelector(".ps")!.textContent).toContain("still being made");
  });
});
it("in the chat the step after it doesn't offer the files again", async () => {
  await open("chat");
  await click([...m.host.querySelectorAll("button")].find((b) => b.textContent === "It’s printed")!);
  expect(m.host.querySelector("h2")!.textContent).toBe("Prepare the printed pieces");
  expect(buttons()).toHaveLength(0);
});
