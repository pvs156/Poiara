import { readFileSync } from "node:fs";
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { addFirmware } from "@/export/buildPack";
import firmware from "@/licences/firmware.json";
import { firmwareLicences } from "@/licences/firmware";
import { designWith } from "../v1/_kit/docs";
import { FAKE_FIRMWARE } from "../v1/_kit/pack";

const notices = async () => new TextDecoder().decode(await firmwareLicences());

describe("the firmware's licences", () => {
  it("cover every library the toolchain script installs, at its version", () => {
    const setup = readFileSync("scripts/setup-toolchain.sh", "utf8");
    const pins = [...setup.matchAll(/([\w:]+)@([\d.]+)/g)].map((m) => `${m[1] === "esp32:esp32" ? "Arduino core for the ESP32" : m[1]} ${m[2]}`);
    expect(pins.length).toBeGreaterThan(0);
    // Wrong? Run: npx tsx scripts/build-firmware-licences.ts
    expect(firmware.parts.map((p) => `${p.name} ${p.version}`)).toEqual(pins);
  });
  it("the notice names each library and holds each licence in full, with Poiara's own first", async () => {
    const text = await notices();
    for (const p of firmware.parts) expect(text).toContain(`${p.name} ${p.version}`);
    for (const t of Object.values(firmware.texts)) expect(text).toContain(t);
    expect(text).toContain("GNU LESSER GENERAL PUBLIC LICENSE");
    const own = readFileSync("LICENSE", "utf8").trim();
    expect(text.indexOf(own)).toBeGreaterThan(-1);
    expect(text.indexOf(own)).toBeLessThan(text.indexOf("ESP32Servo"));
  });
  it("travel in the firmware folder, whichever download it is", async () => {
    const zip = new JSZip();
    addFirmware(zip, designWith(["clock"], "pod"), FAKE_FIRMWARE);
    expect(await zip.file("LICENSES.txt")!.async("string")).toBe(await notices());
  });
});
