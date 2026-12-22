/** The settings backup file: what "Download settings backup" writes and "Restore" reads. Pure. */
import { z } from "zod";
import { EDITABLE_FIELDS, fitChanges, type Editable } from "./fields";
import { storedSettings, suffixOf } from "./logic";
import { StoredSettingsSchema, type DeviceRecord } from "./types";

const KIND = "poiara-settings-backup";
const VERSION = 1;
/** Far more than a backup can be: a bigger file is something else. */
export const BACKUP_MAX_BYTES = 64 * 1024;

const FileSchema = z.object({
  kind: z.literal(KIND),
  version: z.number(),
  robot: z.object({ name: z.string(), suffix: z.string() }).optional().catch(undefined),
  readAt: z.string().optional().catch(undefined),
  settings: StoredSettingsSchema,
});

/** The last settings read from the robot, as a file. Null before it was read. The key and the server are never in it, and the robot never sends its Wi-Fi details. */
export function backupText(r: DeviceRecord, savedAt: string): string | null {
  if (!r.lastRead) return null;
  return JSON.stringify({ kind: KIND, version: VERSION, robot: { name: r.nickname, suffix: suffixOf(r.mac) }, readAt: r.lastRead.at, savedAt, settings: storedSettings(r.lastRead.settings) }, null, 2);
}

export function backupName(r: DeviceRecord): string {
  const name = r.nickname.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return `poiara-${name ? `${name}-` : ""}${suffixOf(r.mac).toLowerCase()}-settings.json`;
}

export type BackupRead = { ok: true; from: { name: string; suffix: string } | null; readAt: string | null; values: Editable } | { ok: false; message: string };
const NOT_ONE = "This file is not a Poiara settings backup.";

/** Reads a backup file. Only the four settings that can change over USB come out, inside what the robot accepts. */
export function readBackup(text: string): BackupRead {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, message: NOT_ONE };
  }
  if (raw && typeof raw === "object" && (raw as { kind?: unknown }).kind === KIND && Number((raw as { version?: unknown }).version) > VERSION) return { ok: false, message: "This backup was made by a newer version of Poiara. Reload the page and try again." };
  const parsed = FileSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, message: NOT_ONE };
  const values = fitChanges(parsed.data.settings);
  if (EDITABLE_FIELDS.some((f) => values[f] === undefined)) return { ok: false, message: NOT_ONE };
  return { ok: true, from: parsed.data.robot ?? null, readAt: parsed.data.readAt ?? null, values: values as Editable };
}
