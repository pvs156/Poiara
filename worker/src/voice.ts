/**
 * POST /api/voice: the bot's push-to-talk recording → one of five commands, what to say, and the speech for it.
 * Audio and transcripts are used for this one request: never stored, never logged.
 */
import Anthropic from "@anthropic-ai/sdk";
import type { MessagesLike } from "../../src/ai/mapPrompt";
import type { Env } from "./env";
import { json } from "./guard";
import { allow } from "./rate";
import { botFromAuth } from "./bots";
import { speak, toBase64, transcribe } from "./ai";
import { interpretCommand, sayFor } from "./intent";

/** Voice requests a day: per bot, and for the whole site (Workers AI and Claude both cost). */
export const VOICE_LIMIT = { perBot: 30, site: 300 };
/** 8 s of 16 kHz mono 16-bit audio, plus the WAV header. */
export const MAX_WAV = 44 + 8 * 16000 * 2;
/** Past a limit, or when Workers AI can't answer: the bot plays this static clip. */
export const CANNED = { intent: "unknown", args: {}, say: "I can't talk right now, try again tomorrow.", audioUrl: "/voice/cant-talk.wav" };
const DAY = 24 * 3600;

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
    return json(CANNED, 503);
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
    const ok = (await allow(env.DB, `voice:bot:${bot.id}`, VOICE_LIMIT.perBot, DAY, deps.now)) && (await allow(env.DB, "voice:all", VOICE_LIMIT.site, DAY, deps.now));
    if (!ok) return json(CANNED, 429);
  } catch {
    return json(CANNED, 503);
  }
  if (!env.AI) return json(CANNED, 503);
  let transcript: string;
  try {
    transcript = await transcribe(env.AI, wav);
  } catch {
    return json(CANNED, 503);
  }
  const messages = deps.messages ?? (env.ANTHROPIC_API_KEY ? (new Anthropic({ apiKey: env.ANTHROPIC_API_KEY }).beta.messages as unknown as MessagesLike) : null);
  const intent = await interpretCommand(transcript, now, messages);
  const say = sayFor(intent, { now, next });
  const body = { intent: intent.intent, args: intent.args, say };
  try {
    return json({ ...body, audio: toBase64(await speak(env.AI, say)) });
  } catch {
    return json(body);
  }
}
