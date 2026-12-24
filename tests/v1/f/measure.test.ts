/** doc.measured: which parts get a "measure it" row, ticking one, and clearing it when the part leaves the design. */
import { describe, it, expect } from "vitest";
import { isMeasured, measurableParts, prunedMeasured, sizeText, withMeasured } from "@/check/measure";
import { getPart } from "@/catalog/parts";
import { allowedFeatures } from "@/geometry/styles";
import { FEATURE_IDS, type PartId } from "@/model/ids";
import { newProject, ProjectDocSchema } from "@/model/project";
import { olderWith as designWith, LEGACY_DOC, saved } from "../_kit/docs";

const all = designWith(allowedFeatures("rounded-cube", [...FEATURE_IDS]), "rounded-cube");

describe("measurableParts", () => {
  it("lists the parts the print has a pocket or an opening for, in parts order", () => {
    const ids = measurableParts(all.parts);
    expect(ids).toEqual(all.parts.map((l) => l.partId).filter((id) => ids.includes(id)));
    for (const id of ["esp32s3-devkitc1", "ips-2.4-st7789", "servo-sg90", "button-tact-12mm", "speaker-28mm", "mic-inmp441", "usbc-power-in"] as PartId[]) expect(ids, id).toContain(id);
  });
  it("leaves out parts with no size to match and parts nothing is cut for", () => {
    const ids = measurableParts(all.parts);
    for (const id of ["wires-dupont-ff-20", "screws-m2x8", "adapter-usbc-5v3a", "power-hub", "amp-max98357a"] as PartId[]) expect(ids, id).not.toContain(id);
    expect(measurableParts([])).toEqual([]);
  });
  it("lists an older screen, and a part named twice once", () => {
    const old = ProjectDocSchema.parse(LEGACY_DOC);
    expect(measurableParts(old.parts)).toContain("oled-1.3-sh1106");
    expect(measurableParts([...old.parts, ...old.parts])).toEqual(measurableParts(old.parts));
  });
});

describe("sizeText", () => {
  it("is width × depth × height, in millimetres, from the catalogue", () => {
    expect(sizeText("ips-2.4-st7789")).toBe("70 × 43 × 4.6 mm");
    expect(getPart("ips-2.4-st7789").size).toEqual([70, 43, 4.6]);
  });
});

describe("doc.measured", () => {
  it("is ticked and unticked one part at a time; the last untick leaves no field", () => {
    const one = { ...all, measured: withMeasured(all, "servo-sg90", true) };
    expect(one.measured).toEqual(["servo-sg90"]);
    expect(isMeasured(one, "servo-sg90")).toBe(true);
    expect(isMeasured(one, "ips-2.4-st7789")).toBe(false);
    expect(withMeasured(one, "servo-sg90", true)).toEqual(["servo-sg90"]);
    const two = { ...one, measured: withMeasured(one, "ips-2.4-st7789", true) };
    expect(two.measured).toEqual(["servo-sg90", "ips-2.4-st7789"]);
    expect(withMeasured(two, "servo-sg90", false)).toEqual(["ips-2.4-st7789"]);
    expect(withMeasured(one, "servo-sg90", false)).toBeUndefined();
  });
  it("prunedMeasured drops parts that left the design, and says when there is nothing to do", () => {
    const doc = { ...designWith(["clock"]), measured: ["servo-sg90", "ips-2.4-st7789"] as PartId[] };
    expect(prunedMeasured(doc)).toEqual({ measured: ["ips-2.4-st7789"] });
    expect(prunedMeasured({ ...doc, measured: ["servo-sg90"] })).toEqual({ measured: undefined });
    expect(prunedMeasured({ ...doc, measured: ["ips-2.4-st7789"] })).toBeNull();
    expect(prunedMeasured(all)).toBeNull();
    expect(prunedMeasured(newProject(""))).toBeNull();
  });
  it("survives a save and a load, and a bad entry is dropped alone", () => {
    const doc = { ...all, measured: ["servo-sg90"] };
    expect(ProjectDocSchema.parse(saved(doc)).measured).toEqual(["servo-sg90"]);
    expect(ProjectDocSchema.parse(saved({ ...doc, measured: ["servo-sg90", "flux-capacitor", 4] })).measured).toEqual(["servo-sg90"]);
    expect(ProjectDocSchema.parse(saved({ ...doc, measured: "yes" })).measured).toBeUndefined();
  });
});
