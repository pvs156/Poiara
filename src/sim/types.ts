/** What the simulator works with. Pure types. */
import type { Behavior } from "@/model/v1/behavior";
import type { SimEvent } from "@/model/v1/sim";
import type { DisplayKind } from "@/firmware/settings";

/** The day (0 = Sunday) and the time on the bot's clock when the script begins. */
export type SimStart = { day: number; time: string };

/** What this bot can do, read from its settings image the way the firmware reads it. */
export type BotKit = {
  screen: DisplayKind | null;
  clock: boolean;
  face: boolean;
  /** Which part makes its sounds. */
  sound: "speaker" | "buzzer" | null;
  alarmSound: boolean;
  button: boolean;
  nod: { min: number; max: number } | null;
  reminders: boolean;
  speech: boolean;
  voice: boolean;
  /** Seconds between blinks. */
  blink: number;
};

/** The alert on the screen: a rule's message or alarm, or a reminder. */
export type SimAlert = { since: number; rule: boolean; alarm: boolean; /** Asked for with the button or at start-up: it sounds in quiet hours too. */ asked: boolean; /** Raised by a start-up rule: the screen shows the Wi-Fi message first. */ startup?: boolean; face: boolean; pages: string[] };

/** The bot at one moment. Times are virtual milliseconds from the start of the script. */
export type BotState = {
  power: "off" | "starting" | "on";
  /** Whether there is a Wi-Fi network around the bot. */
  wifi: boolean;
  /** Whether the bot joined it when it started. */
  online: boolean;
  clockSet: boolean;
  status: { text: string; until: number } | null;
  listening: boolean;
  alert: SimAlert | null;
  nodSince: number | null;
  /** The animated face smiles until then. */
  smileUntil: number;
  /** A smile drawn on a bot without the animated face. */
  drawnSmileUntil: number;
  reminders: { time: string; text: string }[];
};

/** One line the bot sends to the browser: `@evt <name> <json>`. `d` and `t` are there once its clock is set. */
export type TraceEvent = { d?: number; t?: string } & (
  /** `hash`: the short code of its rules and quiet hours (behaviorHash). Not there without any, or from older firmware. */
  | { name: "boot"; rules: number; hash?: string }
  | { name: "beh.fire"; rule: string }
  | { name: "alert.start"; from: "rule" | "reminder"; text: string; sound: boolean }
  | { name: "alert.stop" }
  | { name: "button" }
);

/** Something to hear or see for a moment. "beeps" is the buzzer's two-tone greeting and chime. */
export type Fx = "chime" | "beeps" | "beep" | "nod" | "smile";

export type SimEntry = {
  ms: number;
  kind: "power" | "wifi" | "clock" | "rule" | "skip" | "alert" | "button" | "reminder" | "voice" | "sound" | "motion";
  text: string;
  /** What a real bot would send at this point. */
  trace?: TraceEvent;
  fx?: Fx;
  /** The words the speaker would say. */
  speech?: string;
  /** The answer comes from Poiara's server on a real bot; here it is made up. */
  simulatedReply?: boolean;
  /** A timed rule that quiet hours held back. */
  skipped?: { ruleId: string; weekday: number; time: string };
};

export type Timeline = {
  start: SimStart;
  kit: BotKit;
  /** The rules and quiet hours the bot really has. */
  behavior: Behavior;
  /** The short code of those rules and quiet hours (behaviorHash), or null without any. */
  rulesHash: string | null;
  /** Each of the design's rules' number on the Behavior tab, by its id. */
  ruleNumbers: Record<string, number>;
  script: SimEvent[];
  /** Worked out up to here. */
  until: number;
  /** In order of time. */
  entries: SimEntry[];
  /** The bot's state from `ms` on, in order of time. The first is at 0. */
  frames: { ms: number; state: BotState }[];
};

/** What is on the screen: what mod_display.h draws. */
export type ScreenView =
  | { kind: "none" }
  | { kind: "off" }
  | { kind: "status"; text: string }
  | { kind: "alert"; title: string; text: string; face: boolean }
  | { kind: "smile" }
  | { kind: "home"; face: boolean; happy: boolean; /** The time or "syncing time...", or null without a clock. */ clock: string | null; /** A short line at the top. */ note: string };
