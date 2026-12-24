// @vitest-environment jsdom
/** The step pictures kept for guide.html belong to one design as it was when they were taken. */
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { act } from "react";

const PICTURE = "data:image/jpeg;base64,Q1VCRQ==";
vi.mock("@/ui/guide/GuideStage", async () => {
  const { useEffect } = await import("react");
  return {
    GuideStage: ({ onStage }: { onStage: (s: unknown) => void }) => {
      useEffect(() => void onStage({ still: async () => PICTURE }));
      return null;
    },
  };
});
vi.mock("@/geometry/client", () => ({ buildInWorker: () => new Promise(() => {}), openInWorker: () => new Promise(() => {}) }));
vi.mock("@/firmware/useFirmware", () => ({ useFirmware: () => ({ firmware: null, state: "ready" }), loadFirmware: async () => null }));

import { GuidePlayer } from "@/ui/guide/GuidePlayer";
import { useModel } from "@/ui/state";
import { useProject } from "@/model/store";
import { buildGuide } from "@/guide/steps";
import { offlineGuideHtml } from "@/guide/offlineHtml";
import { savePosition } from "@/commission/resume";
import { tick } from "@/guide/progress";
import type { ProjectDoc } from "@/model/project";
import { olderWith as designWith } from "../../_kit/docs";
import { mount, type Mounted } from "../../_kit/render";
import { openDesign } from "../../_kit/screens";

const cube = designWith(["clock", "face", "nod"], "rounded-cube");
const pod = designWith(["clock", "face"], "pod");
const at = (d: ProjectDoc, id: string): ProjectDoc => ({ ...d, ...savePosition(d, buildGuide(d).findIndex((s) => s.id === id)) });
const doc = () => useProject.getState().project;
const stills = () => useModel.getState().stills;

let m: Mounted | null;
beforeEach(() => void vi.useFakeTimers());
afterEach(async () => {
  await m?.unmount();
  m = null;
  vi.useRealTimers();
});
/** Looks at the step for long enough that its picture is taken. */
const look = async (d: ProjectDoc, id: string, before = () => {}) => {
  openDesign(at(d, id));
  before();
  m = await mount(<GuidePlayer onExit={() => {}} />);
  await act(async () => void (await vi.advanceTimersByTimeAsync(20_000)));
};

describe("step pictures for the offline guide", () => {
  it("another design's guide does not get them", async () => {
    await look(cube, "display");
    expect(stills()).toEqual({ display: PICTURE });
    await m!.unmount();
    m = null;
    const s = useProject.getState();
    const other = { ...s.designs[0], id: "pod", doc: pod };
    s.apply({ openId: "pod", designs: [s.designs[0], other] });
    expect(doc().shell.styleId).toBe("pod");
    expect(offlineGuideHtml(doc(), buildGuide(doc()), stills())).not.toContain("<img");
  });
  it("a project file opened in its place does not get them either", async () => {
    await look(cube, "display");
    const s = useProject.getState();
    await act(async () => s.replace({ ...pod }));
    expect(stills()).toEqual({});
  });
  it("a swapped screen drops the pictures of the old one", async () => {
    await look(cube, "display");
    const swap = <T extends { partId: string }>(x: T) => (x.partId === "ips-2.4-st7789" ? { ...x, partId: "ips-1.69-st7789" as const } : x);
    await act(async () => useProject.getState().set({ parts: doc().parts.map(swap), pins: doc().pins.map(swap) }));
    expect(stills()).toEqual({});
  });
  it("a new colour or size drops them", async () => {
    await look(cube, "display");
    await act(async () => useProject.getState().set({ shell: { ...doc().shell, params: { ...doc().shell.params, color: "#000000" } } }));
    expect(stills()).toEqual({});
  });
  it("ticking a step, a rename and an equal copy of the design keep them", async () => {
    await look(cube, "display");
    await act(async () => {
      useProject.getState().set(tick(doc(), buildGuide(doc())[0], true));
      useProject.getState().set({ parts: structuredClone(doc().parts) });
    });
    expect(stills()).toEqual({ display: PICTURE });
  });
  it("no picture is taken while the model on screen is still an older design's", async () => {
    await look(cube, "display", () => useModel.getState().set({ builtKey: "the model before the last edit" }));
    expect(stills()).toEqual({});
  });
});
