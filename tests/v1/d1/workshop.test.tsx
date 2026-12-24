// @vitest-environment jsdom
/** Item 5, behaviour 5: "Parts I have" in Workshop. */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act } from "react";
import { WorkshopParts } from "@/ui/inventory/WorkshopParts";
import { WorkshopDialog, openWorkshop } from "@/ui/ext/Workshop";
import { useInventory } from "@/stores/inventory";
import { EMPTY_INVENTORY, MAX_OWNED_ITEMS, OwnedItemSchema } from "@/inventory/types";
import { change, click, mount, type Mounted } from "../_kit/render";
import { owned } from "./items";

let m: Mounted | null = null;
beforeEach(() => useInventory.setState({ data: EMPTY_INVENTORY, writeError: null }));
afterEach(async () => {
  await m?.unmount();
  m = null;
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

const items = () => useInventory.getState().data.items;
const text = () => document.body.textContent ?? "";
const button = (name: string | RegExp) => [...document.querySelectorAll("button")].find((b) => (typeof name === "string" ? b.textContent?.trim() === name : name.test(b.getAttribute("aria-label") ?? b.textContent ?? "")));
const field = <T extends HTMLElement>(label: string) => {
  const l = [...document.querySelectorAll("label")].find((x) => x.textContent?.trim().startsWith(label));
  if (!l) throw new Error(`no field "${label}"`);
  return (l.control ?? document.getElementById(l.htmlFor)) as unknown as T;
};
/** Sets a control the way a person does, so React sees the change. */
async function fill(label: string, value: string) {
  const el = field<HTMLInputElement | HTMLSelectElement>(label);
  const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, value);
    el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
  });
}

describe("Parts I have", () => {
  it("empty: says what it is for, where it is saved, and that nothing is reserved", async () => {
    m = await mount(<WorkshopParts />);
    expect(text()).toContain("Parts I have");
    expect(text()).toContain("Saved in this browser only");
    expect(text()).toContain("Quantities are not reserved between designs");
    expect(text()).toContain("Nothing here yet");
    expect(document.querySelectorAll(".inv-item")).toHaveLength(0);
  });
  it("adds a part: its questions start at Not sure and the tick starts off", async () => {
    m = await mount(<WorkshopParts />);
    await click(button("Add a part"));
    await fill("Part", "esp32s3-waveshare");
    expect(field<HTMLSelectElement>("Model").value).toBe("not-sure");
    expect(field<HTMLInputElement>("I checked this against the part in my hand").checked).toBe(false);
    expect(text()).toContain("from datasheets");
    await fill("Model", "n8r8-m");
    await fill("How many", "2");
    await fill("Note", "in the drawer");
    await click(field("I checked this against the part in my hand"));
    await click(button("Save"));
    expect(items()).toHaveLength(1);
    expect(items()[0]).toMatchObject({ partId: "esp32s3-waveshare", variant: { model: "n8r8-m" }, qty: 2, checked: true, note: "in the drawer" });
    const row = document.querySelector(".inv-item")!.textContent!;
    expect(row).toContain("ESP32-S3-DEV-KIT-N8R8-M board");
    expect(row).toContain("Checked by you");
        expect(row).toContain("in the drawer");
  });
  it("says why an answer does not fit as soon as it is chosen", async () => {
    m = await mount(<WorkshopParts />);
    await click(button("Add a part"));
    await fill("Part", "esp32s3-waveshare");
    await fill("Model", "no-m");
    expect(text()).toContain("Does not fit");
    expect(text()).toContain("have to be soldered");
  });
  it("another part starts over: no answers and no tick are carried across", async () => {
    m = await mount(<WorkshopParts />);
    await click(button("Add a part"));
    await fill("Part", "esp32s3-waveshare");
    await click(field("I checked this against the part in my hand"));
    await fill("Part", "ips-2.4-ili9341");
    expect(field<HTMLInputElement>("I checked this against the part in my hand").checked).toBe(false);
    expect(field<HTMLSelectElement>("Cable").value).toBe("not-sure");
  });
  it("a quantity that is not a whole number of 1 or more is refused with a message, and nothing is saved", async () => {
    m = await mount(<WorkshopParts />);
    await click(button("Add a part"));
    for (const bad of ["", "0", "-2", "1.5"]) {
      await fill("How many", bad);
      await click(button("Save"));
      expect(document.querySelector('[role="alert"]')?.textContent, bad).toContain("whole number");
    }
    expect(items()).toHaveLength(0);
    await fill("How many", "3");
    expect(document.querySelector('[role="alert"]')).toBeNull();
    await click(button("Save"));
    expect(items()[0].qty).toBe(3);
  });
  it("only offers parts that new designs use", async () => {
    m = await mount(<WorkshopParts />);
    await click(button("Add a part"));
    const options = [...field<HTMLSelectElement>("Part").options].map((o) => o.value);
    expect(options).toContain("ips-2.4-ili9341");
    expect(options).not.toContain("oled-1.3-sh1106");
    expect(options).not.toContain("ips-2.4-st7789");
  });
  it("edits a part in place; Cancel changes nothing", async () => {
    useInventory.getState().setData({ items: [owned("servo-sg90", { id: "s", qty: 1, checked: false }), owned("power-hub", { id: "h" })] });
    m = await mount(<WorkshopParts />);
    expect(document.querySelector(".inv-item")!.textContent).toContain("Not checked");
    await click(button(/^Edit your SG90/));
    await fill("How many", "4");
    await click(button("Cancel"));
    expect(items()[0].qty).toBe(1);
    await click(button(/^Edit your SG90/));
    await fill("How many", "4");
    await click(field("I checked this against the part in my hand"));
    await click(button("Save"));
    expect(items().map((i) => [i.id, i.qty, i.checked])).toEqual([
      ["s", 4, true],
      ["h", 1, true],
    ]);
  });
  it("deletes a part after asking", async () => {
    useInventory.getState().setData({ items: [owned("servo-sg90", { id: "s" })] });
    m = await mount(<WorkshopParts />);
    const ask = vi.fn(() => false);
    vi.stubGlobal("confirm", ask);
    await click(button(/^Delete your SG90/));
    expect(items()).toHaveLength(1);
    ask.mockReturnValue(true);
    await click(button(/^Delete your SG90/));
    expect(items()).toHaveLength(0);
    expect(text()).toContain("Nothing here yet");
    vi.unstubAllGlobals();
  });
  it("a part deleted in another tab while its form is open here: back to the list, and nothing is saved under it", async () => {
    useInventory.getState().setData({ items: [owned("servo-sg90", { id: "s" })] });
    m = await mount(<WorkshopParts />);
    await click(button(/^Edit your SG90/));
    expect(button("Save")).toBeTruthy();
    await change(() => useInventory.setState({ data: EMPTY_INVENTORY }));
    expect(button("Save")).toBeUndefined();
    expect(text()).toContain("Nothing here yet");
  });
  it("a checked part whose variant does not fit says so in its row", async () => {
    useInventory.getState().setData({ items: [owned("esp32s3-devkitc1", { variant: { memory: "N8R2", usb: "usb-c-two" } })] });
    m = await mount(<WorkshopParts />);
    const row = document.querySelector(".inv-item")!.textContent!;
    expect(row).toContain("Checked by you");
    expect(row).toContain("Does not fit");
    expect(row).toContain("N8R2");
  });
  it("when the browser cannot save, it says so instead of Saved in this browser", async () => {
    m = await mount(<WorkshopParts />);
    await change(() => useInventory.setState({ writeError: "Couldn't save this in your browser." }));
    expect(document.querySelector('[role="alert"]')?.textContent).toContain("Couldn't save");
    expect(text()).not.toContain("Saved in this browser only");
  });
  it("never says a part is tested, verified or qualified", async () => {
    useInventory.getState().setData({ items: [owned("esp32s3-devkitc1")] });
    m = await mount(<WorkshopParts />);
    expect(text()).not.toMatch(/\b(tested|verified|qualified)\b/i);
    await click(button(/^Edit your/));
    expect(text()).not.toMatch(/\b(tested|verified|qualified)\b/i);
  });
});

describe("opened for something", () => {
  it('"parts:<part>" opens the form for that part, not checked', async () => {
    m = await mount(<WorkshopDialog />);
    await change(() => openWorkshop("parts:servo-sg90"));
    expect(field<HTMLSelectElement>("Part").value).toBe("servo-sg90");
    expect(field<HTMLInputElement>("I checked this against the part in my hand").checked).toBe(false);
  });
  it("a part of an older bot can still be recorded from that bot's own list, and its row is kept", async () => {
    m = await mount(<WorkshopDialog />);
    await change(() => openWorkshop("parts:ips-2.4-st7789"));
    expect(field<HTMLSelectElement>("Part").value).toBe("ips-2.4-st7789");
    await click(button("Save"));
    expect(items().map((i) => i.partId)).toEqual(["ips-2.4-st7789"]);
    expect(OwnedItemSchema.safeParse(items()[0]).success).toBe(true);
  });
  it('"parts:edit:<id>" opens that part for editing', async () => {
    useInventory.getState().setData({ items: [owned("servo-sg90", { id: "s", qty: 7 })] });
    m = await mount(<WorkshopDialog />);
    await change(() => openWorkshop("parts:edit:s"));
    expect(field<HTMLInputElement>("How many").value).toBe("7");
  });
  it("a full list never says Saved: I have this shows why there is no form, and deleting one makes room", async () => {
    useInventory.getState().setData({ items: Array.from({ length: MAX_OWNED_ITEMS }, (_, i) => owned("servo-sg90", { id: `s-${i}` })) });
    m = await mount(<WorkshopDialog />);
    await change(() => openWorkshop("parts:esp32s3-devkitc1"));
    expect(button("Save")).toBeUndefined();
    const full = document.querySelector('[role="alert"]')!;
    expect(full.textContent).toContain("The list is full");
    // above the list, where it is seen
    expect(full.compareDocumentPosition(document.querySelector(".inv-list")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(text()).not.toContain("Saved:");
    await change(() => useInventory.setState((s) => ({ data: { items: s.data.items.slice(1) } })));
    expect(document.querySelector('[role="alert"]')).toBeNull();
    expect(button("Save")).toBeTruthy(); // the form that was asked for
  });
  it("another section's request, an unknown part or a part that is gone just shows the list", async () => {
    for (const request of ["printer:x", "parts:warp-core", "parts:oled-1.3-sh1106", "parts:edit:gone", "parts", null]) {
      m = await mount(<WorkshopDialog />);
      await change(() => openWorkshop(request));
      expect(button("Add a part"), String(request)).toBeTruthy();
      expect(button("Save"), String(request)).toBeUndefined();
      await click(document.querySelector('button[aria-label="Close"]'));
      await m.unmount();
      m = null;
    }
  });
});
