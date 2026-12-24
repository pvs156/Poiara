/** Replacing one of today's parts asks for the same things again as replacing the part it took the place of. */
import { describe, expect, it } from "vitest";
import { checksFor } from "@/commission/checks";
import { invalidateFor } from "@/commission/invalidate";
import { buildGuide } from "@/guide/steps";
import { shownDone, tick } from "@/guide/progress";
import type { PartId } from "@/model/ids";
import type { ProjectDoc } from "@/model/project";
import { designWith, olderWith } from "../_kit/docs";

const FEATURES = ["clock", "face", "alarm-sound", "dismiss-button"] as const;
const all = (doc: ProjectDoc): ProjectDoc => buildGuide(doc).reduce((d, s) => ({ ...d, ...tick(d, s, true) }), doc);
const undone = (doc: ProjectDoc, part: PartId) => {
  const full = all(doc);
  const next = { ...full, ...invalidateFor(full, [part]) } as ProjectDoc;
  const done = shownDone(next, buildGuide(next));
  return buildGuide(next).filter((s) => !done.has(s.id)).map((s) => s.id);
};
describe.each<[string, ProjectDoc, PartId, PartId]>([
  ["today's parts", designWith([...FEATURES]), "esp32s3-waveshare", "button-adafruit-4431"],
  ["older parts", olderWith([...FEATURES]), "esp32s3-devkitc1", "button-tact-12mm"],
])("%s", (_n, doc, board, button) => {
  it("a new board needs its software, its Wi-Fi and its wires again", () => {
    expect(undone(doc, board)).toEqual(expect.arrayContaining(["flash", "wifi", "test"]));
    expect(undone(doc, board).some((id) => id.startsWith("wire-"))).toBe(true);
  });
  it("a new button calls for a recheck of what the button starts", () => {
    const rule = { id: "r1", on: true, when: { kind: "button" }, do: [{ kind: "message", text: "Hi" }] };
    const made = { ...doc, behavior: { rules: [rule] } } as unknown as ProjectDoc;
    const check = checksFor(made).find((c) => c.test?.rule)!;
    expect(check.parts).toContain(button);
  });
});
