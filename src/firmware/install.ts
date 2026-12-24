/** Installs the universal firmware plus this design's settings over Web Serial. Never writes nvs (Wi-Fi, reminders). */
import type { ProjectDoc } from "@/model/project";
import { flash, FlashError, type Deps } from "@/flash/flasher";
import { normalizeMac } from "@/flash/deviceLink";
import { fitName, storedSettings } from "@/devices/logic";
import { StoredSettingsSchema, type DeviceOverrides, type StoredSettings } from "@/devices/types";
import { checkCompatibility, chipFamily, settingsFormatOf, type BoardFacts, type Unidentified } from "./compat";
import { FirmwareManifestSchema, imageFits, overlapsNvs, sha256Hex, type FirmwareManifest } from "./manifest";
import { changedOnBot, mergeSettings, ownValues, withLook } from "./merge";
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
    if (m.chip && !imageFits(img.name, data, m.chip)) throw new FlashError(`${img.name}.bin is not for the ${m.chip}.`, "The firmware on this site is for another board, so nothing was installed. Tell us on GitHub.");
    out.push({ name: img.name, data, address: img.offset });
  }
  return out;
}

/** Speech and voice need the bot's own key for the site. */
export function wantsDevice(p: ProjectDoc): boolean {
  return p.features.some((f) => f.enabled && (f.id === "speech" || f.id === "voice"));
}

/** A new device key from the site. "limit": it has given out all of today's. Null: it couldn't be asked, or gave none. */
export async function requestDeviceKey(fetchFn: typeof fetch, name: string): Promise<{ id: string; key: string } | "limit" | null> {
  try {
    const r = await fetchFn("/api/bots", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name }) });
    if (r.status === 429) return "limit";
    if (!r.ok) return null;
    const b = (await r.json()) as { id?: unknown; key?: unknown };
    return typeof b.id === "string" && typeof b.key === "string" && /^[A-Za-z0-9_-]{43}$/.test(b.key) ? { id: b.id, key: b.key } : null;
  } catch {
    return null;
  }
}

/** The board as the loader sees it; what it can't tell is listed as not identified. */
export type Board = Pick<BoardFacts, "chip" | "flashBytes"> & { unidentified: Unidentified[] };

/** What an install put on which bot. */
export type InstallResult = {
  /** Whether the bot kept its key, got a new one, or has none (nothing needs it, or the site couldn't give one). */
  device: "kept" | "new" | "none";
  /** No key, because the site had given out all of today's: tomorrow it can. */
  keyLimit: boolean;
  /** 12 upper-case hex digits, or null when the loader couldn't tell. */
  mac: string | null;
  /** What was written, without the device key and the server. */
  settings: StoredSettings;
  firmwareVersion: string;
  /** This firmware gives the bot its own address and takes settings over USB. */
  ownAddress: boolean;
  board: Board;
  /** Every written region was read back and matches what was sent. False when the loader can't read it back. */
  checked: boolean;
  /** The bot kept a name, time zone, blink or nod of its own. False when that was not asked, or it had none. */
  kept: boolean;
  /** Which of those four are the bot's own from now on. */
  own: DeviceOverrides;
  /** The settings found on the bot before the write, without the key and the server. Null when it had none. */
  backup: StoredSettings | null;
};

export type InstallOptions = {
  fetchFn?: typeof fetch;
  deps?: Deps;
  timeZone?: string;
  origin?: string;
  /** The design's name: what a bot with no name of its own is called. Default: the prompt. */
  name?: string;
  /** What the builder changed on the bot with this MAC. Kept, like what is found on the bot, unless `keepBot` says no. */
  overridesFor?: (mac: string | null) => DeviceOverrides;
  /** The settings last installed on the bot with this MAC. A value found on it that is still the same is the design's, not its own. */
  installedFor?: (mac: string | null) => StoredSettings | null;
  /** Whether this bot keeps its own name, time zone, blink and nod. Default: yes. */
  keepBot?: (mac: string | null) => boolean;
  /** The settings saved before an install on this bot that did not finish: they win over what it holds now. */
  backupFor?: (mac: string | null) => StoredSettings | null;
  /** A reason not to touch this bot, or null. Asked first, before anything is read from it. */
  refuse?: (mac: string | null) => string | null;
  /** The settings on this bot can't be read: a reason to stop before anything is written, or null to replace them unseen. Default: go on. */
  unread?: (mac: string | null) => string | null;
  /** The firmware version that was confirmed: another one is not installed. */
  version?: string;
  /** The board, once it passed the check. */
  onBoard?: (board: Board) => void;
  /** Called right before the first write. From here on the bot can be left half-written. */
  onWriting?: (w: { mac: string | null; version: string; backup: StoredSettings | null }) => void;
};

const NOTHING_WRITTEN = "Nothing was written.";

/** The firmware that has the identity module (firmware/poiara/ident_core.h) answers at poiara-xxxx.local. */
export const hasOwnAddress = (m: Pick<FirmwareManifest, "sourceFiles">): boolean => m.sourceFiles.includes("ident_core.h");

/**
 * Before any write: identifies the bot, checks that this firmware can run on it, and reads its settings partition.
 * A refusal ends there, and never asks the site for a key. A device key found on the bot is always kept (it lives
 * only there). Only a bot without one, whose design speaks or listens, asks the site for a new key. A key failure
 * never stops the install; a read failure only when `unread` says so.
 */
export async function installFirmware(
  project: ProjectDoc,
  onProgress: (pct: number) => void,
  opts: InstallOptions = {},
): Promise<InstallResult> {
  const fetchFn = opts.fetchFn ?? fetch;
  const m = await loadManifest(fetchFn);
  if (!m) throw new FlashError("The firmware isn't available right now.", "Check your connection, reload the page and try again.");
  if (opts.version && opts.version !== m.version) throw new FlashError(NOTHING_WRITTEN, `Newer firmware (${m.version}) came out since this page was opened. Reload the page to see what changed, then try again.`);
  const firmware = await fetchImages(m, fetchFn);
  const bad = [...firmware, { name: "settings", address: m.settingsOffset, data: { length: SETTINGS_SIZE } }].find((i) => overlapsNvs(i.address, i.data.length));
  if (bad) throw new FlashError(`The ${bad.name} image would overwrite the bot's saved Wi-Fi and reminders.`, "Reload the page and try again. If it keeps happening, tell us on GitHub.");
  const timeZone = opts.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  let planned!: Omit<InstallResult, "checked">;
  const { checked } = await flash(
    async (io) => {
      const mac = normalizeMac((await io.mac()) ?? "") || null;
      const refused = opts.refuse?.(mac);
      if (refused) throw new FlashError(NOTHING_WRITTEN, refused);
      // Not read again on this connection: the rest of a broken read could pass for a blank partition.
      const image = await io.readFlash(m.settingsOffset, SETTINGS_SIZE).catch(() => {
        const stop = opts.unread?.(mac);
        if (stop) throw new FlashError(NOTHING_WRITTEN, stop);
        return new Uint8Array(0); // counts as blank
      });
      const facts = { chip: chipFamily(io.chip) ? io.chip : null, flashBytes: await io.flashBytes() };
      const fits = checkCompatibility(m, { ...facts, settingsFormatOnBot: settingsFormatOf(image) });
      if (!fits.ok) throw new FlashError(NOTHING_WRITTEN, fits.reason);
      const board: Board = { ...facts, unidentified: fits.unidentified };
      opts.onBoard?.(board);

      const found = decodeSettings(image);
      const saved = opts.backupFor?.(mac) ?? null;
      const backup = saved ?? (found && StoredSettingsSchema.safeParse(found).data) ?? null;
      const remembered = opts.overridesFor?.(mac) ?? {};
      const keep = opts.keepBot?.(mac) ?? true;
      // With a backup from an install that broke, what the bot holds now may be what that install wrote.
      const its = keep ? { ...remembered, ...changedOnBot(saved ?? found, opts.installedFor?.(mac), remembered) } : {};
      const design = settingsFor(project, { timeZone, name: fitName(opts.name ?? "") || undefined });
      const settings = withLook(mergeSettings(design, its, keep), found ?? saved);

      let device = typeof found?.device === "string" && found.device ? found.device : null;
      let key: InstallResult["device"] = device ? "kept" : "none";
      let keyLimit = false;
      if (!device && wantsDevice(project)) {
        const given = await requestDeviceKey(fetchFn, settings.name);
        keyLimit = given === "limit";
        device = given === "limit" ? null : (given?.key ?? null);
        if (device) key = "new";
      }
      if (device) {
        settings.server = opts.origin ?? (typeof location === "undefined" ? undefined : location.origin);
        settings.device = device;
      }
      const images = [...firmware, { data: encodeSettings(settings), address: m.settingsOffset }];
      planned = {
        device: key, keyLimit, mac, settings: storedSettings(settings), firmwareVersion: m.version, ownAddress: hasOwnAddress(m), board, backup,
        kept: Object.keys(its).length > 0,
        own: keep ? ownValues(design, settings, remembered) : {},
      };
      opts.onWriting?.({ mac, version: m.version, backup });
      return images;
    },
    onProgress,
    opts.deps,
  );
  return { ...planned, checked };
}
