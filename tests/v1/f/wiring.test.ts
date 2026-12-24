/** Wiring integrity: the saved wiring table is whole, without demanding that it equals today's pin assignment. */
import { describe, it, expect } from "vitest";
import { rebuildWiring, rewiringSteps, wiringProblems } from "@/check/wiring";
import { getPart } from "@/catalog/parts";
import { assignPins } from "@/derive/assignPins";
import { olderParts as selectParts } from "../_kit/docs";
import { allowedFeatures } from "@/geometry/styles";
import { FEATURE_IDS, STYLE_IDS, type FeatureId, type PartId } from "@/model/ids";
import { newProject, ProjectDocSchema, type ProjectDoc } from "@/model/project";
import { olderWith as designWith, LEGACY_DOC } from "../_kit/docs";

const POWER_PARTS: PartId[] = ["usbc-power-in", "power-hub", "adapter-usbc-5v3a"];
const everything = () => designWith(allowedFeatures("rounded-cube", [...FEATURE_IDS]), "rounded-cube");
const texts = (doc: Pick<ProjectDoc, "parts" | "pins">) => wiringProblems(doc).map((p) => p.text);
const without = (doc: ProjectDoc, partId: PartId, pin: string): ProjectDoc => ({ ...doc, pins: doc.pins.filter((p) => !(p.partId === partId && p.partPin === pin)) });
const moved = (doc: ProjectDoc, partId: PartId, pin: string, boardPin: string): ProjectDoc => ({ ...doc, pins: doc.pins.map((p) => (p.partId === partId && p.partPin === pin ? { ...p, boardPin } : p)) });

/** A bot built before the power hub: power and ground on the board's own pins. */
function builtWithoutHub(features: FeatureId[], swap: (id: PartId) => PartId = (id) => id): ProjectDoc {
  const p = newProject("built bot");
  p.features = features.map((id) => ({ id, enabled: true }));
  p.parts = selectParts(features, "rounded-cube", { power: false }).map((l) => ({ ...l, partId: swap(l.partId) }));
  p.pins = assignPins(p.parts);
  return { ...p, layout: "legacy", installedAt: "2026-11-01T00:00:00.000Z" };
}

describe("wiringProblems: tables that are whole", () => {
  it.each(STYLE_IDS)("every design the app makes on the %s passes", (styleId) => {
    const all = allowedFeatures(styleId, [...FEATURE_IDS]);
    for (const features of [all, all.slice(0, 1), ["clock", "face"] as FeatureId[]]) {
      const doc = designWith(features, styleId);
      expect(doc.pins.length).toBeGreaterThan(0);
      expect(texts(doc), features.join("+")).toEqual([]);
    }
  });
  it("a built bot with no hub passes, and none of its wires go to a hub", () => {
    const doc = builtWithoutHub(["clock", "face", "nod", "alarm-sound"]);
    expect(doc.parts.some((l) => POWER_PARTS.includes(l.partId))).toBe(false);
    expect(doc.pins.filter((p) => p.boardPin === "GND").length).toBeGreaterThan(1);
    expect(texts(doc)).toEqual([]);
  });
  it("a built bot on the 1.69-inch screen passes, with and without a hub", () => {
    const old = (id: PartId): PartId => (id === "ips-2.4-st7789" ? "ips-1.69-st7789" : id);
    const doc = builtWithoutHub(["clock", "face", "speech"], old);
    expect(doc.parts.some((l) => l.partId === "ips-1.69-st7789")).toBe(true);
    expect(texts(doc)).toEqual([]);
    const hub = everything();
    const parts = hub.parts.map((l) => ({ ...l, partId: old(l.partId) }));
    expect(texts({ parts, pins: assignPins(parts) })).toEqual([]);
  });
  it("the hand-written design from before V1 (OLED on I²C, no hub) passes", () => {
    expect(texts(ProjectDocSchema.parse(LEGACY_DOC))).toEqual([]);
  });
  it("does not ask for today's exact pins: other free signal pins are fine", () => {
    const doc = moved(designWith(["clock", "alarm-sound"]), "buzzer-passive-12mm", "+", "GPIO42");
    expect(doc.pins).not.toEqual(assignPins(doc.parts));
    expect(texts(doc)).toEqual([]);
  });
  it("a design with no parts has nothing to check", () => {
    expect(wiringProblems(newProject(""))).toEqual([]);
  });
});

describe("wiringProblems: tables that are not whole", () => {
  it("names the part whose ground wire is missing", () => {
    const [text, ...rest] = texts(without(everything(), "servo-sg90", "GND"));
    expect(text).toBe("The ground wire (GND) of the SG90 micro servo is missing.");
    expect(rest).toEqual([]);
  });
  it("catches every ground pin of every part, one at a time", () => {
    const doc = everything();
    const grounds = doc.pins.filter((p) => p.color === "black");
    expect(grounds.length).toBeGreaterThan(5);
    for (const g of grounds) expect(texts(without(doc, g.partId, g.partPin)), `${g.partId} ${g.partPin}`).toHaveLength(1);
  });
  it("asks for the hub's ground wire to the board", () => {
    const doc = everything();
    expect(texts(without(doc, "power-hub", "GND_OUT"))).toEqual(["The ground wire from the power hub to the board is missing."]);
    // A ground wire from the hub back to itself reaches no board.
    expect(texts(moved(doc, "power-hub", "GND_OUT", "HUB-GND"))).toEqual(["The ground wire from the power hub to the board goes to HUB-GND, not to the board's GND pin."]);
  });
  it("catches a ground pin on a power rail, and a power pin on ground or the wrong voltage", () => {
    const doc = everything();
    expect(texts(moved(doc, "servo-sg90", "GND", "HUB-5V"))[0]).toMatch(/ground wire \(GND\) of the SG90 micro servo goes to HUB-5V, not to ground/);
    expect(texts(moved(doc, "servo-sg90", "V+", "HUB-GND"))[0]).toMatch(/power wire \(V\+\) of the SG90 micro servo goes to HUB-GND, but it needs 5V/);
    expect(texts(moved(doc, "ips-2.4-st7789", "VCC", "HUB-5V"))[0]).toMatch(/goes to HUB-5V, but it needs 3V3/);
    expect(texts(moved(doc, "power-hub", "3V3_IN", "5V"))[0]).toMatch(/needs 3V3/);
  });
  it("catches a hub row in a design that has no hub", () => {
    const doc = moved(builtWithoutHub(["clock", "nod"]), "servo-sg90", "GND", "HUB-GND");
    expect(texts(doc)[0]).toMatch(/goes to HUB-GND, but this design has no power hub/);
  });
  it("catches two signals on one pin, a pin the board keeps for itself, and a signal on a power rail", () => {
    const doc = everything();
    const dc = doc.pins.find((p) => p.partId === "ips-2.4-st7789" && p.partPin === "DC")!.boardPin;
    const shared = texts(moved(doc, "servo-sg90", "Signal", dc));
    expect(shared).toHaveLength(1);
    expect(shared[0]).toMatch(new RegExp(`${dc} is used twice`));
    for (const bad of ["GPIO0", "GPIO19", "GPIO35", "GPIO43", "GPIO24", "GPIO99", "5V", ""]) expect(texts(moved(doc, "servo-sg90", "Signal", bad)), bad).toHaveLength(1);
  });
  it("catches a signal on the I²C wires and I²C wires crossed", () => {
    const doc = ProjectDocSchema.parse(LEGACY_DOC);
    const parts = [...doc.parts, { partId: "button-tact-12mm" as const, qty: 1, role: "" }];
    const pins = assignPins(parts);
    expect(texts({ parts, pins })).toEqual([]);
    expect(texts({ parts, pins: pins.map((p) => (p.partPin === "A" ? { ...p, boardPin: "GPIO8" } : p)) })).toHaveLength(1);
    expect(texts({ parts, pins: pins.map((p) => (p.partPin === "SCL" ? { ...p, boardPin: "GPIO8" } : p)) })).toHaveLength(1);
  });
  it("catches a wire listed twice, a wire for a pin the part lacks, and a wire for a part that is not there", () => {
    const doc = designWith(["clock"]);
    expect(texts({ ...doc, pins: [...doc.pins, doc.pins[0]] })[0]).toMatch(/listed twice/);
    expect(texts({ ...doc, pins: [...doc.pins, { partId: "ips-2.4-st7789", partPin: "T_CS", boardPin: "GPIO42", color: "green" }] })[0]).toMatch(/"T_CS".*does not have/);
    expect(texts({ ...doc, pins: [...doc.pins, { partId: "servo-sg90", partPin: "GND", boardPin: "HUB-GND", color: "black" }] })[0]).toMatch(/SG90 micro servo, which is not in the parts list/);
  });
  it("says an absent part once, however many of its wires are left", () => {
    const doc = designWith(["clock", "nod"]);
    expect(texts({ ...doc, parts: doc.parts.filter((l) => l.partId !== "servo-sg90") })).toHaveLength(1);
  });
  it("an empty table is every wire missing", () => {
    const doc = { ...designWith(["clock"]), pins: [] };
    expect(texts(doc)).toHaveLength(assignPins(doc.parts).length);
  });
});

describe("rebuildWiring", () => {
  it("clears every problem", () => {
    const doc = everything();
    for (const broken of [without(doc, "servo-sg90", "GND"), moved(doc, "servo-sg90", "Signal", "GPIO0"), { ...doc, pins: [] }]) {
      expect(texts(broken).length).toBeGreaterThan(0);
      expect(texts({ ...broken, pins: rebuildWiring(broken.parts) })).toEqual([]);
    }
  });
  it("wires each part once, even when an imported parts list names it twice", () => {
    const doc = designWith(["clock", "nod"]);
    const parts = [...doc.parts, { partId: "servo-sg90" as const, qty: 1, role: "" }];
    expect(texts({ parts, pins: rebuildWiring(parts) })).toEqual([]);
  });
});

describe("rewiringSteps: what a new table asks of a bot that is already wired", () => {
  const steps = (before: ProjectDoc) => rewiringSteps(before.pins, rebuildWiring(before.parts));
  it("names a healthy wire that moves, with both ends, beside the one that was missing", () => {
    const doc = moved(without(designWith(["clock", "nod", "alarm-sound"]), "servo-sg90", "GND"), "buzzer-passive-12mm", "+", "GPIO42");
    expect(steps(doc).sort()).toEqual(["Connect the ground wire (GND) of the SG90 micro servo to HUB-GND.", `Move the + wire of the ${getPart("buzzer-passive-12mm").name} from GPIO42 to GPIO4.`]);
  });
  it("asks nothing when the tables agree", () => {
    const doc = everything();
    expect(steps(doc)).toEqual([]);
  });
  it("covers a wire listed twice, one that goes nowhere, and wires the new table has no place for", () => {
    const doc = designWith(["clock"]);
    const vcc = doc.pins.find((p) => p.partId === "ips-2.4-st7789" && p.partPin === "VCC")!;
    expect(steps({ ...doc, pins: [...doc.pins, { ...vcc, boardPin: "HUB-5V" }] })).toEqual([expect.stringMatching(/^Connect the power wire \(VCC\) of the .* to HUB-3V3 only\.$/)]);
    expect(steps(moved(doc, "ips-2.4-st7789", "VCC", ""))).toEqual([expect.stringMatching(/^Connect the power wire \(VCC\) of the .* to HUB-3V3\.$/)]);
    expect(steps({ ...doc, pins: [...doc.pins, { partId: "servo-sg90", partPin: "GND", boardPin: "HUB-GND", color: "black" }, { partId: "ips-2.4-st7789", partPin: "T_CS", boardPin: "GPIO42", color: "green" }] })).toEqual([
      "Take off the ground wire (GND) of the SG90 micro servo.",
      expect.stringMatching(/^Take off the T_CS wire of the .*colour screen/),
    ]);
  });
});
