/** Item 8, behaviour 10: parts/bom.csv and parts/COSTS.txt in the build pack. */
import { describe, it, expect } from "vitest";
import { buildPack } from "@/export/buildPack";
import { estimateCost, formatUsd } from "@/cost/estimate";
import { SPEECH_SERVER_LINE } from "@/catalog/features";
import { getPart } from "@/catalog/parts";
import type { OwnedItem } from "@/inventory/types";
import type { ProjectDoc } from "@/model/project";
import { designWith } from "../_kit/docs";
import { FAKE_FIRMWARE, FAKE_PIECES, unpack } from "../_kit/pack";
import { csvCells } from "./csv";
import { owned } from "./items";

const BOARD = "esp32s3-devkitc1";
const pack = async (doc: ProjectDoc, inventory: OwnedItem[] = [], designName = "Desk clock") => {
  const p = await unpack(await buildPack(doc, FAKE_PIECES, FAKE_FIRMWARE, {}, "UTC", undefined, { inventory, designName }));
  const rows = (await p.text("parts/bom.csv")).trimEnd().split("\n").map(csvCells);
  const [head, ...body] = rows;
  const table = body.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]])));
  return { ...p, head, rows, table, costs: await p.text("parts/COSTS.txt"), estimate: estimateCost({ doc, inventory, pieceVolumesMm3: FAKE_PIECES.map((x) => x.volume) }) };
};
const doc = { ...designWith(["clock", "speech"]), costs: { printing: "own", spoolUsd: 20, shippingUsd: 4.99, overrides: { amazon: { [BOARD]: 11.5 } } } } as ProjectDoc;

describe("parts/bom.csv", () => {
  it("keeps the part, quantity, prices, links and role, and adds group, acquired, packs, source, full and remaining", async () => {
    const { head, rows, table, names } = await pack(doc, [owned("screws-m2x8", { qty: 4 })]);
    expect(names).not.toContain("PACK-ERRORS.txt");
    expect(head).toEqual(["Part", "Group", "Qty", "Acquired", "Pack size", "Packs to buy", "Unit price (US)", "Full (US)", "Remaining (US)", "Price source", "Amazon", "AliExpress", "Notes"]);
    for (const r of rows) expect(r, r.join("|")).toHaveLength(head.length);
    expect(table.find((r) => r.Part === getPart("screws-m2x8").name)).toMatchObject({
      Group: "Wires and screws",
      Qty: "10",
      Acquired: "4",
      "Pack size": "1",
      "Packs to buy": "6",
      "Unit price (US)": "0.05",
      "Full (US)": "0.50",
      "Remaining (US)": "0.30",
      "Price source": "US reference price",
    });
    const board = table.find((r) => r.Part === getPart(BOARD).name)!;
    expect(board).toMatchObject({ "Unit price (US)": "11.50", "Price source": "Your price for Amazon" });
    expect(board.Notes).toContain("The brain");
  });
  it("writes unknown for a price nobody gave, never 0", async () => {
    const { table } = await pack(doc);
    for (const part of [getPart("wires-dupont-ff-20").name, "Tax", "Small Phillips screwdriver", "Wi-Fi"]) expect(table.find((r) => r.Part === part), part).toMatchObject({ "Unit price (US)": "unknown", "Full (US)": "unknown", "Remaining (US)": "unknown" });
    expect(table.find((r) => r.Part === "Shipping")).toMatchObject({ "Full (US)": "4.99", "Price source": "Your figure" });
  });
  it("your price for a bag of screws is one bag, and does not pretend to know what it holds", async () => {
    const { table, costs } = await pack({ ...doc, costs: { overrides: { amazon: { "screws-m2x8": 6.99 } } } });
    expect(table.find((r) => r.Part === getPart("screws-m2x8").name)).toMatchObject({ Qty: "10", "Pack size": "10 or more", "Packs to buy": "1", "Unit price (US)": "6.99", "Full (US)": "6.99", "Remaining (US)": "6.99" });
    expect(costs).toContain("full $6.99, remaining $6.99");
  });
  it("its last row holds both totals and names what they leave out; the column above adds up to them", async () => {
    const { table, estimate } = await pack(doc, [owned(BOARD)]);
    const total = table.at(-1)!;
    expect(total).toMatchObject({ Part: "Total", "Full (US)": (estimate.fullCents / 100).toFixed(2), "Remaining (US)": (estimate.remainingCents / 100).toFixed(2) });
    expect(total.Notes).toContain("Not included: tax");
    const adds = (col: string) => table.slice(0, -1).reduce((a, r) => a + (r[col] === "unknown" ? 0 : Math.round(Number(r[col]) * 100)), 0);
    expect(adds("Full (US)")).toBe(estimate.fullCents);
    expect(adds("Remaining (US)")).toBe(estimate.remainingCents);
  });
  it("links the parts to the design's country", async () => {
    const { table } = await pack({ ...doc, region: "GB" });
    expect(table[0].Amazon).toContain("https://www.amazon.co.uk/");
    expect(table[0].AliExpress).toContain("aliexpress.com");
    expect(table.find((r) => r.Part === "Shipping")!.Amazon).toBe("");
  });
});

describe("parts/COSTS.txt", () => {
  it("gives the currency, the region, both totals to the cent, and every unknown by name", async () => {
    const { costs, estimate } = await pack(doc, [owned(BOARD)]);
    expect(costs).toContain("Desk clock");
    expect(costs).toContain("Currency: US dollars (USD)");
    expect(costs).toContain("Buying in: United States");
    expect(costs).toContain("prices not yet checked against a store");
    expect(estimate.fullCents - estimate.remainingCents).toBe(1150);
    expect(costs).toContain(`Full replacement: ${formatUsd(estimate.fullCents)}`);
    expect(costs).toContain(`Remaining: ${formatUsd(estimate.remainingCents)}`);
    const missing = costs.split("\n").find((l) => l.startsWith("Not in these totals:"))!;
    for (const name of estimate.unknown) expect(missing).toContain(name);
    expect(costs).toContain(SPEECH_SERVER_LINE);
    expect(costs).toContain("from solid volume, not sliced");
  });
  it("in India it is still a US catalogue estimate, with the local-price note", async () => {
    const { costs } = await pack({ ...doc, region: "IN" });
    expect(costs).toContain("Buying in: India");
    expect(costs).toContain("US catalogue estimate");
    expect(costs).toContain("local price, shipping and import charges not included");
  });
  it("a price typed before the country changed is not called another store's", async () => {
    const { costs, table } = await pack({ ...doc, region: "IN" });
    expect(costs).toContain("Your price for Amazon.");
    expect(costs).toContain("Prices from: Amazon, where you typed your own");
    expect(costs).not.toContain("Amazon.in");
    expect(table.map((r) => r["Price source"]).join()).not.toContain("Amazon.in");
  });
  it("wires you have or ordered, at no known price, read that way", async () => {
    const { costs } = await pack(doc, [owned("wires-dupont-ff-20")]);
    expect(costs).toContain("price unknown, and you have or ordered it.");
    expect(costs).toMatch(/Not in these totals: .*jumper wires/);
  });
  it("claims nothing about a physical build, and a design name cannot add lines", async () => {
    const { costs } = await pack(doc, [], "My\nRemaining: $0.00");
    expect(costs.toLowerCase()).not.toMatch(/tested|verified|qualified/);
    expect(costs.split("\n").filter((l) => l.startsWith("Remaining:"))).toHaveLength(1);
  });
});
