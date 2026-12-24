/** Everything in a build pack is about the same robot: the parts, the wires, the pieces and the tools are the same in every document. */
import { describe, expect, it } from "vitest";
import { EXTRAS, extrasFor } from "@/catalog/extras";
import { getPart } from "@/catalog/parts";
import { buildPack } from "@/export/buildPack";
import { STYLES, piecesOf } from "@/geometry/styles";
import { PIECE_NAME } from "@/guide/kitSteps";
import { buildGuide } from "@/guide/steps";
import type { ProjectDoc } from "@/model/project";
import { STYLE_IDS, type FeatureId } from "@/model/ids";
import { designWith } from "../v1/_kit/docs";
import { FAKE_FIRMWARE, fakePiece, unpack } from "../v1/_kit/pack";

const MIXES: [string, FeatureId[]][] = [
  ["a clock", ["clock"]],
  ["an alarm and a button", ["clock", "face", "reminders", "alarm-sound", "dismiss-button"]],
  ["speech", ["speech"]],
  ["everything but nodding", ["clock", "face", "reminders", "alarm-sound", "dismiss-button", "speech", "voice"]],
];
const plain = (html: string) => html.replace(/<style[\s\S]*?<\/style>|<svg[\s\S]*?<\/svg>/g, "").replace(/<[^>]+>/g, " ").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
const cells = (row: string) => [...row.matchAll(/"((?:[^"]|"")*)"|([^,]+)/g)].map((m) => (m[1] ?? m[2]).replace(/""/g, '"'));

describe.each(STYLE_IDS.flatMap((s) => MIXES.map(([name, f]) => [STYLES[s].name, name, s, f] as const)))("the build pack of a %s with %s", (_s, _m, styleId, features) => {
  const doc: ProjectDoc = { ...designWith(features, styleId, "a desk robot"), region: "US" };
  const pieces = piecesOf(doc);
  const pack = buildPack(doc, pieces.map(fakePiece), FAKE_FIRMWARE, {}, "America/New_York").then(unpack);
  const read = async (path: string) => (await pack).text(path);

  it("names the same parts in the parts list, the shopping checklist and the guide, as many of each", async () => {
    const bom = (await read("parts/bom.csv")).split("\n").map(cells);
    const [guide, list] = [plain(await read("guide.html")), plain(await read("parts/shopping-checklist.html"))];
    for (const { partId, qty } of doc.parts) {
      const { name } = getPart(partId);
      expect(bom.find((r) => r[0] === name)?.[2], name).toBe(String(qty));
      expect(guide).toContain(`${qty}× ${name}`);
      expect(list).toContain(name);
    }
    expect([...`${guide}${list}${bom.flat().join("\n")}`.matchAll(/power hub|5V 3A power|breadboard/gi)].map((m) => m[0])).toEqual([]);
  });
  it("names the same place for every wire in the pin list and the guide", async () => {
    const rows = (await read("wiring/pins.csv")).split("\n").slice(1).map(cells);
    const guide = plain(await read("guide.html"));
    expect(rows).toHaveLength(doc.pins.length);
    for (const [part, pin, board, , where] of rows) expect(guide, `${part} ${pin}`).toContain(`pin ${board} on the board (${where})`);
    expect(guide.match(/pin \S+ on the board \(/g)).toHaveLength(rows.length);
  });
  it("prints the pieces the guide uses, and says how each one lies", async () => {
    const { names } = await pack;
    const settings = await read("print/PRINT-SETTINGS.txt");
    const guide = buildGuide(doc);
    const print = guide.find((s) => s.action === "print")!.instructions.join(" ");
    for (const p of pieces) {
      expect(names).toContain(`print/${p}.stl`);
      expect(settings).toMatch(new RegExp(`^- ${p}: `, "m"));
      expect(print).toContain(PIECE_NAME[p]);
    }
    expect(names.filter((n) => n.endsWith(".stl"))).toHaveLength(pieces.length);
    expect(new Set(guide.flatMap((s) => s.scene.pieces))).toEqual(new Set(pieces));
  });
  it("has screws enough for every step, and every tool it prices is one the guide asks for", async () => {
    const guide = buildGuide(doc);
    const used = guide.filter((s) => s.id !== "kit" && s.id !== "prep").flatMap((s) => s.needs).reduce((n, x) => n + Number(/^(\d+) small screws?$/.exec(x)?.[1] ?? 0), 0);
    expect(used).toBeGreaterThan(0);
    expect(doc.parts.find((l) => l.partId === "screws-m2x8")!.qty).toBeGreaterThanOrEqual(used);
    const words = guide[0].needs.join("\n").toLowerCase();
    for (const { id } of extrasFor(doc)) {
      const name = EXTRAS.find((x) => x.id === id)!.name.toLowerCase();
      expect(words, name).toContain(name);
    }
  });
});
