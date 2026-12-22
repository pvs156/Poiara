/** Turning the bot's answers (`hello` and `check.run`, over USB) into check results. Pure: the talking is done by the UI. */
import type { Hello } from "@/flash/deviceLink";

export type DeviceCheckId = "device.board" | "device.firmware" | "device.wifi" | "device.clock" | "device.button";
/** `seen` is for the screen only: it may name the board or its address, which are never saved with the design. */
export type Finding = { status: "pass" | "fail" | "recheck" | "unchecked"; seen?: string };
export type Findings = Partial<Record<DeviceCheckId, Finding>>;

/** The reply to `check.run`. A field the bot left out, or sent wrong, is missing: not sensed. */
export type DeviceRun = { wifi?: boolean; ip?: string; clockSynced?: boolean; time?: string; buttonPresses?: number; uptimeMs?: number };

export function parseRun(data: unknown): DeviceRun | null {
  if (!data || typeof data !== "object") return null;
  const d = data as Record<string, unknown>;
  const out: DeviceRun = {};
  const count = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;
  if (typeof d.wifi === "boolean") out.wifi = d.wifi;
  if (typeof d.ip === "string") out.ip = d.ip;
  if (typeof d.clockSynced === "boolean") out.clockSynced = d.clockSynced;
  if (typeof d.time === "string") out.time = d.time;
  if (count(d.buttonPresses)) out.buttonPresses = d.buttonPresses;
  if (count(d.uptimeMs)) out.uptimeMs = d.uptimeMs;
  return out;
}

export const NOT_ANSWERING = "Your bot isn't answering yet. If its screen shows the Wi-Fi setup, finish that first, then run the checks again.";

/** Why nothing could be asked, in words. None of these is a failed check. */
export function linkProblem(code: string): string {
  if (code === "timeout") return `${NOT_ANSWERING} A bot installed before these checks existed can't answer them: install it again.`;
  if (code === "no-write") return "This USB connection can only listen to the bot, so it can't be asked. Unplug the bot, plug it back in, and run the checks again.";
  if (code === "closed") return "The bot disconnected. Plug it back in and run the checks again.";
  if (code === "unknown-command") return "This bot's software is older than these checks. Install it again to use them.";
  return "The bot's answer didn't make sense. Unplug it, plug it back in, and run the checks again.";
}

/** The clock asks the internet for the time after a start; give it this long before calling it a failure. */
const CLOCK_GRACE_MS = 30_000;

function judgeVersion(hello: Hello, installVersion: string | null | undefined, settingsOld: boolean): Finding {
  if (hello.unset) return { status: "fail", seen: "The software is on the bot, but this design's settings are not." };
  if (installVersion === undefined) return { status: "unchecked", seen: `The bot runs ${hello.fw}. Comparing it with this app's version…` };
  if (installVersion === null) return { status: "unchecked", seen: `The bot runs ${hello.fw}. This app's own version couldn't be loaded to compare. Check your connection.` };
  if (hello.fw !== installVersion) return { status: "fail", seen: `The bot runs ${hello.fw}. This app installs ${installVersion}.` };
  if (settingsOld) return { status: "unchecked", seen: `Version ${hello.fw}, but the design changed since it was installed. Redo “Install the software” so the bot gets the new settings.` };
  return { status: "pass", seen: `Version ${hello.fw}.` };
}

/**
 * What the bot's answers say. `installVersion` is the version this app installs (undefined: still loading, null: not
 * known right now), `settingsOld` that the design changed since its install step was done,
 * `knownMac` the board this design was installed on (null: this browser has no record), `run` the check.run reply
 * (null: this software does not have it).
 */
export function judge(input: { hello: Hello; run: DeviceRun | null; installVersion: string | null | undefined; knownMac: string | null; settingsOld: boolean }): Findings {
  const { hello, run, installVersion, knownMac, settingsOld } = input;
  if (knownMac && knownMac !== hello.mac) {
    const other = "Not asked: this is a different board.";
    return {
      "device.board": { status: "fail", seen: `This is a different board (${hello.mac}) from the one you installed this design on (${knownMac}).` },
      "device.firmware": { status: "unchecked", seen: other },
      "device.wifi": { status: "unchecked", seen: other },
      "device.clock": { status: "unchecked", seen: other },
      "device.button": { status: "unchecked", seen: other },
    };
  }
  const board: Finding = knownMac
    ? { status: "pass", seen: `Board ${hello.mac}.` }
    : { status: "unchecked", seen: `This is board ${hello.mac}. This browser has no record of installing this design, so there is nothing to compare it with.` };
  const missing: Finding = { status: "unchecked", seen: run ? "The bot didn't say." : linkProblem("unknown-command") };
  const wifi: Finding = run?.wifi === undefined ? missing : run.wifi ? { status: "pass", seen: run.ip ? `Connected at ${run.ip}.` : "Connected." } : { status: "fail", seen: "The bot is not on Wi-Fi." };
  const clock: Finding =
    run?.clockSynced === undefined
      ? missing
      : run.clockSynced
        ? { status: "pass", seen: run.time ? `The bot's clock says ${/\d\d:\d\d/.exec(run.time)?.[0] ?? run.time}.` : "The clock is set." }
        : run.wifi !== false && run.uptimeMs !== undefined && run.uptimeMs < CLOCK_GRACE_MS
          ? { status: "unchecked", seen: "The bot has only just started and is still fetching the time. Run the checks again in a moment." }
          : { status: "fail", seen: "The clock has not set itself yet." };
  return { "device.board": board, "device.firmware": judgeVersion(hello, installVersion, settingsOld), "device.wifi": wifi, "device.clock": clock, "device.button": run?.buttonPresses === undefined ? missing : { status: "unchecked" } };
}
