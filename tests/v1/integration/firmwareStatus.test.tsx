// @vitest-environment jsdom
/** Loading the firmware must not mark an unedited design as edited: the next save would put this copy over a newer one. */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act } from "react";
import { useFirmware } from "@/firmware/useFirmware";
import { useProject } from "@/model/store";
import { designWith } from "../_kit/docs";
import { mount, type Mounted } from "../_kit/render";

const at = "2026-12-20T10:00:00.000Z";
const Probe = () => <p>{useFirmware().state}</p>;
const open = () => useProject.getState().designs.find((d) => d.id === useProject.getState().openId)!;
const seed = (over: { dirty: boolean; baseUpdatedAt: string | null }) =>
  useProject.getState().apply({ designs: [{ id: "d-1", name: "Clock", doc: { ...designWith(["clock"]), region: "US", layout: "zones" }, updatedAt: at, ...over }], openId: "d-1" });
let m: Mounted;
const show = async () => {
  m = await mount(<Probe />);
  for (let i = 0; i < 50 && m.host.textContent === "loading"; i++) await act(async () => void (await new Promise((r) => setTimeout(r, 5))));
  expect(m.host.textContent).toBe("missing");
};

beforeEach(() => vi.stubGlobal("fetch", async () => new Response("", { status: 404 })));
afterEach(async () => {
  await m.unmount();
  vi.unstubAllGlobals();
});

describe("useFirmware and the open design", () => {
  it("leaves a design alone that is saved to the account and unedited here", async () => {
    seed({ dirty: false, baseUpdatedAt: at });
    const before = open();
    await show();
    expect(open()).toEqual(before);
    expect(open()).toMatchObject({ dirty: false, updatedAt: at });
  });
  it.each([
    ["edited here", { dirty: true, baseUpdatedAt: at }],
    ["never saved to an account", { dirty: false, baseUpdatedAt: null }],
  ])("records the status on a design %s", async (_what, over) => {
    seed(over);
    await show();
    expect(open().doc.firmware.status).toBe("not-compiled");
  });
});
