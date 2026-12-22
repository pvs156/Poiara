// @vitest-environment jsdom
/** The account gives the design a new id while it is being installed: the robot's record and what is announced carry the new one. */
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("@/firmware/useFirmware", () => ({ useFirmware: () => ({ firmware: null, state: "ready" }), loadFirmware: async () => null }));

import { useProject } from "@/model/store";
import { useDevices } from "@/stores/devices";
import { InstallPanel } from "@/ui/robots/InstallPanel";
import { MAC_A, POD } from "../../i/fixtures";
import { click, mount, type Mounted } from "../../_kit/render";
import { openDesign } from "../../_kit/screens";
import { button, plugIn, settled, setUp, tearDown } from "../install/_bench";

const s = () => useProject.getState();
let m: Mounted;
beforeEach(async () => {
  await setUp();
  openDesign(POD);
  m = await mount(<InstallPanel />);
});
afterEach(async () => {
  await m.unmount();
  tearDown();
});

it("links the robot to the design under its new id", async () => {
  plugIn(MAC_A);
  const g = globalThis as unknown as { __poiaraTestLoader: () => { writeFlash: (o: unknown) => Promise<void> } };
  const loader = g.__poiaraTestLoader;
  g.__poiaraTestLoader = () => {
    const l = loader();
    const write = l.writeFlash;
    l.writeFlash = async (o) => {
      const from = s().openId;
      s().followId(from, "new-id");
      s().apply({ openId: "new-id", designs: s().designs.map((d) => (d.id === from ? { ...d, id: "new-id" } : d)) });
      await write(o);
    };
    return l;
  };
  await click(button(m.host, "Install to my bot"));
  await settled();
  expect(s().openId).toBe("new-id");
  expect(s().project.installedAt).toBeTruthy();
  const { devices, pending } = useDevices.getState().data;
  expect(devices.map((d) => d.designId)).toEqual(["new-id"]);
  expect(pending).toBeNull();
});
