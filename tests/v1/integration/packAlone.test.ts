/** Someone who has only the build pack: what they need to know is in it. */
import { describe, expect, it } from "vitest";
import { buildPack } from "@/export/buildPack";
import { extrasFor } from "@/catalog/extras";
import { mapPromptRules } from "@/ai/mapPrompt";
import { designWith } from "../_kit/docs";
import { FAKE_FIRMWARE, FAKE_PIECES, unpack } from "../_kit/pack";

const voice = designWith(["clock", "face", "alarm-sound", "dismiss-button", "speech", "voice"], "rounded-cube");
const plain = designWith(["clock", "face"], "pod");
const packed = async (d = voice) => unpack(await buildPack(d, FAKE_PIECES, FAKE_FIRMWARE, {}, undefined, undefined, { site: "https://example.test" }));

describe("the build pack on its own", () => {
  it("says where to start, where Poiara is and how to open the design again", async () => {
    const pack = await packed();
    const start = await pack.text("START-HERE.txt");
    for (const w of ["guide.html", "https://example.test", "project.poiara.json", "print", "parts/shopping-checklist.html"]) expect(start, w).toContain(w);
    expect(await pack.text("guide.html")).toContain("https://example.test");
  });
  it("says what to do when the software doesn't go on", async () => {
    const pack = await packed();
    for (const f of ["guide.html", "firmware/FLASH.txt"]) {
      const text = await pack.text(f);
      expect(text, f).toMatch(/hold BOOT, tap RESET, release BOOT/i);
      expect(text, f).toMatch(/another USB cable/i);
    }
  });
  it("says that a talking bot installed by hand has no voice, and only then", async () => {
    expect(await (await packed()).text("firmware/FLASH.txt")).toMatch(/voice key/i);
    expect(await (await packed(plain)).text("firmware/FLASH.txt")).not.toMatch(/voice key/i);
  });
  it("lists every tool and supply in the shopping checklist", async () => {
    for (const d of [voice, plain]) {
      const html = await (await packed(d)).text("parts/shopping-checklist.html");
      for (const x of extrasFor(d)) expect(html, x.name).toContain(x.name);
    }
  });
  it("says that the cable must fit both the computer and the charger", async () => {
    const pack = await packed();
    for (const f of ["guide.html", "parts/shopping-checklist.html"]) expect(await pack.text(f), f).toMatch(/fits your charger/);
  });
  it("draws a white wire with an edge, so it shows on white paper", async () => {
    const svg = await (await packed()).text("wiring/wiring.svg");
    const white = [...svg.matchAll(/class="wire"[^>]*stroke="white"/g)].length;
    expect(white).toBeGreaterThan(0);
    expect([...svg.matchAll(/class="edge"/g)]).toHaveLength(white);
  });
  it("says that the setup network is open, before a password is typed on it", async () => {
    expect(await (await packed()).text("guide.html")).toContain("setup network has no password");
  });
  it("tells the builder to leave the amplifier's spare pins empty", async () => {
    expect(await (await packed()).text("guide.html")).toMatch(/SD and GAIN[^.]*stay empty/);
  });
});

describe("the name of a body is not a missing feature", () => {
  it.each(["A rounded cube that shows a clock and a face", "a rounded cube with a clock, a face and an alarm sound", "a classic cube with a clock", "A retro TV that shows the time", "a pod with a face"])("%s", (text) => {
    expect(mapPromptRules(text).unsupported).toEqual([]);
  });
  it("still names what is missing beside it", () => {
    expect(mapPromptRules("a rounded cube with a camera and a clock").unsupported.join()).toMatch(/camera/);
  });
});
