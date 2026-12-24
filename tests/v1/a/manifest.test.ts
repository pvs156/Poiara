/** A pack made from a template says which one, which version, and whether the design still matches it. */
import { describe, it, expect } from "vitest";
import { buildPack } from "@/export/buildPack";
import { getTemplate } from "@/catalog/templates";
import { instantiateTemplate } from "@/templates/instantiate";
import type { ProjectDoc } from "@/model/project";
import { FAKE_FIRMWARE, fakePiece, unpack } from "../_kit/pack";

const doc = instantiateTemplate(getTemplate("desk-clock")!);
const manifestOf = async (d: ProjectDoc) => JSON.parse(await (await unpack(await buildPack(d, [fakePiece("body"), fakePiece("back")], FAKE_FIRMWARE, {}))).text("MANIFEST.json"));

describe("MANIFEST.json from a template", () => {
  it("names the template's id, version and that the design matches it", async () => {
    expect((await manifestOf(doc)).template).toEqual({ id: "desk-clock", version: 2, status: "matches", label: "Desk clock v2" });
  });
  it("says modified once a size changed", async () => {
    const wide = { ...doc, shell: { ...doc.shell, params: { ...doc.shell.params, width: 130 } } };
    expect((await manifestOf(wide)).template).toEqual({ id: "desk-clock", version: 2, status: "modified", label: "Modified from Desk clock v2" });
  });
});
