/**
 * POST /api/voice: the bot's push-to-talk recording → one of five commands, what to say, and the speech for it.
 * Audio and transcripts are used for this one request: never stored, never logged.
 */
import type { MessagesLike } from "../../src/ai/mapPrompt";
import type { Env } from "./env";
import { json } from "./guard";
import { allow, DAY } from "./rate";
import { botFromAuth } from "./bots";
import { toBase64, transcribe } from "./ai";
import { interpretCommand, sayFor } from "./intent";
import { plannerFor } from "./planner";
import { aiFailed, speakWithin } from "./speech";
import { logFailure, logLimit, watched } from "./watch";

/** Voice requests a day: per bot, and for the whole site (Workers AI and Claude both cost). */
export const VOICE_LIMIT = { perBot: 30, site: 300 };
/** 8 s of 16 kHz mono 16-bit audio, plus the WAV header. */
export const MAX_WAV = 44 + 8 * 16000 * 2;
/** Past a limit: the bot shows the words and plays this static clip, which says the same. */
export const CANNED = { intent: "unknown", args: {}, say: "I can't talk right now, try again tomorrow.", audioUrl: "/voice/cant-talk.wav" };
/** Something is down: no clip, since that one says "tomorrow". The bot shows the words and chimes. */
export const UNAVAILABLE = { intent: "unknown", args: {}, say: "I can't talk right now. Try again in a while." };

/** True for a 16 kHz, mono, 16-bit PCM WAV. */
function isVoiceWav(b: Uint8Array): boolean {
  if (b.length < 44) return false;
  const tag = (i: number) => String.fromCharCode(b[i], b[i + 1], b[i + 2], b[i + 3]);
  if (tag(0) !== "RIFF" || tag(8) !== "WAVE") return false;
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  for (let i = 12; i + 8 <= b.length; ) {
    const size = v.getUint32(i + 4, true);
    if (tag(i) === "fmt ") return i + 24 <= b.length && v.getUint16(i + 8, true) === 1 && v.getUint16(i + 10, true) === 1 && v.getUint32(i + 12, true) === 16000 && v.getUint16(i + 22, true) === 16;
    i += 8 + size + (size & 1);
  }
  return false;
}

function decodeNext(header: string | null): string | null {
  if (!header) return null;
  try {
    const s = atob(header.replace(/-/g, "+").replace(/_/g, "/"));
    const text = new TextDecoder().decode(Uint8Array.from(s, (c) => c.charCodeAt(0)));
    return /^\d{2}:\d{2} .+/.test(text) ? text.slice(0, 60) : null;
  } catch {
    return null;
  }
}

export async function handleVoice(req: Request, env: Env, deps: { messages?: MessagesLike; now?: number } = {}): Promise<Response> {
  if (req.method !== "POST") return json({ error: "method" }, 405);
  if (!(req.headers.get("content-type") ?? "").toLowerCase().startsWith("audio/wav")) return json({ error: "wav only" }, 415);
  let bot: { id: string } | null;
  try {
    bot = await botFromAuth(req, env.DB, deps.now);
  } catch {
    logFailure("database", "voice", { reason: "failed" });
    return json(UNAVAILABLE, 503);
  }
  if (!bot) return json({ error: "unknown bot" }, 401);
  if (Number(req.headers.get("content-length") ?? 0) > MAX_WAV) return json({ error: "too long" }, 413);
  const wav = new Uint8Array(await req.arrayBuffer());
  if (wav.length > MAX_WAV) return json({ error: "too long" }, 413);
  if (!isVoiceWav(wav)) return json({ error: "16 kHz mono WAV only" }, 400);
  const now = req.headers.get("x-poiara-time") ?? "";
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(now)) return json({ error: "time" }, 400);
  const next = decodeNext(req.headers.get("x-poiara-next"));

  try {
    if (!(await allow(env.DB, `voice:bot:${bot.id}`, VOICE_LIMIT.perBot, DAY, deps.now))) return json(CANNED, 429);
    if (!(await allow(env.DB, "voice:all", VOICE_LIMIT.site, DAY, deps.now))) {
      await logLimit(env.DB, "voice", deps.now);
      return json(CANNED, 429);
    }
  } catch {
    logFailure("database", "voice", { reason: "write" });
    return json(UNAVAILABLE, 503);
  }
  if (!env.AI) return json(UNAVAILABLE, 503);
  let transcript: string;
  try {
    transcript = await transcribe(env.AI, wav);
  } catch (e) {
    return json((await aiFailed(env.DB, e, "voice", deps.now)) === "limit" ? CANNED : UNAVAILABLE, 503);
  }
  const messages = deps.messages ?? plannerFor(env);
  const model = messages && watched(messages, "voice");
  const intent = await interpretCommand(transcript, now, model && model.messages);
  await model?.report(env.DB, model.fine(), deps.now);
  const say = sayFor(intent, { now, next });
  const body = { intent: intent.intent, args: intent.args, say };
  const speech = await speakWithin(env.AI, env.DB, req, bot.id, say, "voice", deps.now).catch(() => "down" as const);
  if (speech === "down") return json(body);
  return json(speech === "limit" ? { ...body, audioUrl: CANNED.audioUrl } : { ...body, audio: toBase64(speech) });
}
