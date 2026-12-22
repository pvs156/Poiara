/** The printer and tools answers on the requirements card: what is missing is said, and the cost panel starts from them. */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { openDraft } from "@/intake/draft";
import { conflictsFor } from "@/intake/summary";
import type { Intake } from "@/model/v1/intake";
import { designWith } from "../../_kit/docs";
import { load } from "../../c/_load";

beforeEach(() => vi.unstubAllGlobals());
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const ALL = ["screwdriver", "wire-cutters", "usb-cable", "computer"];
const says = (intake: Intake, id: string) => conflictsFor({ ...designWith(["clock"]), intake }, openDraft()).find((c) => c.id === id)?.text;

describe("worth knowing", () => {
  it("no way to print the body", () => {
    expect(says({ printerAccess: "none" }, "printer")).toBe("You have no way to print the body yet. A print service can make it from the STL files in the build pack.");
    for (const printerAccess of ["own", "service", "unknown", undefined] as const) expect(says({ printerAccess }, "printer")).toBeUndefined();
  });
  it("the tools the guide asks for that were not ticked", () => {
    expect(says({ tools: ALL }, "tools")).toBeUndefined();
    expect(says({ tools: "unknown" }, "tools")).toBeUndefined();
    expect(says({}, "tools")).toBeUndefined();
    expect(says({ tools: ["screwdriver", "wire-cutters", "computer"] }, "tools")).toBe("The build guide also asks for a USB-C data cable.");
    expect(says({ tools: [] }, "tools")).toBe("The build guide also asks for a small Phillips screwdriver, flush cutters or pliers, a USB-C data cable and a computer with Chrome or Edge.");
  });
});

describe("the cost panel starts from the answers", () => {
  const saved = async (doc = designWith(["clock"])) => {
    const t = await load();
    t.s().replace(doc);
    return { ...t, answer: (answers: object) => t.saveRequirements({ ...openDraft(), answers }), costs: () => t.s().project.costs };
  };
  it("a print service, and the tools the person has", async () => {
    const t = await saved();
    const { rev } = t.s();
    t.answer({ printerAccess: "service", tools: ["screwdriver", "usb-cable"] });
    expect(t.costs()).toEqual({ printing: "service", haveExtras: ["screwdriver", "usb-data-cable"] });
    expect(t.s().rev).toBe(rev);
    t.answer({ printerAccess: "own", tools: ["usb-cable"] });
    expect(t.costs()).toEqual({ printing: "own", haveExtras: ["usb-data-cable"] });
  });
  it("other answers, and an answer that was not changed, leave the costs alone", async () => {
    const t = await saved({ ...designWith(["clock"]), costs: { printing: "own", haveExtras: ["cable-ties"], taxUsd: 3 }, intake: { printerAccess: "service", tools: ["screwdriver"] } });
    t.answer({ wifi: "yes", printerAccess: "service" });
    expect(t.costs()).toEqual({ printing: "own", haveExtras: ["cable-ties"], taxUsd: 3 });
    t.answer({ printerAccess: "none" });
    expect(t.costs()).toEqual({ printing: "own", haveExtras: ["cable-ties"], taxUsd: 3 });
  });
  it("a refused card saves neither", async () => {
    const t = await saved(designWith(["clock"], "pod"));
    const before = t.s().project;
    vi.spyOn(await import("@/chat/edits"), "applyEdits").mockReturnValue({ doc: before, notes: [], refused: ["No."], name: undefined } as never);
    expect(t.saveRequirements({ ...openDraft(), marks: { face: "nice" }, answers: { printerAccess: "service" } }).status).toBe("refused");
    expect(t.s().project).toEqual(before);
  });
  it("also when the card picks the parts", async () => {
    const t = await saved();
    t.saveRequirements({ ...openDraft(), marks: { face: "nice" }, answers: { printerAccess: "service" } });
    expect(t.on()).toEqual(["clock", "face"]);
    expect(t.costs()).toEqual({ printing: "service" });
  });
});
