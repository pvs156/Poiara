/**
 * A physical bot this browser has installed. Pure types for src/stores/devices.ts. Owner: stream I.
 * A device is identified by its chip MAC. Records never sync to the account and never enter a project file.
 */
import { z } from "zod";
import { DesignSnapshotSchema } from "@/model/v1/revision";
import { soft, softArray } from "@/model/v1/soft";
import type { BotSettings } from "@/firmware/settings";

/** 12 upper-case hex digits, no separators (normalizeMac in src/flash/deviceLink.ts). */
export const MacSchema = z.string().regex(/^[0-9A-F]{12}$/);

/** A bot's settings as kept in the browser: never the device key, never the server. */
export type StoredSettings = Omit<BotSettings, "device" | "server">;
const Nod = z.object({ min: z.number(), max: z.number(), every: z.number() });
/** Loose on purpose: fields a later settings image adds are kept. `device` and `server` are always dropped. */
export const StoredSettingsSchema: z.ZodType<StoredSettings> = z
  .looseObject({
    features: z.array(z.string()),
    pins: z.looseObject({ sda: z.number(), scl: z.number(), buzzer: z.number(), button: z.number(), servo: z.number() }),
    tz: z.string(),
    name: z.string(),
    nod: Nod,
    blink: z.number(),
  })
  .transform((s) => {
    const out: Record<string, unknown> = { ...s };
    delete out.device;
    delete out.server;
    return out as StoredSettings;
  });

export const DeviceOverridesSchema = z.object({ name: z.string().optional(), /** POSIX TZ string. */ tz: z.string().optional(), blink: z.number().optional(), nod: Nod.optional() });
export type DeviceOverrides = z.infer<typeof DeviceOverridesSchema>;

const SettingsAt = z.object({ settings: StoredSettingsSchema, at: z.string() });

const Installed = z.object({ revision: z.string(), snapshot: DesignSnapshotSchema, settings: StoredSettingsSchema, firmwareVersion: z.string(), at: z.string() });

export const DeviceRecordSchema = z.object({
  mac: MacSchema,
  nickname: z.string(),
  /** The design last installed on it, if it is still known. Deleting a design does not delete its robot. */
  designId: z.string().nullable(),
  installed: Installed.nullable(),
  /** The version of the same project it had before `installed`: the way back after an update. */
  previous: soft(Installed),
  /** What the builder changed on this robot, kept across reinstalls. */
  overrides: DeviceOverridesSchema,
  /** The settings found on the bot before the last install. */
  backup: SettingsAt.nullable(),
  lastContactAt: z.string().nullable(),
  /** The settings last read from the bot over USB. */
  lastRead: SettingsAt.nullable(),
  /** The design's name at the last install: still shown when the design has been deleted. */
  designName: soft(z.string()),
  /** The named zone (IANA) picked for this robot. Only a label: the robot itself keeps the rule in its settings. */
  zone: soft(z.string()),
  /** Its firmware answers at its own address (poiara-xxxx.local) and to settings.get and settings.set. */
  ownAddress: soft(z.boolean()),
  /** The firmware version the robot itself last reported over USB. */
  reportedFirmware: soft(z.string()),
});
export type DeviceRecord = z.infer<typeof DeviceRecordSchema>;

/** An install that started writing and has not finished. Everything a retry needs, after a reload too. */
export const PendingInstallSchema = z.object({
  /** "" when the installer could not tell which robot it was. */
  mac: z.string(),
  version: z.string(),
  startedAt: z.string(),
  designId: soft(z.string()),
  designName: soft(z.string()),
  /** The design that was being installed. */
  snapshot: soft(DesignSnapshotSchema),
  timeZone: soft(z.string()),
  /** Whether the bot was to keep its own name, time zone, blink and nod. */
  keep: soft(z.boolean()),
  /** The settings found on the bot before the first write. */
  backup: soft(SettingsAt),
});
export type PendingInstall = z.infer<typeof PendingInstallSchema>;

export const MAX_DEVICES = 200;
export const DevicesStateSchema = z.object({ devices: softArray(DeviceRecordSchema, MAX_DEVICES), pending: PendingInstallSchema.nullable().catch(null) });
export type DevicesState = z.infer<typeof DevicesStateSchema>;
export const EMPTY_DEVICES: DevicesState = { devices: [], pending: null };
