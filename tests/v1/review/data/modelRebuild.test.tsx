// @vitest-environment jsdom
/** When a width change rebuilds the printable model, and when the model already there is the right one. */
import { it, expect, vi, beforeEach, afterEach } from "vitest";
import { act } from "react";

vi.mock("@/ui/Viewer", () => ({ Viewer: () => null }));
vi.mock("@/geometry/client", () => ({ buildInWorker: vi.fn(), openInWorker: () => new Promise(() => {}) }));
vi.mock("@/firmware/useFirmware", () => ({ useFirmware: () => ({ firmware: null, state: "ready" }), loadFirmware: async () => null }));

import { buildInWorker } from "@/geometry/client";
import type { BuiltPiece } from "@/geometry/build";
import { useProject } from "@/model/store";
import { modelIsCurrent, modelKey, useModel } from "@/ui/state";
import { Studio } from "@/ui/Studio";
import { designWith } from "../../_kit/docs";
import { FAKE_PIECES } from "../../_kit/pack";
import { mount, type Mounted } from "../../_kit/render";
import { openDesign, openNothing } from "../../_kit/screens";

const build = vi.mocked(buildInWorker);
const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 250))));
const width = async (w: number) => {
  await act(async () => {
    const { project, set } = useProject.getState();
    set({ shell: { ...project.shell, params: { ...project.shell.params, width: w } } });
  });
  await settle();
};
const status = () => document.querySelector('[data-testid="model-status"]')?.textContent;
const current = () => modelIsCurrent(useModel.getState(), modelKey(useProject.getState().project), 0);
let finish: ((p: BuiltPiece[]) => void)[] = [];
let own = 0;
let m: Mounted;

beforeEach(async () => {
  openNothing();
  finish = [];
  build.mockReset().mockImplementation(() => new Promise((r) => void finish.push(r)));
  const doc = openDesign({ ...designWith(["clock", "face"], "rounded-cube", "a clock"), region: "US", layout: "zones" });
  own = doc.shell.params.width;
  m = await mount(<Studio />);
  await settle();
  expect(status()).toBe("Model ready");
  build.mockClear();
});
afterEach(() => m.unmount());

it("another valid width builds the model again", async () => {
  await width(own + 3);
  expect(build).toHaveBeenCalledOnce();
  expect([status(), current()]).toEqual(["Building model…", false]);
  await act(async () => finish[0](FAKE_PIECES));
  expect([status(), current()]).toEqual(["Model ready", true]);
});

it("a width that doesn't fit, then the first width again: the model on show is already this one, so nothing is built", async () => {
  await width(50);
  expect(status()).toBe("Fix the shape to rebuild");
  await width(own);
  expect(build).not.toHaveBeenCalled();
  expect([status(), current()]).toEqual(["Model ready", true]);
});

it("back to the first width while another is building: the late result is not used", async () => {
  await width(own + 3);
  await width(own);
  expect([status(), current()]).toEqual(["Model ready", true]);
  const shown = useModel.getState().pieces;
  await act(async () => finish[0]([...FAKE_PIECES]));
  expect(useModel.getState().pieces).toBe(shown);
  expect(current()).toBe(true);
});
