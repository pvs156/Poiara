/** The firmware manifest the build writes to public/firmware/manifest.json and the browser installs from. */
import { z } from "zod";
import { parsePartitionTable } from "./partitions";
import { NVS_RANGE, SETTINGS_OFFSET, SETTINGS_SIZE } from "./settings";

const ImageName = z.enum(["bootloader", "partitions", "app"]);
export const FirmwareImageSchema = z.object({ name: ImageName, file: z.string(), offset: z.number().int().nonnegative(), sha256: z.string().regex(/^[0-9a-f]{64}$/) });
export const FirmwareManifestSchema = z.object({
  version: z.string(),
  coreVersion: z.string(),
  builtAt: z.string(),
  images: z.array(FirmwareImageSchema).length(3),
  settingsOffset: z.number().int(),
  sourceFiles: z.array(z.string()),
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

export async function makeManifest(input: {
  version: string;
  coreVersion: string;
  builtAt: string;
  images: { name: FirmwareImage["name"]; bytes: Uint8Array; offset: number }[];
  partitionTable: Uint8Array;
  sourceFiles: string[];
}): Promise<FirmwareManifest> {
  const settings = parsePartitionTable(input.partitionTable).find((p) => p.name === "poiara");
  if (!settings || settings.offset !== SETTINGS_OFFSET || settings.size < SETTINGS_SIZE)
    throw new Error(`The partition table has no settings partition "poiara" at 0x${SETTINGS_OFFSET.toString(16)}.`);
  for (const i of input.images) {
    if (overlapsNvs(i.offset, i.bytes.length)) throw new Error(`The ${i.name} image would overwrite nvs (Wi-Fi and reminders).`);
    if (i.name === "app" && i.bytes.length > APP_MAX) throw new Error(`The app image is too big: ${i.bytes.length} bytes, the partition holds ${APP_MAX}.`);
  }
  const images: FirmwareImage[] = [];
  for (const i of input.images) images.push({ name: i.name, file: `${input.version}/${i.name}.bin`, offset: i.offset, sha256: await sha256Hex(i.bytes) });
  return { version: input.version, coreVersion: input.coreVersion, builtAt: input.builtAt, images, settingsOffset: SETTINGS_OFFSET, sourceFiles: input.sourceFiles };
}
