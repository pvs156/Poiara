/** Installs the universal firmware plus this design's settings over Web Serial. Never writes nvs (Wi-Fi, reminders). */
import type { ProjectDoc } from "@/model/project";
import { flash, FlashError, type Deps } from "@/flash/flasher";
import { FirmwareManifestSchema, overlapsNvs, sha256Hex, type FirmwareManifest } from "./manifest";
import { encodeSettings, settingsFor } from "./settings";

export const FIRMWARE_BASE = "/firmware/";
const CHANGED = "The firmware files changed while downloading. Reload the page and try again.";

export async function loadManifest(fetchFn: typeof fetch = fetch): Promise<FirmwareManifest | null> {
  try {
    const r = await fetchFn(`${FIRMWARE_BASE}manifest.json`, { cache: "no-cache" });
    if (!r.ok) return null;
    const parsed = FirmwareManifestSchema.safeParse(await r.json());
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export async function fetchImages(m: FirmwareManifest, fetchFn: typeof fetch = fetch): Promise<{ name: string; data: Uint8Array; address: number }[]> {
  const out = [];
  for (const img of m.images) {
    const r = await fetchFn(`${FIRMWARE_BASE}${img.file}`);
    if (!r.ok) throw new FlashError(`Couldn't download ${img.name}.bin (${r.status}).`, "Check your connection and try again.");
    const data = new Uint8Array(await r.arrayBuffer());
    if ((await sha256Hex(data)) !== img.sha256) throw new FlashError(`${img.name}.bin doesn't match the manifest.`, CHANGED);
    out.push({ name: img.name, data, address: img.offset });
  }
  return out;
}

export async function installFirmware(
  project: ProjectDoc,
  onProgress: (pct: number) => void,
  opts: { fetchFn?: typeof fetch; deps?: Deps; timeZone?: string } = {},
): Promise<void> {
  const m = await loadManifest(opts.fetchFn);
  if (!m) throw new FlashError("The firmware isn't available right now.", "Check your connection, reload the page and try again.");
  const images = [
    ...(await fetchImages(m, opts.fetchFn)),
    { name: "settings", data: encodeSettings(settingsFor(project, { timeZone: opts.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone })), address: m.settingsOffset },
  ];
  const bad = images.find((i) => overlapsNvs(i.address, i.data.length));
  if (bad) throw new FlashError(`The ${bad.name} image would overwrite the bot's saved Wi-Fi and reminders.`, "Reload the page and try again. If it keeps happening, tell us on GitHub.");
  await flash(images, onProgress, opts.deps);
}
