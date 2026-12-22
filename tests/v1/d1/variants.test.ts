/** Item 5, behaviour 2: the questions that decide whether an owned part fits. */
import { describe, it, expect } from "vitest";
import { PARTS } from "@/catalog/parts";
import { NOT_SURE, VARIANT_SOURCE, checkLine, variantQuestions } from "@/catalog/variants";

const approved = PARTS.filter((p) => p.approved).map((p) => p.id);
const fitOf = (partId: (typeof approved)[number], question: string, choice: string) =>
  variantQuestions(partId)
    .find((q) => q.id === question)
    ?.choices.find((c) => c.id === choice)?.fit;

describe("the variant questions", () => {
  it("the board asks for its memory variant and its USB connector", () => {
    expect(variantQuestions("esp32s3-devkitc1").map((q) => q.id)).toEqual(["memory", "usb"]);
  });
  it("board memory: N8R8 and N16R8 fit, N8R2 and N8 do not", () => {
    expect(fitOf("esp32s3-devkitc1", "memory", "N8R8")).toBe("fits");
    expect(fitOf("esp32s3-devkitc1", "memory", "N16R8")).toBe("fits");
    expect(fitOf("esp32s3-devkitc1", "memory", "N8R2")).toBe("does-not-fit");
    expect(fitOf("esp32s3-devkitc1", "memory", "N8")).toBe("does-not-fit");
  });
  it("a USB connector the print and the guide are not made for is unknown, not a guess either way", () => {
    expect(fitOf("esp32s3-devkitc1", "usb", "usb-c-two")).toBe("fits");
    expect(fitOf("esp32s3-devkitc1", "usb", "micro-usb")).toBe("unknown");
  });
  it("the screen asks for its driver, its size and its pin labels", () => {
    expect(variantQuestions("ips-2.4-st7789").map((q) => q.id)).toEqual(["driver", "size", "labels"]);
    expect(fitOf("ips-2.4-st7789", "driver", "st7789")).toBe("fits");
    expect(fitOf("ips-2.4-st7789", "driver", "ili9341")).toBe("does-not-fit");
    expect(fitOf("ips-2.4-st7789", "size", "1.69")).toBe("does-not-fit");
  });
  it("every question has exactly one Not sure, which is unknown, at least one choice that fits, and a how-to-check line", () => {
    for (const id of approved)
      for (const q of variantQuestions(id)) {
        const at = `${id} ${q.id}`;
        expect(q.choices.filter((c) => c.id === NOT_SURE), at).toEqual([{ id: NOT_SURE, label: "Not sure", fit: "unknown" }]);
        expect(q.choices.some((c) => c.fit === "fits"), at).toBe(true);
        expect(new Set(q.choices.map((c) => c.id)).size, at).toBe(q.choices.length);
        expect(q.how.length, at).toBeGreaterThan(10);
      }
  });
  it("every choice that does not simply fit says why", () => {
    for (const id of approved) for (const q of variantQuestions(id)) for (const c of q.choices) if (c.fit !== "fits" && c.id !== NOT_SURE) expect(c.why, `${id} ${q.id} ${c.id}`).toBeTruthy();
  });
  it("every approved part has a line saying what to check", () => {
    for (const id of approved) expect(checkLine(id).length, id).toBeGreaterThan(10);
  });
  it("no check asks a beginner to put power on a loose part", () => {
    for (const id of approved) for (const how of [checkLine(id), ...variantQuestions(id).map((q) => q.how)]) expect(how, id).not.toMatch(/3\.3 ?V|\bground\b|battery|touch its/i);
  });
  it("is worded from datasheets and claims no test", () => {
    expect(VARIANT_SOURCE).toMatch(/from datasheets/);
    const all = JSON.stringify([VARIANT_SOURCE, approved.map((id) => [checkLine(id), variantQuestions(id)])]);
    expect(all).not.toMatch(/\b(tested|verified|qualified)\b/i);
  });
});
