// @vitest-environment jsdom
/** Item 11, scope 2: the outline drawings, made from the catalogue's nominal sizes. */
import { describe, it, expect } from "vitest";
import { PARTS, getPart } from "@/catalog/parts";
import { DRAWING_CAPTION, partDrawing } from "@/sourcing/drawing";

const parse = (svg: string) => {
  const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
  expect(doc.querySelector("parsererror")).toBeNull();
  return doc.documentElement;
};
const words = (el: Element) => [...el.querySelectorAll("text")].map((t) => t.textContent ?? "");

describe("part drawings", () => {
  it.each(PARTS.map((p) => p.id))("%s has a well-formed drawing with a text alternative and the caption", (id) => {
    const el = parse(partDrawing(id));
    expect(el.tagName).toBe("svg");
    expect(el.getAttribute("role")).toBe("img");
    expect(el.getAttribute("aria-label")).toMatch(/^Drawing: /);
    expect(words(el)).toContain(DRAWING_CAPTION);
    expect(DRAWING_CAPTION).toBe("Drawing from nominal sizes, not a photo");
    expect(el.querySelector("script, image, foreignObject, title")).toBeNull();
  });
  it("shows the catalogue's own size on every part that has one, and says so when there is none", () => {
    for (const p of PARTS) {
      const text = words(parse(partDrawing(p.id))).join(" | ");
      if (p.size[0] > 0) expect(text, p.id).toContain(`${p.size[0]}`);
      else expect(text, p.id).toContain("not to scale");
    }
  });
  it("the board shows two USB-C ports on one end and a header row along each long edge", () => {
    const el = parse(partDrawing("esp32s3-devkitc1"));
    const ports = [...el.querySelectorAll('[data-mark="usb-c"]')];
    expect(ports).toHaveLength(2);
    expect(new Set(ports.map((p) => p.getAttribute("x"))).size).toBe(1);
    expect(el.querySelectorAll('[data-mark="header-row"]')).toHaveLength(2);
    expect(words(el).join(" ")).toMatch(/USB-C/);
  });
  it("the 2.4-inch screen shows its eight pin labels in one column, left of the glass", () => {
    const el = parse(partDrawing("ips-2.4-st7789"));
    const pins = [...el.querySelectorAll('[data-mark="pin"]')];
    expect(pins).toHaveLength(8);
    const glass = Number(el.querySelector('[data-mark="glass"]')!.getAttribute("x"));
    for (const p of pins) expect(Number(p.getAttribute("x"))).toBeLessThan(glass);
    expect(words(el)).toEqual(expect.arrayContaining(getPart("ips-2.4-st7789").pins.map((p) => p.name)));
  });
  it("everything drawn stays inside the picture", () => {
    for (const p of PARTS) {
      const el = parse(partDrawing(p.id));
      const [, , w, h] = el.getAttribute("viewBox")!.split(" ").map(Number);
      for (const r of el.querySelectorAll("rect")) {
        const [x, y, rw, rh] = ["x", "y", "width", "height"].map((a) => Number(r.getAttribute(a)));
        expect(x >= 0 && y >= 0 && x + rw <= w && y + rh <= h, `${p.id}: ${r.outerHTML}`).toBe(true);
      }
      for (const t of el.querySelectorAll("text")) expect(Number(t.getAttribute("y")), p.id).toBeLessThanOrEqual(h);
    }
  });
});
