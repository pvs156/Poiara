/** Signed in, a restored version with older parts stays as it was restored after the autosave, here and in the account. */
import { beforeEach, expect, it } from "vitest";
import type { DesignsApi } from "@/account/api";
import { useAccount } from "@/account/useAccount";
import { saveDirty } from "@/account/useAccountSync";
import { assignPins } from "@/derive/assignPins";
import { olderParts as selectParts } from "../../_kit/docs";
import type { ProjectDoc } from "@/model/project";
import { useProject } from "@/model/store";
import { restoreVersion } from "@/stores/checkpoint";
import { useHistory, versionsOf } from "@/stores/history";
import { olderWith as designWith } from "../../_kit/docs";

const at = "2026-12-01T00:00:00.000Z";
const parts = selectParts(["clock", "face"]).map((l) => (l.partId === "ips-2.4-st7789" ? { ...l, partId: "oled-1.3-sh1106" as const } : l));
const older: ProjectDoc = { ...designWith(["clock", "face"], "rounded-cube", "a clock"), region: "US", parts, pins: assignPins(parts) };
const s = () => useProject.getState();
const screens = (doc: ProjectDoc) => doc.parts.map((l) => l.partId).filter((id) => /oled|ips/.test(id));

let sent: { id: string; doc: ProjectDoc }[] = [];
const account = (foreign: string[] = []): DesignsApi => ({
  list: async () => [],
  get: async () => {
    throw new Error("unused");
  },
  put: async (id, body) => {
    if (foreign.includes(id)) return { notFound: true };
    sent.push({ id, doc: body.doc });
    return { updatedAt: "2026-12-02T00:00:00.000Z" };
  },
  remove: async () => {},
});

beforeEach(() => {
  sent = [];
  useHistory.setState({ data: { byDesign: {} }, writeError: null });
  for (const d of s().designs) s().remove(d.id);
  // As it arrives from outside: Poiara updates its parts and keeps the older design as a version.
  s().apply({ designs: [{ id: "d-1", name: null, doc: older, updatedAt: at, baseUpdatedAt: at, dirty: false }], openId: "d-1" });
  useAccount.setState({ status: "signedIn", me: { id: "me", passkeys: 1 } });
  expect(screens(s().project)).toEqual(["ips-2.4-ili9341"]);
  expect(restoreVersion(versionsOf("d-1").find((v) => v.label === "Before Poiara updated its parts")!.id)).toBe(true);
  expect(screens(s().project)).toEqual(["oled-1.3-sh1106"]);
});

it.each([["its own id", []], ["a new id from the account", ["d-1"]]])("the autosave leaves it alone, with %s", async (_what, foreign) => {
  const versions = versionsOf("d-1").length;
  await saveDirty(account(foreign));
  const d = s().designs[0];
  expect(screens(s().project)).toEqual(["oled-1.3-sh1106"]);
  expect(d.dirty).toBe(false);
  expect(sent.map((x) => x.id)).toEqual([d.id]);
  expect(sent[0].doc).toEqual(d.doc);
  expect(versionsOf(d.id)).toHaveLength(versions);
});

it("saving another design, or writing to it by id, leaves it alone too", () => {
  s().newDesign("another");
  s().apply({ openId: s().openId, designs: s().designs.map((d) => (d.id === "d-1" ? { ...d, doc: { ...d.doc, commission: { checks: {} } }, dirty: true } : d)) });
  expect(screens(s().designs.find((d) => d.id === "d-1")!.doc)).toEqual(["oled-1.3-sh1106"]);
});

it("a different older design that comes from the account is still updated", () => {
  s().apply({ openId: "d-1", designs: s().designs.map((d) => ({ ...d, doc: { ...older, prompt: "from computer 2" } })) });
  expect(screens(s().project)).toEqual(["ips-2.4-ili9341"]);
});
