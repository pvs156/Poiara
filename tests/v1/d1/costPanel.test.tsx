// @vitest-environment jsdom
/** Item 8, behaviours 4 to 10 on screen: the Parts footer, the cost panel and the Export line. */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

vi.mock("@/ui/Viewer", () => ({ Viewer: () => null }));

import { act } from "react";
import { estimateCost, formatUsd } from "@/cost/estimate";
import { getPart } from "@/catalog/parts";
import { SPEECH_SERVER_LINE } from "@/catalog/features";
import { buildPack } from "@/export/buildPack";
import { EMPTY_INVENTORY, type OwnedItem } from "@/inventory/types";
import { useProject } from "@/model/store";
import type { PartId } from "@/model/ids";
import type { ProjectDoc } from "@/model/project";
import { useInventory } from "@/stores/inventory";
import { ExportStep } from "@/ui/steps/Export";
import { PartsStep } from "@/ui/steps/Parts";
import { useModel } from "@/ui/state";
import { designWith } from "../_kit/docs";
import { FAKE_FIRMWARE, FAKE_PIECES, unpack } from "../_kit/pack";
import { change, click, mount, type Mounted } from "../_kit/render";
import { openDesign } from "../_kit/screens";
import { csvCells } from "./csv";
import { owned } from "./items";

const doc = designWith(["clock", "face", "nod"]);
const BOARD = "esp32s3-devkitc1";
let m: Mounted | null = null;
beforeEach(() => useInventory.setState({ data: EMPTY_INVENTORY, writeError: null }));
afterEach(async () => {
  await m?.unmount();
  m = null;
  document.body.innerHTML = "";
});

const show = async (d: ProjectDoc = doc, items: OwnedItem[] = []) => {
  useInventory.setState({ data: { items } });
  openDesign(d, "parts");
  m = await mount(<PartsStep />);
};
const now = () => useProject.getState().project;
const estimate = () => estimateCost({ doc: now(), inventory: useInventory.getState().data.items, pieceVolumesMm3: FAKE_PIECES.map((p) => p.volume) });
const panel = () => document.querySelector(".cost-panel")!;
const head = () => panel().querySelector(".cost-headline")!.textContent;
const foot = () => [...document.querySelectorAll("tfoot tr")].map((r) => r.lastElementChild!.textContent);
/** The input a screen reader would call `name`: by its own aria-label, or its label's text. */
const field = (name: string) => {
  const input = [...panel().querySelectorAll("input")].find((x) => (x.getAttribute("aria-label") ?? x.labels?.[0]?.textContent) === name);
  if (!input) throw new Error(`no field ${name}`);
  return input;
};
const fire = (el: Element, set: () => void, type: string) =>
  act(async () => {
    set();
    el.dispatchEvent(new Event(type, { bubbles: true }));
  });
const type = async (el: HTMLInputElement, text: string) => {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  await act(async () => el.focus());
  await fire(el, () => setter.call(el, text), "input");
};
/** One key at a time, the way a person types. */
const typeKeys = async (el: HTMLInputElement, text: string) => {
  for (let i = 1; i <= text.length; i++) await type(el, text.slice(0, i));
};
const leave = (el: HTMLElement) => act(async () => el.blur());
const pick = (el: HTMLSelectElement, value: string) => fire(el, () => (el.value = value), "change");
const button = (name: string) => [...panel().querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") ?? b.textContent) === name);
const priceOf = (id: PartId) => field(`Your price for ${getPart(id).name}`);
/** Opens a closed group. */
const open = async (title: string) => {
  const group = [...panel().querySelectorAll("details")].find((d) => d.querySelector("h3")!.textContent === title)!;
  await act(async () => {
    group.querySelector("summary")!.click();
    await new Promise((r) => setTimeout(r)); // the toggle event comes a task later
  });
};
const check = (name: string) => click(field(name));

describe("the Parts footer", () => {
  it("shows both totals with cents, each with what it leaves out", async () => {
    await show(doc, [owned(BOARD)]);
    const e = estimate();
    expect(foot()).toEqual([formatUsd(e.fullCents), formatUsd(e.remainingCents)]);
    expect(e.fullCents - e.remainingCents).toBe(1500);
    const rows = [...document.querySelectorAll("tfoot tr")].map((r) => r.textContent);
    expect(rows[0]).toContain("Full replacement");
    expect(rows[1]).toContain("Remaining");
    for (const r of rows) expect(r).toContain("+ unknown: shipping, tax, printing, tools, jumper wires");
    for (const r of document.querySelectorAll("tfoot tr")) expect(r.children).toHaveLength(3);
  });
  it("says why the column above does not add up to it: the wires left out, and your own prices", async () => {
    await show();
    const first = () => document.querySelector("tfoot tr")!.textContent!;
    expect(first()).toContain("Leaves out the $0.10 above for jumper wires");
    expect(first()).not.toContain("your own prices");
    await change(() => useProject.getState().set({ costs: { overrides: { amazon: { [BOARD]: 11.5 } } } }));
    expect(first()).toContain("Uses your own prices");
    expect(first()).toContain("Leaves out the $0.10");
    await change(() => useProject.getState().set({ costs: { overrides: { amazon: { "wires-dupont-ff-20": 6 } } } }));
    expect(first()).toContain("Uses your own prices");
    expect(first()).not.toContain("Leaves out");
  });
  it("follows the parts the builder records", async () => {
    await show();
    const [full, before] = foot();
    await change(() => useInventory.setState({ data: { items: [owned("screws-m2x8", { qty: 4 })] } }));
    expect(foot()).toEqual([full, formatUsd(estimate().remainingCents)]);
    expect(foot()[1]).not.toBe(before);
  });
});

describe("the cost panel", () => {
  it("shows the headline, the label, both totals, grouped subtotals and every unknown by name", async () => {
    await show();
    const text = panel().textContent!;
    const e = estimate();
    expect(head()).toBe(`US estimate ${formatUsd(e.remainingCents)} + unknown: shipping, tax, printing, tools, jumper wires`);
    expect(text).toContain("US dollars · US catalogue estimate · prices not yet checked against a store");
    for (const g of ["Electronics", "Wires and screws", "Tools and supplies", "Printing", "Shipping and tax", "Running costs"]) expect([...panel().querySelectorAll("h3")].map((h) => h.textContent)).toContain(g);
    for (const name of e.unknown) expect(panel().querySelector(".cost-unknown")!.textContent).toContain(name);
    expect(text).toContain("Full $0.50 · Remaining $0.50 + 1 unknown"); // wires and screws
    expect(text).not.toMatch(/\b(tested|verified|qualified)\b/i);
  });
  it("shipping: unknown until a number is typed; 0 takes it off the headline; emptied, it is unknown again", async () => {
    await show();
    const total = foot()[0];
    await type(field("Shipping"), "0");
    expect(head()).toContain("+ unknown: tax");
    expect(foot()[0]).toBe(total);
    expect(now().costs).toEqual({ shippingUsd: 0 });
    await type(field("Shipping"), "4.99");
    expect(estimate().lines.find((l) => l.key === "shipping")!.fullCents).toBe(499);
    await type(field("Shipping"), "");
    expect(head()).toContain("+ unknown: shipping, tax");
    expect(now().costs).toBeUndefined();
  });
  it("an amount that is not a price is refused with a reason, and the last good one stays", async () => {
    await show({ ...doc, costs: { shippingUsd: 3 } });
    const input = field("Shipping");
    expect(input.value).toBe("3.00");
    await type(input, "-2");
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(document.getElementById(input.getAttribute("aria-describedby")!)!.textContent).toContain("like 4.99");
    expect(now().costs).toEqual({ shippingUsd: 3 });
  });
  it("typed key by key, a refused amount leaves nothing behind: not the digits before the mistake, not after a reload", async () => {
    await show();
    const before = head();
    const input = field("Shipping");
    await typeKeys(input, "12abc");
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(panel().textContent).toContain("It was not saved");
    expect(now().costs).toBeUndefined();
    expect(head()).toBe(before);
    await leave(input);
    expect(input.value).toBe("12abc"); // still there to correct
    expect(now().costs).toBeUndefined();
    // corrected, it is saved
    await type(input, "12");
    expect(now().costs).toEqual({ shippingUsd: 12 });
    // over a saved amount, a mistake puts that amount back
    await leave(input);
    await typeKeys(input, "4.5.0");
    await leave(input);
    expect(now().costs).toEqual({ shippingUsd: 12 });
    expect(input.getAttribute("aria-invalid")).toBe("true");
  });
  it("1,299 typed key by key is 1299, and it does not complain half way", async () => {
    await show();
    const input = field("Shipping");
    for (const part of ["1", "1,", "1,2", "1,29"]) {
      await type(input, part);
      expect(input.getAttribute("aria-invalid"), part).toBe("false");
    }
    expect(now().costs).toBeUndefined(); // unfinished: nothing is saved yet
    await type(input, "1,299");
    expect(now().costs).toEqual({ shippingUsd: 1299 });
    await leave(input);
    expect(input.value).toBe("1299.00");
    // left unfinished, it says so
    await typeKeys(input, "1,5");
    await leave(input);
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(now().costs).toEqual({ shippingUsd: 1299 });
  });
  it("Reset also clears a refused text and its message", async () => {
    await show({ ...doc, costs: { overrides: { amazon: { [BOARD]: 11.5 } } } });
    await open("Electronics");
    await typeKeys(priceOf(BOARD), "abc");
    await leave(priceOf(BOARD));
    expect(panel().querySelector('[role="alert"]')).not.toBeNull();
    await click(button(`Reset ${getPart(BOARD).name} to catalogue`));
    expect(priceOf(BOARD).value).toBe("");
    expect(panel().querySelector('[role="alert"]')).toBeNull();
    // and a mistake after the reset does not bring the old price back
    await typeKeys(priceOf(BOARD), "9x");
    expect(now().costs).toBeUndefined();
  });
  it("part names are not repeated under the table until their group is opened", async () => {
    await show();
    const count = () => [...document.querySelectorAll("a, strong")].filter((x) => x.textContent === getPart(BOARD).name).length;
    expect(count()).toBe(1);
    await open("Electronics");
    expect(count()).toBe(2);
    await open("Electronics"); // and closed again
    expect(count()).toBe(1);
  });
  it("your own price for a part, and back to the catalogue", async () => {
    await show();
    await open("Electronics");
    expect(priceOf(BOARD).value).toBe("");
    expect(priceOf(BOARD).placeholder).toBe("15.00");
    await type(priceOf(BOARD), "11.5");
    expect(now().costs).toEqual({ overrides: { amazon: { [BOARD]: 11.5 } } });
    expect(panel().textContent).toContain("Your price for Amazon");
    expect(foot()[0]).toBe(formatUsd(estimate().fullCents));
    await click(button(`Reset ${getPart(BOARD).name} to catalogue`));
    expect(now().costs).toBeUndefined();
    expect(priceOf(BOARD).value).toBe("");
    expect(document.activeElement).toBe(priceOf(BOARD)); // the button is gone; the keyboard is not lost
  });
  it("screws ask for the price of a bag and count one; wires ask for the price of a pack", async () => {
    await show(doc, [owned("screws-m2x8", { qty: 4 })]);
    await open("Wires and screws");
    const bag = field(`Your price for a full bag of ${getPart("screws-m2x8").name}`);
    const pack = field(`Your price for a full pack of ${getPart("wires-dupont-ff-20").name}`);
    expect([bag.placeholder, pack.placeholder]).toEqual(["", ""]); // no price per screw, or per wire, where a bag's goes
    expect(panel().textContent).toContain("Need 1 · Have or ordered 0 · To buy 1");
    expect(pack.closest("li")!.textContent).toContain("Price unknown");
    expect(pack.closest("li")!.textContent).not.toContain("$0.00");
    const without = estimate().fullCents - 50;
    await typeKeys(bag, "6.99");
    expect(panel().textContent).toContain("Need 10 · Have or ordered 4 · Bags to buy 1");
    expect(panel().textContent).toContain("$6.99 · Your price for Amazon");
    expect(foot()[0]).toBe(formatUsd(without + 699));
    await typeKeys(pack, "5.49");
    expect(foot()[0]).toBe(formatUsd(without + 699 + 549));
    expect(head()).not.toContain("jumper wires");
  });
  it("after a change of country, the price you typed is still yours and is not called that country's", async () => {
    await show({ ...doc, costs: { overrides: { amazon: { [BOARD]: 11.5 } } } });
    await open("Electronics");
    await change(() => useProject.getState().set({ region: "IN" }));
    expect(panel().textContent).toContain("$11.50 · Your price for Amazon");
    expect(panel().textContent).not.toContain("Your price for Amazon.in");
  });
  it("switching supplier switches to that supplier's prices", async () => {
    await show({ ...doc, region: "IN", costs: { overrides: { amazon: { [BOARD]: 12 }, aliexpress: { [BOARD]: 7 } } } });
    await open("Electronics");
    const select = panel().querySelector("select")!;
    expect([...select.options].map((o) => o.textContent)).toEqual(["Amazon.in", "AliExpress"]);
    expect(priceOf(BOARD).value).toBe("12.00");
    const before = estimate().fullCents;
    await pick(select, "aliexpress");
    expect(priceOf(BOARD).value).toBe("7.00");
    expect(estimate().fullCents).toBe(before - 500);
    expect(foot()[0]).toBe(formatUsd(before - 500));
    expect(panel().textContent).toContain("Your price for AliExpress");
    expect(panel().textContent).toContain("US reference price");
  });
  it("I have this, on a tool, takes it off what is still unknown", async () => {
    await show();
    for (const name of ["Small Phillips screwdriver", "Flush cutters or pliers", "Wire stripper", "Hot glue or double-sided tape", "USB-C data cable", "Small cable ties"]) await check(`I have this: ${name}`);
    expect(head()).toMatch(/unknown: shipping, tax, printing, jumper wires$/);
    expect(now().costs!.haveExtras).toHaveLength(6);
    await check("I have this: USB-C data cable");
    expect(head()).toMatch(/printing, tools, jumper wires$/);
  });
  it("printing: my printer asks for the filament price, a service for its quote", async () => {
    await show();
    await check("My printer");
    expect(panel().textContent).toContain("from solid volume, not sliced");
    expect(head()).toContain("filament");
    await type(field("Filament price for 1 kg"), "20");
    expect(head()).not.toContain("filament");
    expect(estimate().lines.find((l) => l.key === "print")!.source).toBe("yours");
    await check("Print service");
    expect(head()).toContain("print service");
    await type(field("The service's quote"), "35");
    expect(estimate().lines.find((l) => l.key === "print")!.fullCents).toBe(3500);
    await check("Not decided");
    expect(head()).toContain("printing");
    expect(now().costs).toEqual({ printing: "undecided", spoolUsd: 20, serviceQuoteUsd: 35 }); // both figures are kept
  });
  it("while the model is being rebuilt the filament is unknown, not the old model's", async () => {
    await show({ ...doc, costs: { printing: "own", spoolUsd: 20 } });
    expect(head()).not.toContain("filament");
    await change(() => useModel.getState().set({ status: "building" }));
    expect(head()).toContain("filament");
    expect(panel().textContent).toContain("once the 3D model is built");
  });
  it("in India the label stays and the local-price note is added", async () => {
    await show({ ...doc, region: "IN" });
    expect(panel().textContent).toContain("US catalogue estimate");
    expect(panel().textContent).toContain("local price, shipping and import charges not included");
  });
  it("running costs: Wi-Fi always, the speech server with speech", async () => {
    await show();
    const running = () => panel().querySelector(".cost-running")!.textContent!;
    expect(running()).toContain("Wi-Fi");
    expect(running()).not.toContain(SPEECH_SERVER_LINE);
    await change(() => openDesign(designWith(["clock", "speech"]), "parts") && undefined);
    expect(running()).toContain(SPEECH_SERVER_LINE);
  });
  it("a design with no parts has nothing to price", async () => {
    await show({ ...doc, parts: [], pins: [], features: [] });
    expect(panel().textContent).toContain("nothing to price");
    expect(foot()).toEqual(["$0.00", "$0.00"]);
  });
  it("adds no second table: the parts table is the only one on the tab", async () => {
    await show();
    expect(document.querySelectorAll("table")).toHaveLength(1);
  });
});

describe("one estimate on every surface", () => {
  it("the Parts tab, the Export line, bom.csv and COSTS.txt agree to the cent", async () => {
    const costs = { printing: "own", spoolUsd: 21.37, shippingUsd: 4.99, taxUsd: 3.33, haveExtras: ["screwdriver"], overrides: { amazon: { [BOARD]: 11.49, screwdriver: 6.15, "screws-m2x8": 6.99, "wires-dupont-ff-20": 5.49 } } } as const;
    const items = [owned("screws-m2x8", { qty: 3 }), owned("servo-sg90")];
    await show({ ...doc, costs: costs as unknown as ProjectDoc["costs"] }, items);
    const [full, remaining] = foot();
    expect(full).not.toBe(remaining);
    expect(head()).toContain(`US estimate ${remaining}`);
    await m!.rerender(<ExportStep blockers={[]} onGo={() => {}} onStartGuide={() => {}} />);
    const line = document.querySelectorAll(".pack-list li")[1].textContent!;
    expect(line).toContain(`Remaining: US estimate ${remaining}`);
    expect(line).toContain(`Full replacement: ${full}`);
    expect(line).not.toContain("about $");

    const zip = await unpack(await buildPack(now(), FAKE_PIECES, FAKE_FIRMWARE, {}, "UTC", undefined, { inventory: items }));
    const total = csvCells((await zip.text("parts/bom.csv")).trimEnd().split("\n").at(-1)!);
    expect([`$${total[7]}`, `$${total[8]}`]).toEqual([full, remaining]);
    const txt = await zip.text("parts/COSTS.txt");
    expect(txt).toContain(`Full replacement: ${full}`);
    expect(txt).toContain(`Remaining: ${remaining}`);
  });
});
