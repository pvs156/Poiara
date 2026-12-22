/** Whether this firmware may go on the board that is plugged in. Pure. Asked before anything is written. */
import { CHIP, MIN_FLASH_BYTES, SETTINGS_FORMAT, type FirmwareManifest } from "./manifest";

export type BoardFacts = {
  /** The loader's description of the chip ("ESP32-S3 (QFN56) (revision v0.2)"), or null when it can't tell. */
  chip: string | null;
  flashBytes: number | null;
  /** From the settings image found on the bot (settingsFormatOf), or null when there is none. */
  settingsFormatOnBot: number | null;
};
export type Unidentified = "chip" | "flash size";
export type Compatibility = { ok: true; unidentified: Unidentified[] } | { ok: false; /** Plain words for the person. */ reason: string };

const MB = 1024 * 1024;

/** "ESP32-C3" from the loader's description; null when it names no chip we can recognise. */
export function chipFamily(description: string | null | undefined): string | null {
  const m = /ESP32-[A-Z]\d+|ESP\d+/i.exec(description ?? "");
  return m ? m[0].toUpperCase() : null;
}

export function boardText(b: Pick<BoardFacts, "chip" | "flashBytes">): string {
  return `${chipFamily(b.chip) ?? "Chip not identified"}, ${b.flashBytes ? `${b.flashBytes / MB} MB flash` : "flash size not identified"}`;
}

/** The format number in a settings image. A blank or half-written one (0xFF is erased flash) has none. */
export function settingsFormatOf(image: Uint8Array): number | null {
  const found = image.length > 4 && String.fromCharCode(...image.slice(0, 4)) === "PSET" && image[4] !== 0xff;
  return found ? image[4] : null;
}

/** A manifest from before `chip`, `minFlashBytes` and `settingsFormat` is for the same board as today's. */
export function checkCompatibility(manifest: Pick<FirmwareManifest, "chip" | "minFlashBytes" | "settingsFormat">, bot: BoardFacts): Compatibility {
  const chip = manifest.chip ?? CHIP;
  const need = manifest.minFlashBytes ?? MIN_FLASH_BYTES;
  const found = chipFamily(bot.chip);
  if (found && found !== chip) return { ok: false, reason: `This board has an ${found} chip. Poiara's firmware only runs on an ${chip}. Plug in the board from your parts list.` };
  if (bot.flashBytes !== null && bot.flashBytes < need)
    return { ok: false, reason: `This board has ${bot.flashBytes / MB} MB of flash. Poiara's firmware needs at least ${need / MB} MB. Plug in the board from your parts list.` };
  if (bot.settingsFormatOnBot !== null && bot.settingsFormatOnBot > (manifest.settingsFormat ?? SETTINGS_FORMAT))
    return { ok: false, reason: "This bot was set up by newer firmware than this page has, and installing this one would lose its settings. Reload the page to get the newer firmware, then try again." };
  const unidentified: Unidentified[] = [];
  if (!found) unidentified.push("chip");
  if (bot.flashBytes === null) unidentified.push("flash size");
  return { ok: true, unidentified };
}
