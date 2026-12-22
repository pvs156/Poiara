// @vitest-environment jsdom
/** The guide's install step with two robots about: it never replaces another robot's design without a yes. */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("@/firmware/useFirmware", () => ({ useFirmware: () => ({ firmware: null, state: "ready" }), loadFirmware: async () => null }));

import { InstallPanel } from "@/ui/robots/InstallPanel";
import { useProject } from "@/model/store";
import { useDevices } from "@/stores/devices";
import { mount, click, change, type Mounted } from "../../_kit/render";
import { openDesign } from "../../_kit/screens";
import { MAC_A, MAC_B, NODDER, POD, robot } from "../../i/fixtures";
import { button, flashed, plugIn, settled, setUp, tearDown, written } from "./_bench";

const ANYWAY = "Install on this robot anyway";
let m: Mounted;
const text = () => m.host.textContent ?? "";
const alert = () => m.host.querySelector('[role="alert"]')?.textContent ?? "";
const press = async (name: string | RegExp) => {
  await click(button(m.host, name));
  await settled();
};
const data = () => useDevices.getState().data;
const record = (mac: string) => data().devices.find((d) => d.mac === mac);
const openId = () => useProject.getState().openId;
const kitchen = () => robot(MAC_B, NODDER, { nickname: "Kitchen", designId: "kitchen", designName: "Kitchen" });

beforeEach(async () => {
  await setUp();
  openDesign(POD);
  useProject.getState().rename(openId(), "Clocky");
  useDevices.getState().setData({ devices: [robot(MAC_A, POD, { designId: openId(), designName: "Clocky" }), kitchen()], pending: null });
  m = await mount(<InstallPanel />);
});
afterEach(async () => {
  await m.unmount();
  tearDown();
});

describe("Retry in the guide", () => {
  const broken = async () => {
    plugIn(MAC_A, true);
    await press("Install to my bot");
    expect(data().pending).toMatchObject({ mac: MAC_A, designId: openId() });
    expect(text()).toContain("for Clocky (E4F5)");
    flashed.writes = 0;
  };
  it("installs on the robot whose install broke, and refuses another one", async () => {
    await broken();
    plugIn(MAC_B);
    await press("Retry");
    expect(flashed.writes).toBe(0);
    expect(record(MAC_B)).toEqual(kitchen());
    expect(alert()).toContain("The robot plugged in is Kitchen (0A1B), not Clocky (E4F5).");
    expect(data().pending?.mac).toBe(MAC_A);
    // It names one robot: there is nothing to say yes to here.
    expect(button(m.host, ANYWAY)).toBeUndefined();
    plugIn(MAC_A);
    await press("Retry");
    expect(flashed.writes).toBe(1);
    expect(data().pending).toBeNull();
  });
  it("still installs the design as it is now, not the one that was interrupted", async () => {
    await broken();
    await change(() => useProject.getState().set({ behavior: { timeZone: "Europe/London", rules: [] } }));
    plugIn(MAC_A);
    await press("Retry");
    expect(record(MAC_A)!.installed!.snapshot.behavior?.timeZone).toBe("Europe/London");
  });
});

describe("Install to my bot, with a robot that has another design", () => {
  it("stops before writing, names the robot and its design, and leaves its record alone", async () => {
    plugIn(MAC_B);
    await press("Install to my bot");
    expect(flashed.writes).toBe(0);
    expect(record(MAC_B)).toEqual(kitchen());
    expect(data().pending).toBeNull();
    expect(alert()).toContain("The robot plugged in is Kitchen (0A1B). This browser last installed another design on it: Kitchen.");
    expect(alert()).toContain("Nothing was written.");
    expect(button(m.host, ANYWAY)).toBeDefined();
  });
  it("installs after an explicit yes, on that robot only", async () => {
    plugIn(MAC_B);
    await press("Install to my bot");
    // another cable was plugged in meanwhile: the yes was for Kitchen
    plugIn(MAC_A);
    await press(ANYWAY);
    expect(flashed.writes).toBe(0);
    expect(alert()).toContain("not Kitchen (0A1B)");
    plugIn(MAC_B);
    await press("Install to my bot");
    await press(ANYWAY);
    expect(flashed.writes).toBe(1);
    expect(written().features).toEqual(["clock", "face"]);
    expect(record(MAC_B)).toMatchObject({ designId: openId(), designName: "Clocky" });
    expect(button(m.host, ANYWAY)).toBeUndefined();
  });
  it("an install that was said yes to and broke is retried without asking again", async () => {
    plugIn(MAC_B);
    await press("Install to my bot");
    plugIn(MAC_B, true);
    await press(ANYWAY);
    expect(data().pending?.mac).toBe(MAC_B);
    plugIn(MAC_B);
    await press("Retry");
    expect(data().pending).toBeNull();
    expect(record(MAC_B)!.designName).toBe("Clocky");
  });
  it("with the right robot plugged in after all, the ordinary button installs, and the question is gone", async () => {
    plugIn(MAC_B);
    await press("Install to my bot");
    plugIn(MAC_A);
    await press("Install to my bot");
    expect(flashed.writes).toBe(1);
    expect(record(MAC_B)).toEqual(kitchen());
    expect(button(m.host, ANYWAY)).toBeUndefined();
  });
  it.each([
    ["a robot this browser doesn't know", () => useDevices.getState().setData({ devices: [], pending: null })],
    ["a robot added over USB, with no design known", () => useDevices.getState().setData({ devices: [{ ...kitchen(), designId: null, installed: null }], pending: null })],
    ["a robot with this design", () => useDevices.getState().setData({ devices: [{ ...kitchen(), designId: openId() }], pending: null })],
  ])("%s still takes one press", async (_what, prepare) => {
    await change(prepare);
    plugIn(MAC_B);
    await press("Install to my bot");
    expect(flashed.writes).toBe(1);
    expect(text()).toContain("Done.");
  });
});
