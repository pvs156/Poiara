import { describe, it, expect } from "vitest";
import { selectParts, bomRows, bomCsv, validateFeatures } from "@/derive/selectParts";
import { withDependencies } from "@/ai/mapPrompt";
import { getPart } from "@/catalog/parts";
import { FEATURE_IDS, STYLE_IDS } from "@/model/ids";

const TODAY = ["esp32s3-waveshare", "button-adafruit-4431", "ips-2.4-ili9341", "buzzer-ps1240", "servo-sg90", "cable-jst-ph3", "wires-dupont-ff-20", "screws-m2x8", "charger-usbc-5v"].sort();
const DESK = ["clock", "reminders", "face", "alarm-sound", "dismiss-button", "nod"] as const;

describe("selectParts", () => {
  it("never returns an unapproved part", () => {
    for (const style of STYLE_IDS)
      for (const l of selectParts([...FEATURE_IDS], style)) expect(getPart(l.partId).approved, l.partId).toBe(true);
  });
  it("the pod gets the colour screen and no servo", () => {
    const ids = selectParts(["clock", "face", "nod"], "pod").map((p) => p.partId);
    expect(ids).toContain("ips-2.4-ili9341");
    expect(ids).not.toContain("oled-1.3-sh1106");
    expect(ids).not.toContain("servo-sg90");
  });
  it("the speaker replaces the buzzer", () => {
    const ids = selectParts(["reminders", "speech"]).map((p) => p.partId);
    expect(ids).toEqual(expect.arrayContaining(["amp-max98357a", "speaker-28mm"]));
    expect(ids).not.toContain("buzzer-ps1240");
  });
  it("voice adds the microphone and exactly one button", () => {
    const ids = selectParts(withDependencies(["voice"])).map((p) => p.partId);
    expect(ids.filter((x) => x === "button-adafruit-4431")).toHaveLength(1);
    expect(ids).toContain("mic-inmp441");
  });
  it("full desk bot gets every part once, wires as a pack", () => {
    const ids = selectParts([...DESK]).map((p) => p.partId).sort();
    expect(ids).toEqual(
      TODAY,
    );
    const parts = selectParts([...DESK]);
    for (const p of parts) if (p.partId !== "wires-dupont-ff-20" && p.partId !== "screws-m2x8") expect(p.qty).toBe(1);
  });
  it("face + clock without nod has no servo", () => {
    expect(selectParts(["clock", "face"]).map((p) => p.partId)).not.toContain("servo-sg90");
  });
  it("never needs a power hub, a separate USB-C input or the old adapter", () => {
    for (const style of STYLE_IDS)
      for (const f of FEATURE_IDS) {
        const ids = selectParts([f], style).map((p) => p.partId);
        for (const old of ["usbc-power-in", "power-hub", "adapter-usbc-5v3a"]) expect(ids, `${style} ${f}`).not.toContain(old);
      }
  });
  it("always includes the board", () => {
    expect(selectParts(["clock"]).map((p) => p.partId)).toContain("esp32s3-waveshare");
  });
});

describe("validateFeatures", () => {
  it("blocks an empty feature list", () => {
    expect(validateFeatures([])).toBe("Pick at least one feature");
    expect(validateFeatures(["clock"])).toBeNull();
  });
});

describe("BOM", () => {
  it("csv has the exact header and a total row", () => {
    const csv = bomCsv(selectParts(["clock"]), "US");
    expect(csv.split("\n")[0]).toBe("Part,Qty,Unit price (US),Total (US),Amazon,AliExpress,Role");
    expect(csv).toMatch(/Total,,,\d+\.\d\d,/);
  });
  it("rows multiply qty by price", () => {
    for (const r of bomRows(selectParts([...DESK]), "US")) expect(r.total).toBeCloseTo(r.qty * r.unitPrice);
  });
  it("rows link to the chosen country's Amazon store", () => {
    const rows = bomRows(selectParts(["clock"]), "IN");
    expect(rows[0].links[0].url).toMatch(/^https:\/\/www\.amazon\.in\//);
    expect(rows[0].links[1].label).toBe("AliExpress");
  });
  it("csv links follow the country", () => {
    const csv = bomCsv(selectParts(["clock"]), "DE");
    expect(csv.split("\n")[0]).toBe("Part,Qty,Unit price (US),Total (US),Amazon,AliExpress,Role");
    expect(csv).toContain("amazon.de");
    expect(csv).toContain("aliexpress.com");
  });
  it("a project saved before the claims change doesn't say no soldering", () => {
    const old = selectParts(["clock"]).map((l) => (l.partId === "wires-dupont-ff-20" ? { ...l, role: "Connects every part to the board, no soldering" } : l));
    for (const r of bomRows(old, "US")) expect(r.role).not.toMatch(/no soldering/i);
    expect(bomCsv(old, "US")).not.toMatch(/no soldering/i);
  });
  it.each(["rounded-cube", "retro-tv", "pod"] as const)("%s gets the 2.4-inch screen for a face", (style) => {
    const ids = selectParts(["face"], style).map((l) => l.partId);
    expect(ids).toContain("ips-2.4-ili9341");
    expect(ids).not.toContain("oled-1.3-sh1106");
    expect(ids).not.toContain("ips-1.69-st7789");
  });
});
