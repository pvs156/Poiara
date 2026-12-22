/** What may be installed on which board: chip ids in the images, the manifest's new fields, the compatibility check, MD5. Pure. */
import { describe, it, expect } from "vitest";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { checkCompatibility, chipFamily, boardText, settingsFormatOf } from "@/firmware/compat";
import { CHIP, FirmwareManifestSchema, MIN_FLASH_BYTES, SETTINGS_FORMAT, imageChipId, makeManifest, type FirmwareManifest } from "@/firmware/manifest";
import { ReleaseNotesSchema, earlierReleases } from "@/firmware/releases";
import { encodeSettings, settingsFor } from "@/firmware/settings";
import { md5Hex } from "@/firmware/md5";
import { POD } from "./fixtures";

const MB = 1024 * 1024;
/** An ESP image header with this chip id. */
export const image = (chipId: number, size = 32) => {
  const b = new Uint8Array(size);
  b[0] = 0xe9;
  b[12] = chipId & 0xff;
  b[13] = chipId >> 8;
  return b;
};
/** The manifest as the build wrote it before this change. */
const OLD: FirmwareManifest = {
  version: "61de7eb", coreVersion: "4.0.0", builtAt: "2026-12-22T03:14:46.909Z", settingsOffset: 0x310000, sourceFiles: ["poiara.ino"],
  images: [["bootloader", 0], ["partitions", 0x8000], ["app", 0x10000]].map(([name, offset]) => ({ name, offset, file: `61de7eb/${name}.bin`, sha256: "a".repeat(64) })) as FirmwareManifest["images"],
};
const NEW: FirmwareManifest = { ...OLD, chip: CHIP, minFlashBytes: MIN_FLASH_BYTES, settingsFormat: SETTINGS_FORMAT, notes: ["One."] };
const GOOD = { chip: "ESP32-S3 (QFN56) (revision v0.2)", flashBytes: 8 * MB, settingsFormatOnBot: 1 };

describe("the manifest", () => {
  it("accepts a manifest from before the new fields, unchanged", () => {
    expect(FirmwareManifestSchema.parse(OLD)).toEqual(OLD);
    expect(FirmwareManifestSchema.parse(NEW)).toEqual(NEW);
  });
  const table = () => {
    const b = new Uint8Array(0xc00).fill(0xff);
    b.fill(0, 0, 32);
    b.set([0xaa, 0x50, 1, 0x40]);
    new DataView(b.buffer).setUint32(4, 0x310000, true);
    new DataView(b.buffer).setUint32(8, 0x1000, true);
    b.set(new TextEncoder().encode("poiara"), 12);
    return b;
  };
  const build = (bootId: number, appId: number) =>
    makeManifest({
      version: "v", coreVersion: "4", builtAt: "x", sourceFiles: [], partitionTable: table(), chip: CHIP, minFlashBytes: MIN_FLASH_BYTES, settingsFormat: SETTINGS_FORMAT, notes: ["One."],
      images: [{ name: "bootloader", bytes: image(bootId), offset: 0 }, { name: "partitions", bytes: table(), offset: 0x8000 }, { name: "app", bytes: image(appId), offset: 0x10000 }],
    });
  it("the build writes chip, flash size, settings format and notes, after checking the chip id in both images", async () => {
    expect(await build(9, 9)).toMatchObject({ chip: "ESP32-S3", minFlashBytes: 8 * MB, settingsFormat: 1, notes: ["One."] });
    await expect(build(5, 9)).rejects.toThrow(/bootloader image is not for the ESP32-S3/);
    await expect(build(9, 5)).rejects.toThrow(/app image is not for the ESP32-S3/);
  });
  it("reads the chip id from an image header, and nothing from other bytes", () => {
    expect(imageChipId(image(9))).toBe(9);
    expect(imageChipId(image(0x0109))).toBe(0x0109);
    expect(imageChipId(new Uint8Array(32))).toBeNull();
    expect(imageChipId(new Uint8Array([0xe9]))).toBeNull();
  });
  it("the settings format is the one the settings image really has", () => {
    expect(settingsFormatOf(encodeSettings(settingsFor(POD)))).toBe(SETTINGS_FORMAT);
  });
  it.runIf(existsSync("public/firmware/manifest.json"))("the firmware built here is accepted, and its images carry the chip id", () => {
    const m = FirmwareManifestSchema.parse(JSON.parse(readFileSync("public/firmware/manifest.json", "utf8")));
    for (const i of m.images) if (i.name !== "partitions") expect(imageChipId(new Uint8Array(readFileSync(`public/firmware/${i.file}`))), i.name).toBe(9);
  });
});

describe("checkCompatibility", () => {
  it("lets an ESP32-S3 with enough flash through", () => {
    expect(checkCompatibility(NEW, GOOD)).toEqual({ ok: true, unidentified: [] });
    expect(checkCompatibility(NEW, { ...GOOD, flashBytes: 16 * MB, settingsFormatOnBot: null })).toEqual({ ok: true, unidentified: [] });
  });
  it.each(["ESP32-C3 (QFN32) (revision v0.4)", "ESP32-S31", "ESP32-S2FNR2", "ESP8266EX", "ESP32-D0WD-V3 (revision v3.1)", "unknown ESP32-C6 (revision v0.1)"])("refuses %s, and names it", (chip) => {
    const r = checkCompatibility(NEW, { ...GOOD, chip });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.reason).toContain(chipFamily(chip)!);
    expect(!r.ok && r.reason).toContain("ESP32-S3");
  });
  it("refuses a flash that is known and too small", () => {
    const r = checkCompatibility(NEW, { ...GOOD, flashBytes: 4 * MB });
    expect(!r.ok && r.reason).toMatch(/4 MB.*8 MB/);
  });
  it("refuses a bot whose settings format is newer than this firmware's", () => {
    const r = checkCompatibility(NEW, { ...GOOD, settingsFormatOnBot: 2 });
    expect(!r.ok && r.reason).toMatch(/newer firmware/);
  });
  it("what the loader can't report is not identified, and does not refuse", () => {
    expect(checkCompatibility(NEW, { chip: null, flashBytes: null, settingsFormatOnBot: null })).toEqual({ ok: true, unidentified: ["chip", "flash size"] });
    expect(checkCompatibility(NEW, { ...GOOD, chip: "something else" })).toEqual({ ok: true, unidentified: ["chip"] });
  });
  it("an older manifest is held to the same board", () => {
    expect(checkCompatibility(OLD, GOOD).ok).toBe(true);
    expect(checkCompatibility(OLD, { ...GOOD, chip: "ESP32-C3" }).ok).toBe(false);
    expect(checkCompatibility(OLD, { ...GOOD, flashBytes: 4 * MB }).ok).toBe(false);
    expect(checkCompatibility(OLD, { ...GOOD, settingsFormatOnBot: 2 }).ok).toBe(false);
  });
  it("names the board, and what is not identified", () => {
    expect(boardText(GOOD)).toBe("ESP32-S3, 8 MB flash");
    expect(boardText({ chip: null, flashBytes: 8 * MB })).toBe("Chip not identified, 8 MB flash");
    expect(boardText({ chip: "ESP32-S3", flashBytes: null })).toBe("ESP32-S3, flash size not identified");
  });
});

describe("the settings format on the bot", () => {
  it("is the version byte after the magic; blank, half-written and foreign flash have none", () => {
    const s = encodeSettings(settingsFor(POD));
    s[4] = 2;
    expect(settingsFormatOf(s)).toBe(2);
    s[4] = 0xff; // the magic was written, the rest was not
    expect(settingsFormatOf(s)).toBeNull();
    expect(settingsFormatOf(new Uint8Array(4096).fill(0xff))).toBeNull();
    expect(settingsFormatOf(new Uint8Array(2))).toBeNull();
  });
});

describe("releases", () => {
  it("the hand-written release notes are valid", () => {
    expect(ReleaseNotesSchema.parse(JSON.parse(readFileSync("firmware/release-notes.json", "utf8"))).notes.length).toBeGreaterThan(0);
  });
  it("earlier releases come only from the manifest, never the current one; this version names none", () => {
    expect(earlierReleases(NEW)).toEqual([]);
    expect(earlierReleases(null)).toEqual([]);
    const m = FirmwareManifestSchema.parse({ ...NEW, releases: [{ version: NEW.version }, { version: "0ld", notes: ["Older."] }] });
    expect(earlierReleases(m)).toEqual([{ version: "0ld", notes: ["Older."] }]);
  });
});

describe("md5Hex", () => {
  it("agrees with Node's at every length around a block, and on a big image", () => {
    for (const n of [0, 1, 3, 55, 56, 57, 63, 64, 65, 119, 120, 128, 300_001]) {
      const b = Uint8Array.from({ length: n }, (_, i) => (i * 31 + 7) & 0xff);
      expect(md5Hex(b), String(n)).toBe(createHash("md5").update(b).digest("hex"));
    }
  });
});
