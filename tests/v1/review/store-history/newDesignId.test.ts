/** The account gives a design a new id: its robot, an unfinished install and its chat go with it. */
import { beforeEach, expect, it } from "vitest";
import type { DesignsApi } from "@/account/api";
import { useAccount } from "@/account/useAccount";
import { saveDirty } from "@/account/useAccountSync";
import { useChat } from "@/chat/store";
import type { DeviceRecord } from "@/devices/types";
import { useProject } from "@/model/store";
import { useDevices } from "@/stores/devices";
import { onInstalled } from "@/ui/guide/designPatch";
import { designWith } from "../../_kit/docs";

const at = "2026-12-01T00:00:00.000Z";
const s = () => useProject.getState();
const robot = (mac: string, designId: string | null): DeviceRecord => ({ mac, nickname: "Robot", designId, installed: null, overrides: {}, backup: null, lastContactAt: null, lastRead: null });
const api: DesignsApi = {
  list: async () => [],
  get: async () => {
    throw new Error("unused");
  },
  put: async (id) => (id === "taken" ? { notFound: true } : { updatedAt: "2026-12-02T00:00:00.000Z" }),
  remove: async () => {},
};
const hello = { id: "m-1", role: "user" as const, text: "a clock" };

beforeEach(() => {
  s().apply({ designs: [{ id: "taken", name: "Clock", doc: designWith(["clock"], "rounded-cube", "a clock"), updatedAt: at, baseUpdatedAt: null, dirty: true }], openId: "taken" });
  useAccount.setState({ status: "signedIn", me: { id: "me", passkeys: 1 } });
  useDevices.getState().setData({ devices: [robot("AABBCCDDEEFF", "taken"), robot("112233445566", "other"), robot("665544332211", null)], pending: { mac: "AABBCCDDEEFF", version: "1", startedAt: at, designId: "taken" } });
  useChat.setState({ byDesign: { taken: [hello] } });
});

it("the robot, the unfinished install and the chat point at the new id; other robots are left alone", async () => {
  await saveDirty(api);
  const id = s().openId;
  expect(id).not.toBe("taken");
  const { devices, pending } = useDevices.getState().data;
  expect(devices.map((d) => d.designId)).toEqual([id, "other", null]);
  expect(pending?.designId).toBe(id);
  expect(useChat.getState().byDesign).toEqual({ [id]: [hello] });
});

it("another design's unfinished install is left alone", () => {
  const before = useDevices.getState().data;
  s().followId("someone-else", "new");
  expect(useDevices.getState().data).toBe(before);
  expect(useChat.getState().byDesign).toEqual({ taken: [hello] });
});

it("an install that began before the new id still marks its design as built, and its steps for a recheck", async () => {
  s().set({ guide: { completed: ["kit", "flash", "test"], current: 0 } });
  await saveDirty(api);
  s().newDesign("another"); // the design isn't the open one any more
  s().markInstalled("taken", at);
  onInstalled({ designId: "taken", at });
  const { doc } = s().designs.find((d) => d.doc.prompt === "a clock")!;
  expect(doc.installedAt).toBe(at);
  expect(doc.guide.completed).not.toContain("test");
});
