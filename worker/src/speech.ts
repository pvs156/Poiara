/**
 * Text to speech, inside Workers AI's free day: 10,000 units, of which a spoken character takes 1.364. Counted in
 * characters, because that is what costs: a long reminder is worth many short ones.
 */
import { speak, type AiLike } from "./ai";
import { clientIp } from "./guard";
import { allow, DAY, spend, visitorKey } from "./rate";
import { isAllowance, logFailure, logLimit, record } from "./watch";

/** A day, for the whole site: reminders and spoken answers together. The rest of the free day is for hearing recordings. */
export const SPEECH_CHARS = 5500;
/** And for one bot, so it can't use up everyone's. */
export const BOT_SPEECH_CHARS = 1200;
/** And for one address, however many bots sign from it: they are free to make, so the bot's share alone stops nobody. */
export const VISITOR_SPEECH_CHARS = 2000;

/** The speech, or why there is none: a limit for today, or something that is down. */
export async function speakWithin(ai: AiLike, db: D1Database, req: Request, botId: string, text: string, route: string, now?: number): Promise<Uint8Array | "limit" | "down"> {
  if (!(await spend(db, `speech:bot:${botId}`, text.length, BOT_SPEECH_CHARS, DAY, now))) return "limit";
  if (!(await spend(db, `speech:visitor:${visitorKey(clientIp(req))}`, text.length, VISITOR_SPEECH_CHARS, DAY, now))) return "limit";
  if (!(await spend(db, "speech:all", text.length, SPEECH_CHARS, DAY, now))) {
    await logLimit(db, route, now);
    return "limit";
  }
  try {
    const wav = await speak(ai, text);
    await record(db, "voice", null, now);
    return wav;
  } catch (e) {
    return aiFailed(db, e, route, now);
  }
}

/** Workers AI didn't answer: its free day is spent, which is a limit, or it is down, which the owner should hear of. */
export async function aiFailed(db: D1Database, e: unknown, route: string, now?: number): Promise<"limit" | "down"> {
  if (isAllowance(e)) {
    if (await allow(db, "logged:allowance", 1, DAY, now).catch(() => false)) logFailure("limit", route, { reason: "allowance" });
    return "limit";
  }
  logFailure("voice", route, { reason: "down" });
  await record(db, "voice", { reason: "down" }, now);
  return "down";
}
