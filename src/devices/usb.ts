/**
 * What the browser says to a robot over the device link (src/flash/deviceLink.ts), and how its answers read in plain
 * words. Every exchange starts with hello, so nothing is read from or sent to a robot other than the one that was
 * meant. No React and no stores: the caller records what comes back.
 */
import type { DeviceLink, LinkReply } from "@/flash/deviceLink";
import { fitChanges, type Editable } from "./fields";
import { StoredSettingsSchema, type StoredSettings } from "./types";

export const SILENT = "Your bot isn't answering yet. If its screen shows the Wi-Fi setup, finish that first, then try again.";
const UNPLUGGED = "The robot was unplugged. Plug it in and try again.";
const OLDER = "This robot runs older firmware that can't share its settings. Install again from the build guide to update it.";
const NOT_SET_UP = "This robot isn't set up yet. Install a design on it from the build guide first.";

type Waits = { tryMs?: number; totalMs?: number; setMs?: number };
type Other = { kind: "other"; mac: string; fw: string };
type Failed = { kind: "failed"; message: string };
export type RobotCheck = { kind: "ok"; mac: string; fw: string; settings: StoredSettings | null; /** Why there are no settings, or null. */ note: string | null } | Other | Failed;
export type SettingsSent = { kind: "ok"; mac: string; values: Partial<Editable> } | Other | Failed;

function why(r: Extract<LinkReply<unknown>, { ok: false }>): string {
  if (r.code === "timeout") return SILENT;
  if (r.code === "closed") return UNPLUGGED;
  if (r.code === "no-write") return "This USB port can only be listened to. Plug the robot into another port or cable and try again.";
  if (r.code === "not-set-up") return NOT_SET_UP;
  if (r.code === "unknown-command") return OLDER;
  if (r.code === "save-failed") return "The robot couldn't save the change, so it kept what it had. Unplug it, plug it back in, and try again.";
  return `The robot refused: ${r.message || r.code}.`;
}

/** Who is plugged in, and its settings. `expected` is the MAC of the robot that was meant, or null for any. */
export async function checkRobot(link: DeviceLink, expected: string | null, waits: Waits = {}): Promise<RobotCheck> {
  const hello = await link.hello({ tryMs: waits.tryMs, totalMs: waits.totalMs });
  if (!hello.ok) return { kind: "failed", message: why(hello) };
  const { mac, fw, unset } = hello.data;
  if (expected && mac !== expected) return { kind: "other", mac, fw };
  if (unset) return { kind: "ok", mac, fw, settings: null, note: NOT_SET_UP };
  const got = await link.request("settings.get");
  if (!got.ok) return got.code === "closed" ? { kind: "failed", message: UNPLUGGED } : { kind: "ok", mac, fw, settings: null, note: got.code === "unknown-command" ? OLDER : "The robot answered, but its settings couldn't be read. Try again." };
  const settings = StoredSettingsSchema.safeParse(got.data);
  return settings.success ? { kind: "ok", mac, fw, settings: settings.data, note: null } : { kind: "ok", mac, fw, settings: null, note: "The robot answered, but its settings couldn't be read. Try again." };
}

/**
 * Sends new settings to the robot with this MAC, and to no other. Only name, time zone, blink and nod ever go out.
 * `values` in the answer are what the robot says it now holds, for the fields that were sent.
 */
export async function sendSettings(link: DeviceLink, mac: string, changes: Partial<Editable>, waits: Waits = {}): Promise<SettingsSent> {
  const send = fitChanges(changes);
  if (!Object.keys(send).length) return { kind: "failed", message: "There is nothing to change." };
  const hello = await link.hello({ tryMs: waits.tryMs, totalMs: waits.totalMs });
  if (!hello.ok) return { kind: "failed", message: why(hello) };
  if (hello.data.mac !== mac) return { kind: "other", mac: hello.data.mac, fw: hello.data.fw };
  const r = await link.request<Partial<Editable>>("settings.set", send, { timeoutMs: waits.setMs ?? 5000 });
  if (!r.ok) {
    // Sent, but never confirmed: it may have arrived.
    if (r.code === "timeout" || r.code === "closed") return { kind: "failed", message: "The robot didn't confirm the change, so it may or may not have it. Press Check over USB to see." };
    return { kind: "failed", message: why(r) };
  }
  const holds = fitChanges(r.data);
  return { kind: "ok", mac, values: Object.fromEntries((Object.keys(send) as (keyof Editable)[]).map((k) => [k, holds[k] ?? send[k]])) };
}
