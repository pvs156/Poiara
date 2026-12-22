/**
 * Names one stream uses from another stream's existing files (the table at the end of seam 6 in the program design).
 * The files are not stubs and their owners will change them, so the names are pinned here: an owner may add to
 * them, and may never rename, remove or re-type them.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { loadFirmware, useFirmware, type LoadedFirmware } from "@/firmware/useFirmware";
import { FirmwareManifestSchema, type FirmwareManifest } from "@/firmware/manifest";
import { canFlash } from "@/flash/flasher";
import { FIRMWARE_DIR } from "../_kit/hostCpp";

const flat = (file: string) => readFileSync(`${FIRMWARE_DIR}/${file}`, "utf8").replace(/\s+/g, " ");

describe("what stream H uses from stream I's files", () => {
  it("src/firmware/useFirmware.ts: loadFirmware and useFirmware, with the manifest on what they load", () => {
    expect(typeof loadFirmware).toBe("function");
    expect(typeof useFirmware).toBe("function");
    // compile-time: the loaded firmware carries its manifest, and the manifest its version
    const version = (f: LoadedFirmware): string => f.manifest.version;
    const check: (m: FirmwareManifest) => string = (m) => m.version;
    expect(typeof version).toBe("function");
    expect(typeof check).toBe("function");
  });
  it("src/firmware/manifest.ts: the manifest has a version string", () => {
    expect(FirmwareManifestSchema.shape.version.safeParse("abc1234").success).toBe(true);
    expect(FirmwareManifestSchema.shape.version.safeParse(7).success).toBe(false);
  });
  it("src/flash/flasher.ts: canFlash says whether the browser can install, with a reason when it cannot", () => {
    const no = canFlash(undefined);
    expect(no.ok).toBe(false);
    expect(typeof no.reason).toBe("string");
    expect(canFlash({ serial: {} } as unknown as Navigator)).toEqual({ ok: true });
  });
});

describe("what stream I's firmware files use from stream G's", () => {
  it("settings_core.h: the Settings fields, and the three functions with their signatures", () => {
    const core = flat("settings_core.h");
    const fields = /struct Settings \{(.*?)bool has\(Feature f\) const/.exec(core)?.[1] ?? "";
    for (const field of ["bool features[F_COUNT];", "Pins pins;", "char tz[64];", "char name[25];", "NodCfg nod;", "int blink;", "char body[16];", "Display display;", "TftPins tft;", "AmpPins amp;", "MicPins mic;", "char server[96];", "char device[48];", "bool unset;"]) expect(fields, field).toContain(field);
    for (const sig of ["static bool settingsFromJson(const char* json, size_t len, Settings* out)", "static size_t settingsToJson(const Settings& s, char* out, size_t cap)", "static void clamp_nod(NodCfg& n)"]) expect(core, sig).toContain(sig);
  });
  it("settings.h: the global S, load_settings and save_settings", () => {
    const h = flat("settings.h");
    for (const sig of ["Settings S;", "void load_settings()", "bool save_settings()"]) expect(h, sig).toContain(sig);
  });
});
