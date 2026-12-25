/** Someone takes the pack to a print shop and an electronics store, and builds from paper: what each of the three needs is in it. */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { buildPack } from "@/export/buildPack";
import { buildGuide } from "@/guide/steps";
import { guideLook } from "@/ui/guide/look";
import { getPart } from "@/catalog/parts";
import { printPrep } from "@/print/prep";
import { printShopHtml } from "@/print/shopSheet";
import { piecesOf } from "@/geometry/styles";
import type { ProjectDoc } from "@/model/project";
import { designWith } from "../_kit/docs";
import { FAKE_FIRMWARE, FAKE_PIECES, fakePiece, unpack } from "../_kit/pack";

const base = designWith(["clock", "face", "reminders", "dismiss-button", "alarm-sound"], "pod");
const clock: ProjectDoc = {
  ...base,
  prompt: "a robot that reminds me of something else",
  shell: { ...base.shell, params: { ...base.shell.params, color: "#4e8a5b" } },
  behavior: { rules: [{ id: "w", when: { kind: "at", time: "15:00", days: [0, 1, 2, 3, 4, 5, 6] }, do: [{ kind: "message", text: "💧 Drink water" }, { kind: "sound", sound: "alarm" }], on: true } as never] },
};
const packed = async (doc = clock) => unpack(await buildPack(doc, FAKE_PIECES, FAKE_FIRMWARE, {}, undefined, undefined, { designName: "Desk clock", site: "https://example.test/make" }));

describe("the guide", () => {
  const steps = buildGuide(clock);
  const step = (id: string) => steps.find((s) => s.id === id)!;
  const words = (id: string) => step(id).instructions.join(" ");
  it("installs the software while the board's two small buttons can still be reached, and switches the bot on once it is wired", () => {
    const ids = steps.map((s) => s.id);
    expect(ids.indexOf("flash")).toBeLessThan(ids.indexOf("board"));
    expect(ids.indexOf("power-check")).toBeGreaterThan(ids.findLastIndex((x) => x.startsWith("wire-")));
    expect(words("power-check")).toMatch(/screen should light up/);
    expect(words("flash")).not.toMatch(/screen should light up/);
  });
  it("says to take the supports out, that the back plate lies on the edge, and what to do about a loose leg or screen", () => {
    expect(words("prep")).toMatch(/supports/);
    expect(words("prep")).not.toMatch(/flush/);
    expect(words("sound")).toMatch(/nine small holes/);
    expect(words("sound")).toMatch(/fold/i);
    expect(words("screen")).toMatch(/foam tape/);
    expect(words("wifi")).toMatch(/back on your home Wi-Fi/);
  });
  it("needs nothing from a picture that the words don't say: how things lie, what order, what is still off", () => {
    expect(words("print")).toMatch(/Fit test first/);
    expect(words("screen")).toMatch(/photo of the labels/);
    expect(words("wire-buzzer-ps1240")).toMatch(/Stand the body up, its open back towards you/);
    const wifi = step("wifi").instructions;
    expect(wifi.findIndex((l) => /back on your home Wi-Fi/.test(l))).toBeLessThan(wifi.findIndex((l) => /^Open the address/.test(l)));
    expect(words("power-check")).toMatch(/two short beeps/);
    const look = (id: string) => guideLook(steps, steps.findIndex((s) => s.id === id));
    for (const id of ["kit", "sound", "wire-buzzer-ps1240", "wire-ips-2.4-ili9341"]) expect(look(id).power, id).toBe(false);
    for (const id of ["power-check", "wifi", "test"]) expect(look(id).power, id).toBe(true);
  });
  it("on paper: has the design's name and what it does now, not the first sentence typed, and how to use it", async () => {
    const html = await (await packed()).text("guide.html");
    expect(html).toContain("<h1>Desk clock</h1>");
    expect(html).not.toContain("something else");
    expect(html).toMatch(/💧 Drink water[^<]*3 PM/);
    expect(html).toContain("Using your robot");
    expect(html).not.toMatch(/opens a short fix list/);
    for (const w of ["https://example.test/make", "Start from a ready design", "Open project file"]) expect(html, w).toContain(w);
  });
});

describe("the print shop", () => {
  it("gets one sheet: every piece with its file, size, count, plastic and colour, what to keep, and the first small order", async () => {
    const mine = piecesOf(clock);
    const pack = await unpack(await buildPack(clock, mine.map(fakePiece), FAKE_FIRMWARE, {}, undefined, undefined, { designName: "Desk clock", pictures: { body: "data:image/png;base64,AAAA" } }));
    const html = await pack.text("print/PRINT-SHOP.html");
    expect(html).toContain('<img src="data:image/png;base64,AAAA"');
    for (const n of mine) expect(html).toContain(`${n}.stl`);
    for (const w of [/green/i, /#4e8a5b/i, /black/i, /PLA/, /0\.2 mm/, /millimet/, /supports/i, /don.t (rotate|turn)/i]) expect(html).toMatch(w);
    const sheet = printShopHtml({ doc: clock, prep: printPrep(clock, mine.map((name) => ({ name, positions: new Float32Array(9), volume: 1 }))), designName: "x", coupons: ["screen-mount", "board-clamp"], pictures: {} });
    expect(sheet).toMatch(/Order 1[\s\S]*print\/coupons[\s\S]*screen-mount\.stl[\s\S]*Order 2/);
    expect(sheet).toMatch(/screen-mount\.stl: with supports/);
    // Its dish for the solder is a flat bridge of 20 × 25 mm, 2 mm above the bed: sagging, the button would not lie flat.
    expect(sheet).toMatch(/<b>button-holder\.stl<\/b>(?:(?!<\/tr>).)*<td>yes<\/td>/);
    expect(sheet).toMatch(/<b>back\.stl<\/b>(?:(?!<\/tr>).)*<td>no<\/td>/);
    expect(sheet).toMatch(/Supports:[^<]*button-holder/);
    expect(sheet).toMatch(/board-clamp\.stl<\/b><br>Already in order 1/);
    expect(await pack.text("START-HERE.txt")).toContain("print/PRINT-SHOP.html");
  });
  it("prints the black frame on a plate of its own", () => {
    const pieces = piecesOf(clock).map((name) => ({ name, positions: new Float32Array([0, 0, 0, 20, 0, 0, 0, 20, 20]), volume: 100 }));
    const plates = printPrep(clock, pieces).plates.map((p) => p.items.map((i) => i.name));
    expect(plates).toContainEqual(["frame"]);
    expect(plates.flat().sort()).toEqual([...piecesOf(clock)].sort());
  });
});

describe("the electronics store", () => {
  it("can be asked for every part from one table: how many, maker, number, what may be swapped", async () => {
    const html = await (await packed()).text("parts/shopping-checklist.html");
    const table = html.slice(html.indexOf("<table"), html.indexOf("</table>"));
    for (const l of clock.parts) expect(table).toContain(getPart(l.partId).name);
    for (const w of ["ESP32-S3-DEV-KIT-N8R8-M", "18366", "4431", "3894", "PS1240P02BT", "Phillips"]) expect(table, w).toContain(w);
    expect(table).toMatch(/bag of 20/);
    expect(table).toMatch(/USB-C data cable/);
    expect(table).toMatch(/same order of colours/);
    expect(html).toMatch(/[Ff]oam tape/);
    expect(html).toMatch(/file or sandpaper/i);
  });
});

it("the screen's wires are drawn in the colours of its maker's cable, each its own", () => {
  const own = clock.pins.filter((p) => p.partId === "ips-2.4-ili9341").map((p) => p.color);
  expect(new Set(own).size).toBe(8);
  expect(Object.fromEntries(clock.pins.filter((p) => p.partId === "ips-2.4-ili9341").map((p) => [p.partPin, p.color]))).toMatchObject({ VCC: "purple", GND: "white", DIN: "green", CLK: "orange", CS: "yellow", DC: "blue", RST: "brown", BL: "grey" });
});

it("the ILI9341 is driven a half turn from the library's own landscape: its set-up scans the panel the other way than the maker's", () => {
  expect(readFileSync("firmware/poiara/look_core.h", "utf8")).toMatch(/\{D_ILI24, true, 320, 240, 320, 0, 24000000, 3, false, false\}/);
});
