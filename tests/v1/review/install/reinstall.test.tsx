// @vitest-environment jsdom
/** Putting the old design back on a robot does not finish the install step of the design as it is now. */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act } from "react";

const MANIFEST = vi.hoisted(() => ({ version: "abc1234", coreVersion: "3", builtAt: "x", settingsOffset: 0x310000, sourceFiles: ["ident_core.h"], images: [] }));
vi.mock("@/firmware/useFirmware", () => ({ useFirmware: () => ({ firmware: { manifest: MANIFEST }, state: "ready" }), loadFirmware: async () => null }));

import { checksFor, guideTicks, recordFindings, stateOf } from "@/commission/checks";
import { fakeSerialPort } from "@/flash/fakeDevice";
import { releaseLink } from "@/flash/linkSession";
import { staleSteps, tick } from "@/guide/progress";
import { buildGuide } from "@/guide/steps";
import type { ProjectDoc } from "@/model/project";
import { useProject } from "@/model/store";
import { useDevices } from "@/stores/devices";
import { InstallPanel } from "@/ui/robots/InstallPanel";
import { MyRobots } from "@/ui/robots/MyRobots";
import { makeSwap } from "@/ui/sourcing/substituteActions";
import { mount, click, change, type Mounted } from "../../_kit/render";
import { openDesign } from "../../_kit/screens";
import { olderWith } from "../../_kit/docs";
import { AT, MAC_A, robot } from "../../i/fixtures";
import { button, plugIn, settled, setUp, tearDown, written } from "./_bench";

/** Only the older 2.4-inch screen has another to swap for. */
const POD: ProjectDoc = { ...olderWith(["clock", "face"], "pod", "a pod clock"), layout: "zones" };
const g = globalThis as Record<string, unknown>;
let m: Mounted;
const doc = () => useProject.getState().project;
const stale = () => staleSteps(doc(), buildGuide(doc())).has("flash");
const ticked = (d: ProjectDoc, ...ids: string[]) => buildGuide(d).filter((s) => ids.includes(s.id)).reduce((x, s) => ({ ...x, ...tick(x, s, true) }), d);
const wifi = () => stateOf(doc(), checksFor(doc()).find((c) => c.id === "device.wifi")!).state;
const press = async (name: string) => {
  await click(button(m.host, name));
  await settled();
};

beforeEach(async () => {
  await setUp();
  g.__poiaraTestSerial = fakeSerialPort({}, { hello: { mac: MAC_A, fw: "abc1234" } });
  const built = ticked(POD, "kit", "flash");
  openDesign({ ...built, ...recordFindings(built, { "device.wifi": { status: "pass" } }, AT) });
  useDevices.getState().setData({ devices: [robot(MAC_A, POD, { designId: useProject.getState().openId })], pending: null });
  plugIn(MAC_A);
});
afterEach(async () => {
  await m.unmount();
  await releaseLink();
  delete g.__poiaraTestSerial;
  tearDown();
});

describe("after a swap to another screen", () => {
  const swap = () => change(() => expect(makeSwap("ips-2.4-st7789")).toEqual([]));
  it("Update or reinstall puts the old screen's settings back, so the install step stays undone", async () => {
    m = await mount(<MyRobots onClose={() => {}} />);
    await swap();
    expect([guideTicks(doc()).has("flash"), stale()]).toEqual([false, true]);
    await click(button(m.host, "Update or reinstall"));
    for (let i = 0; i < 400 && !button(m.host, "Confirm and install"); i++) await act(async () => void (await new Promise((r) => setTimeout(r, 10))));
    await press("Confirm and install");
    expect(written().display).toBe("ips-2.4");
    expect(m.host.textContent).toContain("Done.");
    expect([guideTicks(doc()).has("flash"), stale()]).toEqual([false, true]);
    expect(wifi()).toBe("recheck");
  });
  it("the guide's own install puts the new screen's settings on it, and the step is done", async () => {
    m = await mount(<InstallPanel />);
    await swap();
    await press("Install to my bot");
    expect(written().display).not.toBe("ips-2.4");
    expect([guideTicks(doc()).has("flash"), stale()]).toEqual([true, false]);
  });
});
