/** The firmware manifest the build writes to public/firmware/manifest.json and the browser installs from. */
import { z } from "zod";
import { parsePartitionTable } from "./partitions";
import { NVS_RANGE, SETTINGS_OFFSET, SETTINGS_SIZE } from "./settings";

/** The board this firmware is built for, and what it needs. The partition table fills 8 MB. */
export const CHIP = "ESP32-S3";
export const MIN_FLASH_BYTES = 8 * 1024 * 1024;
/** The version byte of the settings image (settings.ts, settings_core.h). */
export const SETTINGS_FORMAT = 1;

const ImageName = z.enum(["bootloader", "partitions", "app"]);
export const FirmwareImageSchema = z.object({ name: ImageName, file: z.string(), offset: z.number().int().nonnegative(), sha256: z.string().regex(/^[0-9a-f]{64}$/) });
export const FirmwareManifestSchema = z.object({
  version: z.string(),
  coreVersion: z.string(),
  builtAt: z.string(),
  images: z.array(FirmwareImageSchema).length(3),
  settingsOffset: z.number().int(),
  sourceFiles: z.array(z.string()),
  // Newer fields: a manifest without them still loads (src/firmware/compat.ts fills in what it means).
  chip: z.string().optional(),
  minFlashBytes: z.number().int().positive().optional(),
  settingsFormat: z.number().int().positive().optional(),
  /** What is new, from firmware/release-notes.json. */
  notes: z.array(z.string()).optional(),
  /** Earlier versions that can still be had. V1 names none. */
  releases: z.array(z.object({ version: z.string(), notes: z.array(z.string()).optional() })).optional(),
});
export type FirmwareImage = z.infer<typeof FirmwareImageSchema>;
export type FirmwareManifest = z.infer<typeof FirmwareManifestSchema>;

const APP_MAX = 0x300000;

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", bytes as BufferSource);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** True when [offset, offset+size) overlaps nvs/otadata. */
export const overlapsNvs = (offset: number, size: number) => offset < NVS_RANGE.end && offset + size > NVS_RANGE.start;

/** The chip ids in ESP image headers (bytes 12 and 13). */
const CHIP_IDS: Record<string, number> = { [CHIP]: 9 };
/** The chip an ESP image was built for, or null when the bytes are not such an image. */
export const imageChipId = (b: Uint8Array): number | null => (b.length >= 24 && b[0] === 0xe9 ? b[12] | (b[13] << 8) : null);
/** True when an image that carries a chip id (the partition table has none) is built for `chip`. */
export const imageFits = (name: string, bytes: Uint8Array, chip: string): boolean => name === "partitions" || (chip in CHIP_IDS && imageChipId(bytes) === CHIP_IDS[chip]);

export async function makeManifest(input: {
  version: string;
  coreVersion: string;
  builtAt: string;
  images: { name: FirmwareImage["name"]; bytes: Uint8Array; offset: number }[];
  partitionTable: Uint8Array;
  sourceFiles: string[];
  /** Given, the bootloader and the app must carry this chip's id. */
  chip?: string;
  minFlashBytes?: number;
  settingsFormat?: number;
  notes?: string[];
}): Promise<FirmwareManifest> {
  const settings = parsePartitionTable(input.partitionTable).find((p) => p.name === "poiara");
  if (!settings || settings.offset !== SETTINGS_OFFSET || settings.size < SETTINGS_SIZE)
    throw new Error(`The partition table has no settings partition "poiara" at 0x${SETTINGS_OFFSET.toString(16)}.`);
  for (const i of input.images) {
    if (overlapsNvs(i.offset, i.bytes.length)) throw new Error(`The ${i.name} image would overwrite nvs (Wi-Fi and reminders).`);
    if (i.name === "app" && i.bytes.length > APP_MAX) throw new Error(`The app image is too big: ${i.bytes.length} bytes, the partition holds ${APP_MAX}.`);
  }
  const { chip, minFlashBytes, settingsFormat, notes } = input;
  if (chip) for (const i of input.images) if (!imageFits(i.name, i.bytes, chip)) throw new Error(`The ${i.name} image is not for the ${chip}.`);
  const images: FirmwareImage[] = [];
  for (const i of input.images) images.push({ name: i.name, file: `${input.version}/${i.name}.bin`, offset: i.offset, sha256: await sha256Hex(i.bytes) });
  return { version: input.version, coreVersion: input.coreVersion, builtAt: input.builtAt, images, settingsOffset: SETTINGS_OFFSET, sourceFiles: input.sourceFiles, ...(chip && { chip }), ...(minFlashBytes && { minFlashBytes }), ...(settingsFormat && { settingsFormat }), ...(notes && { notes }) };
}
