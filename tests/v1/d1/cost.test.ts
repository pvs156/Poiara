/** Item 8, behaviours 1 to 8: the estimate itself, in whole cents, with unknown never counted as 0. */
import { describe, it, expect } from "vitest";
import { EXTRAS, extrasFor } from "@/catalog/extras";
import { PACK_SIZES, PRICE_CHECKED_ON } from "@/catalog/packs";
import { SPEECH_SERVER_LINE } from "@/catalog/features";
import { getPart } from "@/catalog/parts";
import { computeEstimate } from "@/cost/compute";
import { estimateCost } from "@/cost/estimate";
import { basisLine, headline, sourceText, unknownNames } from "@/cost/text";
import type { CostEstimate } from "@/cost/types";
import { bomRows } from "@/derive/selectParts";
import { buildGuide } from "@/guide/steps";
import type { OwnedItem } from "@/inventory/types";
import { PART_IDS, type FeatureId, type StyleId } from "@/model/ids";
import type { ProjectDoc } from "@/model/project";
import type { Costs } from "@/model/v1/costs";
import { MATERIAL_DENSITY_G_CM3 } from "@/print/profile";
import { GOOD } from "../_kit/fields";
import { designWith, LEGACY_DOC } from "../_kit/docs";
import { AT, owned } from "./items";

const doc = designWith(["clock", "face", "nod"]);
const BOARD = "esp32s3-devkitc1";
const SCREWS = "screws-m2x8";
const WIRES = "wires-dupont-ff-20";
/** 100 cm³ of solid model: 124 g of PLA, 127 g of PETG. */
const VOLUMES = [60_000, 40_000];
const est = (costs: Costs = {}, over: { doc?: ProjectDoc; inventory?: OwnedItem[]; volumes?: number[] | null } = {}): CostEstimate =>
  estimateCost({ doc: { ...(over.doc ?? doc), costs }, inventory: over.inventory ?? [], pieceVolumesMm3: over.volumes === undefined ? VOLUMES : over.volumes });
const line = (e: CostEstimate, key: string) => e.lines.find((l) => l.key === key)!;
/** The parts table's own column, without the jumper wires: their catalogue price is not the price of a pack. */
const partsCents = (d: ProjectDoc) => Math.round(bomRows(d.parts, "US").reduce((a, r) => a + (r.partId === WIRES ? 0 : r.total), 0) * 100);

describe("the lines", () => {
  it("one line per part, at the catalogue price, in whole cents, plus tools, printing, shipping, tax and Wi-Fi", () => {
    const e = est();
    expect(e.lines.slice(0, doc.parts.length).map((l) => l.key)).toEqual(doc.parts.map((p) => p.partId));
    expect(line(e, BOARD)).toEqual({ key: BOARD, group: "electronics", name: getPart(BOARD).name, qtyNeeded: 1, qtyAcquired: 0, packSize: 1, packsToBuy: 1, unitCents: 1500, fullCents: 1500, remainingCents: 1500, source: "catalog" });
    expect(line(e, SCREWS)).toMatchObject({ group: "connectors", qtyNeeded: 10, unitCents: 5, fullCents: 50, remainingCents: 50 });
    expect(line(e, "adapter-usbc-5v3a").group).toBe("electronics");
    expect([...new Set(e.lines.map((l) => l.group))].sort()).toEqual(["connectors", "electronics", "print", "recurring", "shipping", "tax", "tools"]);
    expect(e.fullCents).toBe(partsCents(doc));
    expect(e.remainingCents).toBe(e.fullCents);
  });
  it("a price nobody gave is null and is not added as 0", () => {
    const e = est();
    for (const key of [WIRES, "screwdriver", "print", "shipping", "tax", "wifi"]) expect(line(e, key), key).toMatchObject({ unitCents: null, fullCents: null, remainingCents: null, source: "unknown" });
    for (const total of ["fullCents", "remainingCents"] as const) expect(e[total]).toBe(e.lines.reduce((a, l) => a + (l[total] ?? 0), 0));
  });
  it("two saved lines of the same part make one line with a unique key", () => {
    const twice = { ...doc, parts: [...doc.parts, { partId: BOARD, qty: 2, role: "spare" } as const] };
    const e = est({}, { doc: twice });
    expect(e.lines.filter((l) => l.key === BOARD)).toHaveLength(1);
    expect(line(e, BOARD)).toMatchObject({ qtyNeeded: 3, fullCents: 4500 });
    expect(new Set(e.lines.map((l) => l.key)).size).toBe(e.lines.length);
  });
  it("a design with no parts has nothing to price", () => {
    expect(est({}, { doc: { ...doc, parts: [], pins: [] } })).toMatchObject({ lines: [], fullCents: 0, remainingCents: 0, unknown: [] });
  });
  it("a design saved before V1 still gets an estimate", () => {
    const old = LEGACY_DOC as unknown as ProjectDoc;
    expect(estimateCost({ doc: old, inventory: [], pieceVolumesMm3: null }).fullCents).toBe(partsCents(old));
  });
});

describe("full replacement and remaining", () => {
  it("changing an owned quantity changes Remaining and leaves Full alone", () => {
    const none = est();
    const four = est({}, { inventory: [owned(SCREWS, { qty: 4 })] });
    const six = est({}, { inventory: [owned(SCREWS, { qty: 6 })] });
    expect(line(four, SCREWS)).toMatchObject({ qtyAcquired: 4, packsToBuy: 6, fullCents: 50, remainingCents: 30 });
    expect([none, four, six].map((e) => e.remainingCents - none.remainingCents)).toEqual([0, -20, -30]);
    expect(new Set([none, four, six].map((e) => e.fullCents)).size).toBe(1);
  });
  it("a part that is not checked, or does not fit, lowers nothing", () => {
    const e = est({}, { inventory: [owned(BOARD, { checked: false }), owned(BOARD, { variant: { memory: "N8R2", usb: "usb-c-two" } })] });
    expect(line(e, BOARD)).toMatchObject({ qtyAcquired: 0, remainingCents: 1500 });
  });
  it("a part ordered, received or checked for this design counts as acquired; one that does not match does not", () => {
    const withLine = (status: "ordered" | "received" | "verified" | "mismatch", qty: number) => ({ ...doc, sourcing: { lines: { [SCREWS]: { status, qty, specRev: 1, updatedAt: AT } } } }) as ProjectDoc;
    for (const status of ["ordered", "received", "verified"] as const) expect(line(est({}, { doc: withLine(status, 7) }), SCREWS), status).toMatchObject({ qtyAcquired: 7, packsToBuy: 3, fullCents: 50, remainingCents: 15 });
    expect(line(est({}, { doc: withLine("mismatch", 10) }), SCREWS)).toMatchObject({ qtyAcquired: 0, remainingCents: 50 });
    // owned and ordered add up, and more than enough is never below zero
    expect(line(est({}, { doc: withLine("ordered", 7), inventory: [owned(SCREWS, { qty: 4 })] }), SCREWS)).toMatchObject({ qtyAcquired: 11, packsToBuy: 0, remainingCents: 0 });
  });
  it("only whole packs are bought: a pack size rounds up what is needed, and what is still missing", () => {
    const facts = { packSizes: { [SCREWS]: 4 }, checkedOn: null };
    const input = { doc, pieceVolumesMm3: null };
    expect(line(computeEstimate({ ...input, inventory: [] }, facts), SCREWS)).toMatchObject({ packSize: 4, packsToBuy: 3, unitCents: 5, fullCents: 15, remainingCents: 15 });
    expect(line(computeEstimate({ ...input, inventory: [owned(SCREWS, { qty: 5 })] }, facts), SCREWS)).toMatchObject({ packsToBuy: 2, fullCents: 15, remainingCents: 10 });
    expect(line(computeEstimate({ ...input, inventory: [owned(SCREWS, { qty: 6 })] }, facts), SCREWS)).toMatchObject({ packsToBuy: 1, remainingCents: 5 });
  });
});

describe("pack sizes", () => {
  it("only where the catalogue name states a count; the 20 in the jumper wires' name is their length", () => {
    for (const id of PART_IDS) {
      const stated = getPart(id).name.match(/\b(\d+)[ -]?(?:wires?|pcs|pieces|pack)\b/i)?.[1];
      expect(PACK_SIZES[id], id).toBe(stated ? Number(stated) : undefined);
    }
    expect(getPart("wires-dupont-ff-20").name).toContain("20 cm");
  });
  it("the wires line says how many wires the design uses, since nobody knows what a pack holds", () => {
    expect(line(est(), WIRES).note).toContain(`Your wiring uses ${doc.pins.length} wires`);
    expect(line(est({}, { doc: { ...doc, pins: [] } }), WIRES).note).not.toContain("Your wiring uses");
  });
});

describe("wires and screws: a shop sells them by the pack or the bag", () => {
  it("wires: the catalogue's $0.10 is not the price of a pack, so the line is unknown, named everywhere, and says why", () => {
    const e = est();
    expect(line(e, WIRES)).toMatchObject({ qtyNeeded: 1, packsToBuy: 1, unitCents: null, fullCents: null, remainingCents: null, source: "unknown" });
    expect(line(e, WIRES).note).toContain("$0.10");
    expect(line(e, WIRES).note).toContain("not counted");
    expect(e.unknown).toContain("jumper wires");
    expect(headline(e)).toContain("jumper wires");
  });
  it("wires: your price for a pack is counted once; a pack you have or ordered leaves nothing to pay", () => {
    const mine = est({ overrides: { amazon: { [WIRES]: 6.98 } } });
    expect(line(mine, WIRES)).toMatchObject({ unitCents: 698, fullCents: 698, remainingCents: 698, source: "yours" });
    expect(line(mine, WIRES).note).not.toContain("not counted");
    expect(mine.unknown).not.toContain("jumper wires");
    const have = est({}, { inventory: [owned(WIRES)] });
    expect(line(have, WIRES)).toMatchObject({ packsToBuy: 0, fullCents: null, remainingCents: 0 });
    expect(unknownNames(have, "remaining")).not.toContain("jumper wires");
    expect(have.unknown).toContain("jumper wires");
  });
  it("wires: once the owner gives a pack size with its price, the catalogue price counts", () => {
    const e = computeEstimate({ doc, inventory: [], pieceVolumesMm3: null }, { packSizes: { [WIRES]: 40 }, checkedOn: null });
    expect(line(e, WIRES)).toMatchObject({ packSize: 40, unitCents: 10, source: "catalog" });
  });
  it("screws: your price is for one whole bag, never ten of them", () => {
    const costs = { overrides: { amazon: { [SCREWS]: 6.99 } } };
    const e = est(costs);
    expect(line(e, SCREWS)).toMatchObject({ qtyNeeded: 10, packsToBuy: 1, unitCents: 699, fullCents: 699, remainingCents: 699, source: "yours" });
    expect(line(e, SCREWS).note).toContain("at least 10 screws");
    // some of the screws: a whole bag is still needed; all of them: nothing
    expect(line(est(costs, { inventory: [owned(SCREWS, { qty: 4 })] }), SCREWS)).toMatchObject({ qtyAcquired: 4, packsToBuy: 1, fullCents: 699, remainingCents: 699 });
    expect(line(est(costs, { inventory: [owned(SCREWS, { qty: 10 })] }), SCREWS)).toMatchObject({ packsToBuy: 0, fullCents: 699, remainingCents: 0 });
  });
  it("screws: without your price they are counted one by one, and the line asks what a bag costs", () => {
    expect(line(est(), SCREWS)).toMatchObject({ unitCents: 5, fullCents: 50, source: "catalog" });
    expect(line(est(), SCREWS).note).toContain("$0.05 each");
    expect(line(est(), SCREWS).note).toContain("full bag");
  });
});

describe("tools and supplies", () => {
  const guideText = (d: ProjectDoc) => buildGuide(d).flatMap((s) => [...s.needs, ...s.instructions]).join("\n");
  const NAMED: Record<string, RegExp> = { screwdriver: /screwdriver/i, "flush-cutters": /flush cutters/i, "wire-stripper": /wire stripper/i, "glue-or-tape": /hot glue|double-sided tape/i, "usb-data-cable": /USB-C (data cable|cable that carries data)/i, "cable-ties": /cable tie/i };
  it.each<[string, FeatureId[], StyleId]>([
    ["a nodding body", ["clock", "nod"], "rounded-cube"],
    ["a pod", ["clock"], "pod"],
    ["a pod that speaks", ["clock", "speech"], "pod"],
    ["a retro TV", ["reminders", "nod"], "retro-tv"],
  ])("%s: exactly the ones its guide names", (_n, features, style) => {
    const d = designWith(features, style);
    const text = guideText(d);
    expect(Object.keys(NAMED).sort()).toEqual(EXTRAS.map((x) => x.id).sort());
    expect(extrasFor(d).map((x) => x.id).sort()).toEqual(Object.keys(NAMED).filter((id) => NAMED[id].test(text)).sort());
  });
  it("a design from before the power hub needs no glue when a servo holds its head, and needs it when nothing else does", () => {
    const fixed = LEGACY_DOC as unknown as ProjectDoc;
    const nods: ProjectDoc = { ...fixed, parts: [...fixed.parts, { partId: "servo-sg90", qty: 1, role: "Nods the head" }] };
    expect(extrasFor(nods).map((x) => x.id)).not.toContain("glue-or-tape");
    expect(guideText(nods)).not.toMatch(/hot glue/i);
    expect(extrasFor(fixed).map((x) => x.id)).toContain("glue-or-tape");
    expect(guideText(fixed)).toMatch(/hot glue/i);
  });
  it("unknown until a price is typed; I have this takes it off Remaining only", () => {
    expect(est().unknown).toContain("small Phillips screwdriver");
    const priced = est({ overrides: { amazon: { screwdriver: 6.5 } } });
    expect(line(priced, "screwdriver")).toMatchObject({ unitCents: 650, fullCents: 650, remainingCents: 650, source: "yours" });
    const have = est({ overrides: { amazon: { screwdriver: 6.5 } }, haveExtras: ["screwdriver", "no-such-tool"] });
    expect(line(have, "screwdriver")).toMatchObject({ qtyAcquired: 1, packsToBuy: 0, fullCents: 650, remainingCents: 0 });
    expect(have.fullCents).toBe(priced.fullCents);
    expect(priced.remainingCents - have.remainingCents).toBe(650);
  });
  it("one the builder has, with no price: nothing left to pay, and still unknown for a full replacement", () => {
    const e = est({ haveExtras: ["screwdriver"] });
    expect(line(e, "screwdriver")).toMatchObject({ fullCents: null, remainingCents: 0 });
    expect(unknownNames(e, "remaining")).not.toContain("small Phillips screwdriver");
    expect(unknownNames(e, "full")).toContain("small Phillips screwdriver");
    expect(e.unknown).toEqual(unknownNames(e, "full"));
  });
});

describe("printing", () => {
  it("changing the printing choice changes the estimate", () => {
    const costs = { spoolUsd: 20, serviceQuoteUsd: 35 };
    const [own, service, undecided] = (["own", "service", "undecided"] as const).map((printing) => est({ ...costs, printing }));
    // 100 cm³ × 1.24 g/cm³ = 124 g, at $20 a kilogram
    expect(line(own, "print")).toMatchObject({ fullCents: 248, remainingCents: 248, source: "yours" });
    expect(line(own, "print").note).toBe("About 124 g of PLA, from solid volume, not sliced.");
    expect(line(service, "print")).toMatchObject({ fullCents: 3500, source: "yours" });
    expect(line(undecided, "print")).toMatchObject({ fullCents: null, source: "unknown" });
    expect(new Set([own, service, undecided].map((e) => e.fullCents)).size).toBe(3);
    expect(est(costs).unknown).toContain("printing"); // no choice yet reads as not decided
  });
  it("changing the printer's material changes the estimate", () => {
    const petg = { ...doc, printer: { ...GOOD.printer, material: "PETG" as const } };
    const e = est({ printing: "own", spoolUsd: 20 }, { doc: petg });
    expect(line(e, "print").fullCents).toBe(254);
    expect(line(e, "print").note).toContain("127 g of PETG");
    expect(MATERIAL_DENSITY_G_CM3.PETG).toBe(1.27);
  });
  it("unknown until a filament price, a quote or the model is there; 0 is a price", () => {
    expect(est({ printing: "own" }).unknown).toContain("filament");
    expect(line(est({ printing: "own" }), "print").note).toContain("124 g"); // the weight is known before the price
    expect(est({ printing: "service" }).unknown).toContain("print service");
    for (const volumes of [null, []]) expect(line(est({ printing: "own", spoolUsd: 20 }, { volumes }), "print")).toMatchObject({ fullCents: null, source: "unknown" });
    expect(line(est({ printing: "own", spoolUsd: 0 }), "print").fullCents).toBe(0);
    expect(est({ printing: "own", spoolUsd: 0 }).unknown).not.toContain("filament");
  });
});

describe("shipping and tax", () => {
  it("shipping stays listed and named in the headline until a number is typed; 0 removes it", () => {
    const before = est();
    expect(before.unknown).toEqual(expect.arrayContaining(["shipping", "tax"]));
    expect(headline(before)).toMatch(/^US estimate \$\d+\.\d\d \+ unknown: shipping, tax/);
    const free = est({ shippingUsd: 0 });
    expect(line(free, "shipping")).toMatchObject({ fullCents: 0, remainingCents: 0, source: "yours" });
    expect(free.unknown).not.toContain("shipping");
    expect(headline(free)).toMatch(/\+ unknown: tax/);
    expect(free.fullCents).toBe(before.fullCents);
    const typed = est({ shippingUsd: 4.99, taxUsd: 3.2 });
    expect(typed.fullCents - before.fullCents).toBe(819);
    expect(typed.lines.some((l) => l.key === "shipping") && typed.lines.some((l) => l.key === "tax")).toBe(true);
  });
  it("with every price known the headline names nothing", () => {
    const all = { [WIRES]: 5, screwdriver: 1, "flush-cutters": 1, "wire-stripper": 1, "glue-or-tape": 1, "usb-data-cable": 1, "cable-ties": 1 };
    const e = est({ printing: "service", serviceQuoteUsd: 10, shippingUsd: 0, taxUsd: 0, overrides: { amazon: all } });
    expect(e.unknown).toEqual([]);
    expect(headline(e)).toBe(`US estimate $${((partsCents(doc) + 2100) / 100).toFixed(2)}`);
  });
});

describe("running costs", () => {
  it("Wi-Fi always, the speech server only with speech or voice, never a price, and never in the unknown list", () => {
    const names = (e: CostEstimate) => e.lines.filter((l) => l.group === "recurring").map((l) => l.key);
    expect(names(est())).toEqual(["wifi"]);
    for (const f of ["speech", "voice"] as const) {
      const e = est({}, { doc: designWith(["clock", f]) });
      expect(names(e)).toEqual(["wifi", "speech-server"]);
      expect(line(e, "speech-server")).toMatchObject({ unitCents: null, fullCents: null, note: SPEECH_SERVER_LINE });
      expect(e.unknown.join(" ")).not.toMatch(/wi-fi|speech/i);
    }
  });
});

describe("suppliers and your own prices", () => {
  const overrides = { amazon: { [BOARD]: 11.5 }, aliexpress: { [BOARD]: 7.25, [SCREWS]: 0 } };
  it("each supplier has its own prices, so switching switches the estimate", () => {
    const [amazon, ali] = (["amazon", "aliexpress"] as const).map((supplier) => est({ overrides, supplier }));
    expect(line(amazon, BOARD)).toMatchObject({ unitCents: 1150, fullCents: 1150, source: "yours" });
    expect(line(amazon, SCREWS).source).toBe("catalog");
    expect(line(ali, BOARD)).toMatchObject({ unitCents: 725, source: "yours" });
    expect(line(ali, SCREWS)).toMatchObject({ unitCents: 0, fullCents: 0, source: "yours" });
    expect(amazon.fullCents - ali.fullCents).toBe(425 + 50);
    expect(est({ overrides }).fullCents).toBe(amazon.fullCents); // Amazon until the builder picks
  });
  it("a line with no entry says US reference price; yours names the store, and not a country's: another country does not make it that store's price", () => {
    const e = est({ overrides });
    expect(sourceText(line(e, SCREWS), { costs: {}, region: "IN" })).toBe("US reference price");
    expect(sourceText(line(e, BOARD), { costs: {}, region: "IN" })).toBe("Your price for Amazon");
    expect(sourceText(line(e, BOARD), { costs: { supplier: "aliexpress" }, region: "IN" })).toBe("Your price for AliExpress");
    for (const region of ["US", "IN", "other"] as const) expect(sourceText(line(e, BOARD), { costs: {}, region })).toBe("Your price for Amazon");
    expect(sourceText(line(e, "screwdriver"), {})).toBe("Price unknown");
  });
});

describe("the label", () => {
  it("says it is a US catalogue estimate that nobody has checked against a store", () => {
    expect(PRICE_CHECKED_ON).toBeNull();
    expect(est()).toMatchObject({ currency: "USD", basis: "US catalogue estimate", checkedOn: null });
    expect(basisLine(est(), "US")).toBe("US dollars · US catalogue estimate · prices not yet checked against a store");
  });
  it("shows a date only once the owner sets one", () => {
    const e = computeEstimate({ doc, inventory: [], pieceVolumesMm3: null }, { packSizes: {}, checkedOn: "2027-01-10" });
    expect(e.checkedOn).toBe("2027-01-10");
    expect(basisLine(e, "US")).toBe("US dollars · US catalogue estimate · prices checked on 2027-01-10");
  });
  it("outside the US it keeps the same label, adds the local-price note, and the figures do not move", () => {
    for (const region of ["IN", "GB", "other"] as const) {
      expect(basisLine(est(), region)).toBe("US dollars · US catalogue estimate · prices not yet checked against a store · local price, shipping and import charges not included");
      expect(est({}, { doc: { ...doc, region } }).fullCents).toBe(est().fullCents);
    }
  });
});
