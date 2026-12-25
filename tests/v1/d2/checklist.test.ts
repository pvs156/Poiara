// @vitest-environment jsdom
/** Item 11, scope 7: the printable shopping checklist, on its own and in the build pack. */
import { describe, it, expect } from "vitest";
import { shoppingChecklistHtml, checklistName } from "@/sourcing/checklist";
import { partSpec } from "@/catalog/partSpecs";
import { getPart } from "@/catalog/parts";
import { buildRevisionOf } from "@/model/v1/revision";
import { markOrdered, saveChecks, setReceived } from "@/sourcing/status";
import { buildPack } from "@/export/buildPack";
import { previewSubstitute } from "@/substitution/preview";
import { olderWith as designWith } from "../_kit/docs";
import { FAKE_FIRMWARE, FAKE_PIECES, unpack } from "../_kit/pack";

const NOW = "2026-12-21T10:00:00.000Z";
const doc = { ...designWith(["clock", "face", "nod"]), region: "GB" as const };
const html = (d: typeof doc = doc, name = "Desk clock") => shoppingChecklistHtml({ doc: d, designName: name, createdAt: NOW, timeZone: "Europe/London", inventory: [] });
const page = (s: string) => new DOMParser().parseFromString(s, "text/html");
const row = (p: Document, id: string) => p.querySelector(`[data-part="${id}"]`)!;

describe("the shopping checklist", () => {
  it("has one section per part, with a checkbox, the quantity, the spec, the drawing, the soldering note and the status", () => {
    const p = page(html());
    expect([...p.querySelectorAll("[data-part]")].map((e) => e.getAttribute("data-part"))).toEqual(doc.parts.map((l) => l.partId));
    for (const l of doc.parts) {
      const r = row(p, l.partId);
      expect(r.querySelector("h2 input[type=checkbox]"), l.partId).not.toBeNull();
      expect(r.textContent, l.partId).toContain(getPart(l.partId).name);
      expect(r.textContent, l.partId).toContain(`Need ${l.qty}`);
      for (const b of [...partSpec(l.partId)!.mustMatch, ...partSpec(l.partId)!.rejectIf, ...partSpec(l.partId)!.checks.map((c) => c.text)]) expect(r.textContent, l.partId).toContain(b);
      expect(r.querySelector("svg"), l.partId).not.toBeNull();
      expect(r.textContent, l.partId).toMatch(/solder/i);
      expect(r.textContent, l.partId).toContain("Not ordered");
    }
  });
  it("names the board's USB connector, and the screen's driver and size", () => {
    const p = page(html());
    expect(row(p, "esp32s3-devkitc1").textContent).toMatch(/USB-C, two ports/);
    expect(row(p, "ips-2.4-st7789").textContent).toMatch(/ST7789/);
    expect(row(p, "ips-2.4-st7789").textContent).toMatch(/2\.4 inch/);
  });
  it("says how many jumper wires the design uses, to buy and to count when they arrive", () => {
    const wires = (d: typeof doc) => row(page(html(d)), "wires-dupont-ff-20");
    const n = doc.pins.length;
    expect(n).toBeGreaterThan(10);
    expect(wires(doc).querySelector(".line")!.textContent).toContain(`Need 1 pack, at least ${n} wires`);
    expect(wires(doc).textContent).toContain(`Quantity: one wire for every connection of the parts without a cable of their own, at least ${n} in all`);
    expect(wires(doc).querySelector(".checks")!.textContent).toContain(`There is a wire for every connection of the parts without a cable of their own, at least ${n} in all`);
    const small = { ...designWith(["clock"]), region: "GB" as const };
    expect(small.pins.length).toBeLessThan(n);
    expect(wires(small).textContent).toContain(`at least ${small.pins.length} wires`);
    // only the wires are sold by the pack
    expect(row(page(html()), "screws-m2x8").querySelector(".line")!.textContent).toContain("Need 10 ·");
  });
  it("a pack with too few wires is named with the number when it does not match", () => {
    const sourcing = saveChecks(setReceived(undefined, "wires-dupont-ff-20", 1, NOW), "wires-dupont-ff-20", { count: false }, NOW);
    const p = page(html({ ...doc, sourcing } as typeof doc));
    expect(row(p, "wires-dupont-ff-20").querySelector("[data-failed]")!.textContent).toContain(`at least ${doc.pins.length} in all`);
  });
  it("carries the design's name, the date and the build revision; another design has another revision", () => {
    const text = page(html()).body.textContent!;
    expect(text).toContain("Desk clock");
    expect(text).toContain("21 December 2026");
    expect(text).toContain(buildRevisionOf(doc));
    const other = { ...designWith(["clock", "face"]), region: "GB" as const };
    expect(buildRevisionOf(other)).not.toBe(buildRevisionOf(doc));
    expect(page(html(other)).body.textContent).toContain(buildRevisionOf(other));
    expect(page(html(other)).body.textContent).not.toContain(buildRevisionOf(doc));
  });
  it("shows each part's status, ticks what is bought, and names what failed", () => {
    let sourcing = markOrdered(doc, "screws-m2x8", 10, NOW).sourcing;
    sourcing = saveChecks(setReceived(sourcing, "ips-2.4-st7789", 1, NOW), "ips-2.4-st7789", { driver: false }, NOW);
    const p = page(html({ ...doc, sourcing } as typeof doc));
    expect(row(p, "screws-m2x8").textContent).toContain("Ordered (10)");
    expect(row(p, "screws-m2x8").querySelector("h2 input")!.hasAttribute("checked")).toBe(true);
    expect(row(p, "ips-2.4-st7789").textContent).toContain("Does not match");
    expect(row(p, "ips-2.4-st7789").querySelector("[data-failed]")!.textContent).toContain("ST7789");
    expect(row(p, "ips-2.4-st7789").querySelector("h2 input")!.hasAttribute("checked")).toBe(false);
  });
  it("lists what was bought and is no longer in the design", () => {
    const sourcing = markOrdered(doc, "mic-inmp441", 1, NOW).sourcing;
    const p = page(html({ ...doc, sourcing } as typeof doc));
    expect(p.querySelector("[data-changes]")!.textContent).toMatch(/INMP441.*No longer in this design/);
    expect(page(html()).querySelector("[data-changes]")).toBeNull();
  });
  it("links to the buyer's own store and says the links are searches", () => {
    const p = page(html());
    expect(row(p, "servo-sg90").querySelector("a")!.getAttribute("href")).toMatch(/^https:\/\/www\.amazon\.co\.uk\//);
    expect(row(p, "servo-sg90").textContent).toContain("not an approved listing");
  });
  it("is one self-contained page: nothing loads from elsewhere, and a design's name cannot inject markup", () => {
    const s = html(doc, '<script>alert(1)</script>"Bot" & co');
    const p = page(s);
    expect(p.querySelectorAll("script, link, img, iframe")).toHaveLength(0);
    expect(p.querySelector("h1")!.textContent).toContain('<script>alert(1)</script>"Bot" & co');
    expect(s).toMatch(/@media print/);
  });
  it("an unknown time zone or a bad date does not stop it", () => {
    expect(shoppingChecklistHtml({ doc, designName: "x", createdAt: NOW, timeZone: "Not/AZone", inventory: [] })).toContain("21 December 2026");
    expect(shoppingChecklistHtml({ doc, designName: "x", createdAt: "nonsense", inventory: [] })).toContain("</html>");
  });
  it("claims nothing about a physical test", () => {
    const sourcing = saveChecks(setReceived(undefined, "servo-sg90", 1, NOW), "servo-sg90", Object.fromEntries(partSpec("servo-sg90")!.checks.map((c) => [c.id, true])), NOW);
    const text = page(html({ ...doc, sourcing } as typeof doc)).body.textContent!;
    expect(text).toContain("Checked by you");
    expect(text).not.toMatch(/\b(tested|verified|qualified)\b/i);
  });
  it("has a file name that says which bot it is for", () => {
    expect(checklistName("Desk clock!")).toBe("desk-clock-shopping-checklist.html");
    expect(checklistName("时钟")).toBe("poiara-shopping-checklist.html");
  });
});

describe("in the build pack", () => {
  it("parts/shopping-checklist.html is there, for this design, with no pack errors", async () => {
    const pack = await unpack(await buildPack(doc, FAKE_PIECES, FAKE_FIRMWARE, {}, "Europe/London", "experimental", { designName: "Desk clock", createdAt: NOW }));
    expect(pack.names).not.toContain("PACK-ERRORS.txt");
    const text = await pack.text("parts/shopping-checklist.html");
    expect(text).toBe(html());
    expect(JSON.parse(await pack.text("MANIFEST.json")).buildRevision).toBe(buildRevisionOf(doc));
    expect(text).toContain(buildRevisionOf(doc));
  });
  it("a part chosen in place of another says so, with the label it was offered under", () => {
    const doc = designWith(["clock", "face"]);
    const swapped = previewSubstitute(doc, "ips-2.4-st7789").nextDoc;
    const text = shoppingChecklistHtml({ doc: swapped, designName: "Swapped", createdAt: "2026-12-21T10:00:00.000Z", inventory: [] });
    const section = text.split("<section").find((x) => x.includes('data-part="ips-1.69-st7789"'))!;
    expect(section).toContain("Chosen in place of the 2.4-inch screen. Alternative screen. Not built and tested.");
    expect(text).not.toContain('data-part="ips-2.4-st7789"');
    expect(shoppingChecklistHtml({ doc, designName: "Plain", createdAt: "2026-12-21T10:00:00.000Z", inventory: [] })).not.toContain("Chosen in place of");
  });
});
