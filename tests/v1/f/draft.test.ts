/** A design with failing rows is still the builder's: it saves, syncs and loads as it is. */
import { afterAll, beforeAll, describe, it, expect, vi } from "vitest";
import { runChecks } from "@/feasibility/registry";
import { ProjectDocSchema, type ProjectDoc } from "@/model/project";
import { fakeBrowser, type FakeBrowser } from "../_kit/browser";
import { olderWith as designWith, LEGACY_SAVED, saved } from "../_kit/docs";
import { ctxOf } from "./_ctx";

const good = designWith(["clock", "nod"]);
/** No ground wire on the servo, far too much current, no Wi-Fi, over budget, one wish left out. */
const failing: ProjectDoc = {
  ...good,
  region: "GB",
  parts: good.parts.map((l) => (l.partId === "servo-sg90" ? { ...l, qty: 25 } : l)),
  pins: good.pins.filter((p) => !(p.partId === "servo-sg90" && p.partPin === "GND")),
  // Built with the older parts, which such a bot keeps.
  installedAt: "2026-12-20T00:00:00.000Z",
  unsupported: ["flies"],
  intake: { budgetUsd: 1, wifi: "no" },
  measured: ["esp32s3-devkitc1"],
};
const fails = (doc: ProjectDoc) => runChecks(ctxOf(doc)).filter((c) => c.status === "fail").map((c) => c.id);

describe("a design with failing rows", () => {
  it("fails what this fixture says it does", () => {
    expect(fails(failing)).toEqual(["f.unsupported.0", "f.power", "f.wiring", "f.budget", "f.online"]);
  });
  it("passes the account's checks unchanged: the schema and the size limit are all a save is judged by", () => {
    // worker/src/designs.ts parses with this schema and refuses more than 256 KB. It is not imported: its types are the Worker's.
    const sent = saved(failing);
    const kept = ProjectDocSchema.parse(sent) as ProjectDoc;
    expect(saved(kept)).toEqual(sent);
    expect(JSON.stringify(sent).length).toBeLessThan(262144);
    expect(fails(kept)).toEqual(fails(failing));
  });
});

describe("in the browser's storage", () => {
  let browser: FakeBrowser;
  let store: typeof import("@/model/store");
  beforeAll(async () => {
    browser = fakeBrowser({ "poiara.designs.v1": LEGACY_SAVED });
    vi.resetModules(); // the store reads storage once, when it is first imported
    store = await import("@/model/store");
  });
  afterAll(() => browser.restore());

  it("a design saved before V1 loads with no measured parts, and its wiring passes", () => {
    const { project } = store.useProject.getState();
    expect(project.prompt).toBe("a clock for my desk");
    expect(project.parts.some((l) => l.partId === "oled-1.3-sh1106")).toBe(true);
    expect(project.measured).toBeUndefined();
    expect(runChecks(ctxOf(project)).find((c) => c.id === "f.wiring")!.status).toBe("pass");
  });
  it("the failing design is kept, and reads the same from a project file", () => {
    store.useProject.getState().replace(failing);
    const kept = JSON.parse(browser.values.get("poiara.designs.v1")!).state.designs[0].doc;
    expect(kept).toEqual(saved(failing));
    expect(fails(store.importProjectJson(store.exportProjectJson(failing)))).toEqual(fails(failing));
  });
});
