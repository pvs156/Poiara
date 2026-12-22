/** Installs the universal firmware plus this design's settings over Web Serial. Never writes nvs (Wi-Fi, reminders). */
import type { ProjectDoc } from "@/model/project";
import { flash, FlashError, type Deps } from "@/flash/flasher";
import { normalizeMac } from "@/flash/deviceLink";
import { fitName, storedSettings } from "@/devices/logic";
import type { DeviceOverrides, StoredSettings } from "@/devices/types";
import { FirmwareManifestSchema, overlapsNvs, sha256Hex, type FirmwareManifest } from "./manifest";
import { decodeSettings, encodeSettings, settingsFor, SETTINGS_SIZE } from "./settings";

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

/** Speech and voice need the bot's own key for the site. */
export function wantsDevice(p: ProjectDoc): boolean {
  return p.features.some((f) => f.enabled && (f.id === "speech" || f.id === "voice"));
}

/** A new device key from the site, or null if it can't give one (offline, over the limit). */
export async function requestDeviceKey(fetchFn: typeof fetch, name: string): Promise<{ id: string; key: string } | null> {
  try {
    const r = await fetchFn("/api/bots", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name }) });
    if (!r.ok) return null;
    const b = (await r.json()) as { id?: unknown; key?: unknown };
    return typeof b.id === "string" && typeof b.key === "string" && /^[A-Za-z0-9_-]{43}$/.test(b.key) ? { id: b.id, key: b.key } : null;
  } catch {
    return null;
  }
}

/** What an install put on which bot. */
export type InstallResult = {
  /** Whether the bot kept its key, got a new one, or has none (nothing needs it, or the site couldn't give one). */
  device: "kept" | "new" | "none";
  /** 12 upper-case hex digits, or null when the loader couldn't tell. */
  mac: string | null;
  /** What was written, without the device key and the server. */
  settings: StoredSettings;
  firmwareVersion: string;
  /** This firmware gives the bot its own address and takes settings over USB. */
  ownAddress: boolean;
};

export type InstallOptions = {
  fetchFn?: typeof fetch;
  deps?: Deps;
  timeZone?: string;
  origin?: string;
  /** The design's name: what a bot with no name of its own is called. Default: the prompt. */
  name?: string;
  /** What the builder changed on the bot with this MAC: it keeps those values. Asked once, before anything is written. */
  overridesFor?: (mac: string | null) => DeviceOverrides;
};

/** The firmware that has the identity module (firmware/poiara/ident_core.h) answers at poiara-xxxx.local. */
export const hasOwnAddress = (m: Pick<FirmwareManifest, "sourceFiles">): boolean => m.sourceFiles.includes("ident_core.h");

/**
 * Reads the bot's settings partition first: a device key found there is always kept (it lives only on the bot).
 * Only a bot without one, whose design speaks or listens, asks the site for a new key. A read or key failure never stops the install.
 */
export async function installFirmware(
  project: ProjectDoc,
  onProgress: (pct: number) => void,
  opts: InstallOptions = {},
): Promise<InstallResult> {
  const fetchFn = opts.fetchFn ?? fetch;
  const m = await loadManifest(fetchFn);
  if (!m) throw new FlashError("The firmware isn't available right now.", "Check your connection, reload the page and try again.");
  const firmware = await fetchImages(m, fetchFn);
  const bad = [...firmware, { name: "settings", address: m.settingsOffset, data: { length: SETTINGS_SIZE } }].find((i) => overlapsNvs(i.address, i.data.length));
  if (bad) throw new FlashError(`The ${bad.name} image would overwrite the bot's saved Wi-Fi and reminders.`, "Reload the page and try again. If it keeps happening, tell us on GitHub.");
  const timeZone = opts.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  let key: InstallResult["device"] = "none";
  let mac: string | null = null;
  let written: StoredSettings | null = null;
  await flash(
    async (io) => {
      mac = normalizeMac((await io.mac()) ?? "") || null;
      const own = opts.overridesFor?.(mac) ?? {};
      const name = own.name ?? (fitName(opts.name ?? "") || undefined);
      let device: string | undefined;
      try {
        const found = decodeSettings(await io.readFlash(m.settingsOffset, SETTINGS_SIZE))?.device;
        if (typeof found === "string" && found) device = found;
      } catch {
        // Unreadable counts as blank.
      }
      if (device) key = "kept";
      else if (wantsDevice(project)) {
        const issued = await requestDeviceKey(fetchFn, name ?? (project.prompt.trim().slice(0, 24) || "Poiara"));
        if (issued) {
          device = issued.key;
          key = "new";
        }
      }
      const server = opts.origin ?? (typeof location === "undefined" ? undefined : location.origin);
      const settings = settingsFor(project, { timeZone, name, tz: own.tz, blink: own.blink, nod: own.nod, ...(device ? { server, device } : {}) });
      written = storedSettings(settings);
      return [...firmware, { data: encodeSettings(settings), address: m.settingsOffset }];
    },
    onProgress,
    opts.deps,
  );
  return { device: key, mac, settings: written!, firmwareVersion: m.version, ownAddress: hasOwnAddress(m) };
}
