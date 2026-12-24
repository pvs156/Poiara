/** The robot's own name, wherever the settings are made: in the pack, in the file it is installed from, and on the Code page. */
import { describe, expect, it } from "vitest";
import { buildPack } from "@/export/buildPack";
import { decodeSettings } from "@/firmware/settings";
import { robotName } from "@/firmware/robotName";
import { suggestName } from "@/model/suggestName";
import { designWith } from "../_kit/docs";
import { FAKE_FIRMWARE, FAKE_PIECES } from "../_kit/pack";
import JSZip from "jszip";

const doc = { ...designWith(["clock", "face"]), prompt: "I want a small friendly robot on my desk that tells me the time" };
const inPack = async (designName?: string) => {
  const zip = await JSZip.loadAsync(await (await buildPack(doc, FAKE_PIECES, FAKE_FIRMWARE, {}, "Etc/UTC", undefined, { designName })).arrayBuffer());
  return decodeSettings(await zip.file("firmware/poiara-settings.bin")!.async("uint8array"))!.name;
};
describe("the robot's name", () => {
  it("is the design's, cut to what the robot can keep", () => {
    expect(robotName(doc, "Max")).toBe("Max");
    expect(new TextEncoder().encode(robotName(doc, "ö".repeat(40))).length).toBeLessThanOrEqual(24);
  });
  it("is the app's own suggestion when nobody named it, not the start of the sentence", () => {
    expect(robotName(doc)).toBe(suggestName(doc));
    expect(robotName(doc, "  ")).toBe(suggestName(doc));
  });
  it("is in the pack's settings file", async () => {
    expect(await inPack("Max")).toBe("Max");
    expect(await inPack()).toBe(suggestName(doc));
  });
});
