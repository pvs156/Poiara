/**
 * Which of the five voice commands a transcript is, via Claude when it can and the rules otherwise.
 * Times resolve against the bot's own clock, so "at 3" means the next 3 o'clock.
 */
import type { MessagesLike } from "../../src/ai/mapPrompt";

export type Intent =
  | { intent: "remind"; args: { time: string; text: string } }
  | { intent: "time" | "next_reminder" | "cancel_last" | "say_hi" | "unknown"; args: Record<string, never>; reason?: "time" };

const INTENTS = ["remind", "time", "next_reminder", "cancel_last", "say_hi", "unknown"] as const;
/** The bot keeps 47 characters of a reminder's text. */
const MAX_TEXT = 47;

const pad = (n: number) => String(n).padStart(2, "0");
const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** The next HH:MM after `now` for the time as said, or null if no such time exists. */
export function resolveTime(h: number, m: number, ampm: "am" | "pm" | null, now: string): string | null {
  if (!Number.isInteger(h) || !Number.isInteger(m) || h < 0 || h > 23 || m < 0 || m > 59) return null;
  let candidates: number[];
  if (ampm) {
    if (h < 1 || h > 12) return null;
    candidates = [(h % 12) + (ampm === "pm" ? 12 : 0)];
  } else if (h <= 12) {
    candidates = [h % 12, (h % 12) + 12];
  } else {
    candidates = [h];
  }
  const n = minutes(now);
  const until = (hh: number) => ((hh * 60 + m - n + 1440) % 1440) || 1440;
  const best = candidates.reduce((a, b) => (until(b) < until(a) ? b : a));
  return `${pad(best)}:${pad(m)}`;
}

const WORD_HOURS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, noon: 12 };

const UNKNOWN: Intent = { intent: "unknown", args: {} };
const DIDNT_CATCH: Intent = { intent: "unknown", args: {}, reason: "time" };

export function intentRules(transcript: string, now: string): Intent {
  const t = transcript.toLowerCase().replace(/[^a-z0-9: ']/g, " ").replace(/\s+/g, " ").trim();
  const r = /\bremind me (?:at|for) ([0-9]{1,2}|[a-z]+)(?::([0-9]{2}))?(?: ?(a ?m|p ?m))?(?: o'clock)? (?:to|that|about) (.+)$/.exec(t);
  if (r) {
    const h = /^[0-9]+$/.test(r[1]) ? Number(r[1]) : WORD_HOURS[r[1]];
    const time = h === undefined ? null : resolveTime(h, r[2] ? Number(r[2]) : 0, r[3] ? (r[3][0] as "a" | "p") === "a" ? "am" : "pm" : null, now);
    const text = r[4].trim().slice(0, MAX_TEXT);
    return time && text ? { intent: "remind", args: { time, text } } : DIDNT_CATCH;
  }
  if (/\bremind me\b/.test(t)) return DIDNT_CATCH;
  if (/\bnext reminder\b/.test(t)) return { intent: "next_reminder", args: {} };
  if (/\bcancel\b/.test(t)) return { intent: "cancel_last", args: {} };
  if (/\bwhat(?:'s| is)? (?:the )?time\b/.test(t) || /\bwhat time\b/.test(t)) return { intent: "time", args: {} };
  if (/\b(?:say )?(?:hi|hello|hey)\b/.test(t)) return { intent: "say_hi", args: {} };
  return UNKNOWN;
}

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["intent", "hour", "minute", "ampm", "text"],
  properties: {
    intent: { type: "string", enum: [...INTENTS] },
    hour: { type: ["integer", "null"] },
    minute: { type: ["integer", "null"] },
    ampm: { type: ["string", "null"], enum: ["am", "pm", null] },
    text: { type: ["string", "null"] },
  },
};

const SYSTEM = `You read one spoken command to a small desk robot and pick exactly one intent:
remind (set a reminder: give the hour and minute as said, ampm only if said, and what to remind about in "text"),
time (asks the time), next_reminder (asks for the next reminder), cancel_last (cancel the reminder just set),
say_hi (a greeting), unknown (anything else). Leave fields that don't apply null.`;

/** The bot waits 15 s for the whole reply (speech to text, this, then speech): a slow Claude falls back to the rules. */
const CLAUDE_REQUEST = { timeout: 6000, maxRetries: 0 };

export async function interpretCommand(transcript: string, now: string, messages: MessagesLike | null): Promise<Intent> {
  if (!messages) return intentRules(transcript, now);
  try {
    const res = (await messages.create({
      model: "claude-opus-5-5",
      max_tokens: 400,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA } },
      system: SYSTEM,
      messages: [{ role: "user", content: `The robot's clock says ${now}. The command: ${transcript.slice(0, 500)}` }],
    }, CLAUDE_REQUEST)) as { stop_reason: string; content: { type: string; text?: string }[] };
    if (res.stop_reason !== "end_turn") return intentRules(transcript, now);
    const text = res.content.find((b) => b.type === "text")?.text;
    if (!text) return intentRules(transcript, now);
    const raw = JSON.parse(text) as { intent: string; hour: number | null; minute: number | null; ampm: "am" | "pm" | null; text: string | null };
    if (!(INTENTS as readonly string[]).includes(raw.intent)) return intentRules(transcript, now);
    if (raw.intent === "remind") {
      const time = raw.hour === null ? null : resolveTime(raw.hour, raw.minute ?? 0, raw.ampm === "am" || raw.ampm === "pm" ? raw.ampm : null, now);
      const what = (raw.text ?? "").trim().slice(0, MAX_TEXT);
      return time && what ? { intent: "remind", args: { time, text: what } } : DIDNT_CATCH;
    }
    return { intent: raw.intent as Exclude<Intent["intent"], "remind">, args: {} };
  } catch {
    return intentRules(transcript, now);
  }
}

/** "15:00" → "3:00 PM". */
function clock12(hhmm: string): string {
  const h = Number(hhmm.slice(0, 2));
  return `${h % 12 || 12}:${hhmm.slice(3, 5)} ${h < 12 ? "AM" : "PM"}`;
}

/** What the bot says back. `next` is the bot's next reminder as "HH:MM text". */
export function sayFor(i: Intent, ctx: { now: string; next: string | null }): string {
  switch (i.intent) {
    case "remind":
      return `Okay, I'll remind you at ${clock12(i.args.time)} to ${i.args.text}.`;
    case "time":
      return `It's ${clock12(ctx.now)}.`;
    case "next_reminder": {
      const m = ctx.next ? /^(\d{2}:\d{2}) (.+)$/.exec(ctx.next) : null;
      return m ? `Your next reminder is at ${clock12(m[1])}: ${m[2]}.` : "You have no reminders.";
    }
    case "cancel_last":
      return "Okay, I've cancelled your last reminder.";
    case "say_hi":
      return "Hi there!";
    default:
      return i.reason === "time" ? "Sorry, I didn't catch the time." : "Sorry, I can only do reminders and the time.";
  }
}
