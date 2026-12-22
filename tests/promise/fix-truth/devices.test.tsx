// @vitest-environment jsdom
/** The screens that name a device's version: after an install that broke, against its own reading, and linking it again. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/firmware/useFirmware", () => ({ useFirmware: () => ({ firmware: { manifest: { version: "abc1234" } }, state: "ready" }), loadFirmware: async () => null }));

import { EMPTY_DEVICES, type DeviceRecord, type PendingInstall } from "@/devices/types";
import type { ProjectDoc } from "@/model/project";
import { useProject } from "@/model/store";
import { revisionOf } from "@/model/v1/revision";
import { useDevices } from "@/stores/devices";
import { useInstalling } from "@/ui/robots/installing";
import { MyRobots } from "@/ui/robots/MyRobots";
import { UpdateChoice, type Targets } from "@/ui/robots/UpdateChoice";
import { DeviceNote, InstalledOn } from "@/ui/shell/ProjectDevices";
import { change, click, mount, type Mounted } from "../../v1/_kit/render";
import { openDesign } from "../../v1/_kit/screens";
import { AT, LATER, MAC_A, robot, settingsOf } from "../../v1/i/fixtures";
import { at, FOUR, THREE, unfinished } from "./_doc";

let m: Mounted | null = null;
let id = "";
const text = () => m!.host.textContent ?? "";
const button = (name: string) => [...m!.host.querySelectorAll("button")].find((b) => b.textContent === name) as HTMLButtonElement;
const select = () => m!.host.querySelector<HTMLSelectElement>(".device-link select")!;
const pick = (value: string) =>
  change(() => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(select(), value);
    select().dispatchEvent(new Event("change", { bubbles: true }));
  });
const has = (device: DeviceRecord, pending: PendingInstall | null = null) => useDevices.getState().setData({ devices: [device], pending });
const device = () => useDevices.getState().data.devices[0];
const project = () => useProject.getState().project;
/** Another project, with these rules. The first one stays open. */
function another(doc: ProjectDoc, name: string): string {
  const open = useProject.getState().openId;
  useProject.getState().newDesign(name);
  const made = useProject.getState().openId;
  useProject.getState().set(doc);
  useProject.getState().rename(made, name);
  useProject.getState().open(open);
  return made;
}

beforeEach(() => {
  vi.stubGlobal("confirm", () => true);
  useInstalling.setState(useInstalling.getInitialState());
  openDesign(THREE);
  id = useProject.getState().openId;
  useProject.getState().rename(id, "Clocky");
});
afterEach(async () => {
  await m?.unmount();
  m = null;
  vi.unstubAllGlobals();
  useDevices.getState().setData(EMPTY_DEVICES);
});

const SAYS = "Last install did not finish. What is on it is not known.";
describe("after an interrupted update", () => {
  const broke = () => has(robot(MAC_A, project(), { designId: id }), { ...unfinished(), designId: id });
  it("the note on Behavior and Export says so, claims no revision and leads to Retry", async () => {
    broke();
    m = await mount(<DeviceNote />);
    expect(text()).toContain(`Clocky (E4F5): ${SAYS}`);
    expect(text()).not.toContain("It has revision");
    expect(text()).not.toContain("Nothing to install");
    await click(button("Retry in Devices"));
    expect(useInstalling.getState().dialog).toBe(true);
  });
  it("so does the line in Projects", async () => {
    broke();
    m = await mount(<InstalledOn design={useProject.getState().designs[0]} />);
    expect(text()).toContain(SAYS);
    expect(text()).toContain("Open Devices to retry.");
    expect(text()).not.toContain(revisionOf(project()));
  });
  it("and the card, also when its project is gone", async () => {
    for (const designId of [id, "gone"]) {
      has(robot(MAC_A, project(), { designId }), { ...unfinished(), designId: id });
      m = await mount(<MyRobots onClose={() => {}} />);
      const card = m.host.querySelector("article")!.textContent!;
      expect(card).toContain(SAYS);
      expect(card).toContain("press Retry");
      expect(card).not.toContain("Nothing pending");
      expect(card).not.toContain("Revision");
      expect(card).not.toContain("installed from here");
      await m.unmount();
      m = null;
    }
  });
  it("an install that is still running has not failed to finish", async () => {
    broke();
    useInstalling.setState({ on: true });
    m = await mount(<DeviceNote />);
    expect(text()).not.toContain("did not finish");
  });
});

describe("a device that was installed again from another browser", () => {
  beforeEach(() => has(robot(MAC_A, project(), { designId: id, lastRead: { settings: settingsOf(FOUR), at: LATER } })));
  it("the note claims no revision", async () => {
    m = await mount(<DeviceNote />);
    expect(text()).toContain("Clocky (E4F5): It has another version than the one this browser installed.");
    expect(text()).not.toContain("It has revision");
  });
  it("the card says what differs, and offers no way back to a version it may not have had", async () => {
    m = await mount(<MyRobots onClose={() => {}} />);
    const card = m.host.querySelector("article")!.textContent!;
    expect(card).toContain("It has another version than the one this browser installed. Its rules are different.");
    expect(card).not.toContain("Nothing pending");
    expect(card).not.toContain("Revision");
    expect(button("Go back to the version before")).toBeUndefined();
  });
  it("an update offers the project as it is, and calls nothing the version it has now", async () => {
    const target = {} as Targets["again"];
    const install = { record: device(), state: "other" as const, revision: null, at: null, changes: [], hardwareSame: false, summary: "" };
    m = await mount(<UpdateChoice record={device()} state="other" install={install} targets={{ current: target, again: target, earlier: null }} choice="current" onChoose={() => {}} />);
    expect(text()).toContain("Your project as it is now");
    expect(text()).toContain("The version this browser last installed");
    expect(text()).not.toContain("The version it has now");
  });
});

describe("linking a device to its project", () => {
  const elsewhere = (over: Partial<DeviceRecord> = {}) => robot(MAC_A, THREE, { installed: null, designId: null, designName: undefined, lastRead: { settings: settingsOf(project()), at: AT }, ...over });
  it("one linked to the wrong project can be linked to another", async () => {
    const wrong = another(FOUR, "Wrong");
    has(elsewhere({ designId: wrong, designName: "Wrong" }));
    m = await mount(<MyRobots onClose={() => {}} />);
    expect(text()).toContain("The rules read from the robot are not the ones in Wrong.");
    expect(select().value).toBe(id); // the one that matches
    await click(button("Change project"));
    expect(device()).toMatchObject({ designId: id, designName: "Clocky", installed: null });
    expect(text()).not.toContain("are not the ones in");
    expect(button("Change project").disabled).toBe(true); // it is linked to that one already
  });
  it("preselects no project when none matches, and says when the chosen one doesn't", async () => {
    has(elsewhere({ lastRead: { settings: settingsOf(at("17:00")), at: AT } }));
    m = await mount(<MyRobots onClose={() => {}} />);
    expect(select().value).toBe("");
    expect(button("Link to this project").disabled).toBe(true);
    await pick(id);
    expect(text()).toContain("The rules read from the robot are not the ones in Clocky.");
    await click(button("Link to this project")); // the person may know better
    expect(device().designId).toBe(id);
  });
  it("a device that was never read preselects none, and says nothing about a match", async () => {
    has(elsewhere({ lastRead: null }));
    m = await mount(<MyRobots onClose={() => {}} />);
    expect(select().value).toBe("");
    await pick(id);
    expect(m.host.querySelector(".device-link .note")).toBeNull();
  });
  it("a device installed from here can't be linked elsewhere", async () => {
    has(robot(MAC_A, project(), { designId: id }));
    m = await mount(<MyRobots onClose={() => {}} />);
    expect(m.host.querySelector(".device-link")).toBeNull();
  });
});
