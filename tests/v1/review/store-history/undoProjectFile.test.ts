/** Undo after opening a project file asks first, and names what stays behind: Undo gives back only the design. */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { deriveFor } from "@/derive/design";
import { assignPins } from "@/derive/assignPins";
import { olderParts as selectParts } from "../../_kit/docs";
import type { ProjectDoc } from "@/model/project";
import { useProject } from "@/model/store";
import { useHistory } from "@/stores/history";
import { stepHistory } from "@/ui/history/actions";
import { olderWith as designWith } from "../../_kit/docs";

const at = "2026-12-20T10:00:00.000Z";
const clock = (over: Partial<ProjectDoc> = {}): ProjectDoc => ({ ...designWith(["clock", "face"], "pod", "a clock"), region: "US", layout: "zones", ...over });
const file = (over: Partial<ProjectDoc> = {}): ProjectDoc => ({ ...designWith(["clock"], "rounded-cube", "the file's bot"), region: "US", layout: "zones", ...over });
const s = () => useProject.getState();
const ask = vi.fn<(question: string) => boolean>(() => true);

function opened(mine: ProjectDoc, theirs: ProjectDoc) {
  s().apply({ designs: [{ id: "d-1", name: null, doc: mine, updatedAt: at, baseUpdatedAt: null, dirty: false }], openId: "d-1" });
  useProject.setState({ past: {}, future: {} });
  s().replace(theirs);
}
const undo = () => {
  stepHistory("undo");
  return ask.mock.calls[0]?.[0];
};

beforeEach(() => {
  useHistory.setState({ data: { byDesign: {} }, writeError: null });
  ask.mockReset().mockReturnValue(true);
  vi.stubGlobal("confirm", ask);
});
afterEach(() => vi.unstubAllGlobals());

const ordered: Partial<ProjectDoc> = { sourcing: { lines: { "ips-2.4-st7789": { status: "ordered", qty: 1, specRev: 1, updatedAt: at } } } };
const LOSSES: [string, Partial<ProjectDoc>, string][] = [
  ["orders", ordered, "what you marked as ordered, received or checked"],
  ["prices", { costs: { shippingUsd: 5 } }, "your prices and cost choices"],
  ["measurements", { measured: ["ips-2.4-st7789"] }, "the parts you measured"],
  ["ticked steps", { guide: { completed: ["kit"], current: 1 } }, "the ticked guide steps"],
];
it.each(LOSSES)("names the %s the design had, and nothing it didn't have", (_what, over, named) => {
  opened(clock(over), file());
  const question = undo();
  expect(question).toContain(named);
  for (const [, , other] of LOSSES) if (other !== named) expect(question).not.toContain(other);
  expect(question).toContain('"Duplicate as new bot" on "Before opening a project file"');
  expect(s().project.prompt).toBe("a clock");
});

it("names what the file brought, which stays", () => {
  opened(clock(), file({ ...ordered, installedAt: at }));
  const question = undo();
  expect(question).toContain("The build guide keeps the file's install date.");
  expect(question).toMatch(/also stay as they are now: what you marked as ordered, received or checked\./);
});

it("No leaves the file open; with nothing left behind it doesn't ask", () => {
  opened(clock(ordered), file());
  ask.mockReturnValue(false);
  undo();
  expect(s().project.prompt).toBe("the file's bot");
  ask.mockClear();
  opened(clock(), file());
  undo();
  expect(ask).not.toHaveBeenCalled();
  expect(s().project.prompt).toBe("a clock");
});

it("says when the parts stay placed the file's way: Undo never changes the layout", () => {
  opened(clock(), file({ layout: "legacy" }));
  expect(undo()).toContain("placed inside the way the file's are");
  expect(s().project.layout).toBe("legacy");
  ask.mockClear();
  opened(clock(ordered), file());
  expect(undo()).not.toContain("placed inside");
});

it("says when Poiara would then swap the older parts of the design that comes back", () => {
  const parts = selectParts(["clock", "face"]).map((l) => (l.partId === "ips-2.4-st7789" ? { ...l, partId: "oled-1.3-sh1106" as const } : l));
  const built = clock({ ...deriveFor(clock(), ["clock", "face"], "pod").patch, parts, pins: assignPins(parts), layout: "legacy", installedAt: at });
  opened(built, file());
  const question = undo();
  expect(question).toContain("placed inside the way the file's are");
  expect(question).toContain("older set of parts, which Poiara updates the next time you load this page");
  expect(question).toContain("the install date");
});
