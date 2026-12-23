import { describe, it, expect, vi, afterEach } from "vitest";
import worker from "../../worker/src/index";
import { handleBots, hashKey } from "../../worker/src/bots";
import { handleVoice, VOICE_LIMIT, MAX_WAV, CANNED } from "../../worker/src/voice";
import { handleTts, TTS_LIMIT, TTS_SITE_LIMIT } from "../../worker/src/tts";
import { STT_MODEL, TTS_MODEL, type AiLike } from "../../worker/src/ai";
import { cannedRequest } from "../../scripts/make-canned-voice";
import { fakeD1 } from "./d1fake";

const ORIGIN = "https://poiara.example.workers.dev";
type DB = ReturnType<typeof fakeD1>;
const RIFF = new Uint8Array([0x52, 0x49, 0x46, 0x46, 4, 0, 0, 0, 0x57, 0x41, 0x56, 0x45]);

function wav({ seconds, rate = 16000, channels = 1, bits = 16 }: { seconds: number; rate?: number; channels?: number; bits?: number }): Uint8Array {
  const data = Math.round(seconds * rate) * channels * (bits / 8);
  const b = new Uint8Array(44 + data);
  const v = new DataView(b.buffer);
  b.set([0x52, 0x49, 0x46, 0x46], 0);
  v.setUint32(4, 36 + data, true);
  b.set([0x57, 0x41, 0x56, 0x45, 0x66, 0x6d, 0x74, 0x20], 8);
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, channels, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * channels * (bits / 8), true);
  v.setUint16(32, channels * (bits / 8), true);
  v.setUint16(34, bits, true);
  b.set([0x64, 0x61, 0x74, 0x61], 36);
  v.setUint32(40, data, true);
  return b;
}

/** A fake Workers AI: whisper hears `heard.text`, aura answers with a tiny WAV. */
function fakeAi(heard = { text: "what time is it" }) {
  const run = vi.fn(async (model: string) => (model === STT_MODEL ? { text: heard.text } : model === TTS_MODEL ? RIFF : null));
  return { run } as AiLike & { run: typeof run };
}
const envWith = (db: DB, ai?: AiLike) => ({ DB: db as never, ASSETS: { fetch: vi.fn(async () => new Response("asset")) } as never, AI: ai });

async function newKey(db: DB, ip = "1.2.3.4"): Promise<string> {
  const r = await handleBots(new Request(ORIGIN + "/api/bots", { method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": ip }, body: "{}" }), envWith(db));
  return ((await r.json()) as { key: string }).key;
}
async function insertKey(db: DB, n: number): Promise<string> {
  const key = String(n).padStart(43, "k");
  db.raw.prepare("INSERT INTO bots (id, key_hash, name, created_at, last_seen) VALUES (?, ?, '', '', '')").run(`bot-${n}`, await hashKey(key));
  return key;
}
const voiceReq = (body: Uint8Array, key: string, headers: Record<string, string> = {}) =>
  new Request(ORIGIN + "/api/voice", { method: "POST", headers: { "content-type": "audio/wav", authorization: `Bot ${key}`, "x-poiara-time": "14:05", ...headers }, body });
const ttsReq = (body: unknown, key: string) =>
  new Request(ORIGIN + "/api/tts", { method: "POST", headers: { "content-type": "application/json", authorization: `Bot ${key}` }, body: JSON.stringify(body) });
const b64url = (s: string) => btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

afterEach(() => vi.restoreAllMocks());

describe("POST /api/voice", () => {
  it("answers the five commands with say and audio", async () => {
    const db = fakeD1();
    const key = await newKey(db);
    const heard = { text: "" };
    const e = envWith(db, fakeAi(heard));
    const cases: [string, string, Record<string, unknown>?][] = [
      ["Remind me at 3 to stretch.", "remind", { time: "15:00", text: "stretch" }],
      ["What time is it?", "time"],
      ["What's my next reminder?", "next_reminder"],
      ["Cancel that.", "cancel_last"],
      ["Say hi!", "say_hi"],
    ];
    for (const [text, intent, args] of cases) {
      heard.text = text;
      const r = await handleVoice(voiceReq(wav({ seconds: 1 }), key, { "x-poiara-next": b64url("15:00 stretch") }), e);
      expect(r.status, text).toBe(200);
      const body = (await r.json()) as { intent: string; args: unknown; say: string; audio: string };
      expect(body.intent).toBe(intent);
      if (args) expect(body.args).toEqual(args);
      expect(body.say.length).toBeGreaterThan(0);
      expect(atob(body.audio).slice(0, 4)).toBe("RIFF");
    }
  });
  it("says the next reminder from the bot's header", async () => {
    const db = fakeD1();
    const r = await handleVoice(voiceReq(wav({ seconds: 1 }), await newKey(db), { "x-poiara-next": b64url("15:00 stretch") }), envWith(db, fakeAi({ text: "what's my next reminder" })));
    expect(((await r.json()) as { say: string }).say).toBe("Your next reminder is at 3:00 PM: stretch.");
  });
  it("refuses a bad key with 401 and a non-WAV body with 415", async () => {
    const db = fakeD1();
    const e = envWith(db, fakeAi());
    const r = await handleVoice(voiceReq(wav({ seconds: 1 }), "x".repeat(43)), e);
    expect(r.status).toBe(401);
    expect(await r.json()).toEqual({ error: "unknown bot" });
    const key = await newKey(db);
    expect((await handleVoice(new Request(ORIGIN + "/api/voice", { method: "POST", headers: { "content-type": "text/plain", authorization: `Bot ${key}`, "x-poiara-time": "14:05" }, body: "hi" }), e)).status).toBe(415);
    expect((await handleVoice(new Request(ORIGIN + "/api/voice"), e)).status).toBe(405);
  });
  it("refuses audio over 8 s with 413 and the wrong format with 400", async () => {
    const db = fakeD1();
    const key = await newKey(db);
    const e = envWith(db, fakeAi());
    expect(MAX_WAV).toBe(44 + 256000);
    const long = await handleVoice(voiceReq(wav({ seconds: 8.1 }), key), e);
    expect(long.status).toBe(413);
    expect(await long.json()).toEqual({ error: "too long" });
    const fast = await handleVoice(voiceReq(wav({ rate: 44100, seconds: 1 }), key), e);
    expect(fast.status).toBe(400);
    expect(await fast.json()).toEqual({ error: "16 kHz mono WAV only" });
    expect((await handleVoice(voiceReq(wav({ seconds: 1, channels: 2 }), key), e)).status).toBe(400);
    expect((await handleVoice(voiceReq(new Uint8Array(100), key), e)).status).toBe(400);
  });
  it("needs the bot's clock", async () => {
    const db = fakeD1();
    const r = await handleVoice(new Request(ORIGIN + "/api/voice", { method: "POST", headers: { "content-type": "audio/wav", authorization: `Bot ${await newKey(db)}` }, body: wav({ seconds: 1 }) }), envWith(db, fakeAi()));
    expect(r.status).toBe(400);
  });
  it("the 31st request from one bot gets the canned clip", async () => {
    const db = fakeD1();
    const key = await newKey(db);
    const ai = fakeAi();
    const e = envWith(db, ai);
    for (let i = 0; i < VOICE_LIMIT.perBot; i++) expect((await handleVoice(voiceReq(wav({ seconds: 0.2 }), key), e)).status).toBe(200);
    const calls = ai.run.mock.calls.length;
    const r = await handleVoice(voiceReq(wav({ seconds: 0.2 }), key), e);
    expect(r.status).toBe(429);
    expect(await r.json()).toMatchObject({ say: "I can't talk right now, try again tomorrow.", audioUrl: "/voice/cant-talk.wav" });
    expect(ai.run.mock.calls.length).toBe(calls);
  });
  it("caps voice at 300 a day site-wide", async () => {
    const db = fakeD1();
    const e = envWith(db, fakeAi());
    const keys = await Promise.all(Array.from({ length: 11 }, (_, i) => insertKey(db, i)));
    let n = 0;
    for (const key of keys.slice(0, 10)) for (let i = 0; i < VOICE_LIMIT.perBot; i++, n++) expect((await handleVoice(voiceReq(wav({ seconds: 0.1 }), key), e)).status).toBe(200);
    expect(n).toBe(VOICE_LIMIT.site);
    expect((await handleVoice(voiceReq(wav({ seconds: 0.1 }), keys[10]), e)).status).toBe(429);
  }, 60000);
  it("Workers AI's free day being spent gives the canned clip, never a bare 500", async () => {
    const db = fakeD1();
    const r = await handleVoice(voiceReq(wav({ seconds: 1 }), await newKey(db)), envWith(db, { run: async () => { throw new Error("4006: daily free allocation exceeded"); } }));
    expect(r.status).toBe(503);
    expect(await r.json()).toMatchObject({ audioUrl: "/voice/cant-talk.wav" });
    expect(CANNED).toEqual({ intent: "unknown", args: {}, say: "I can't talk right now, try again tomorrow.", audioUrl: "/voice/cant-talk.wav" });
  });
  it("no AI binding says that it is not available, never a bare 500", async () => {
    const db = fakeD1();
    const r = await handleVoice(voiceReq(wav({ seconds: 1 }), await newKey(db)), envWith(db));
    expect(r.status).toBe(503);
    expect(await r.json()).toMatchObject({ intent: "unknown", say: "I can't talk right now. Try again in a while." });
  });
  it("speech failing after the command still answers, without audio", async () => {
    const db = fakeD1();
    const ai = { run: async (m: string) => { if (m === STT_MODEL) return { text: "say hi" }; throw new Error("tts down"); } };
    const r = await handleVoice(voiceReq(wav({ seconds: 1 }), await newKey(db)), envWith(db, ai));
    expect(r.status).toBe(200);
    const body = (await r.json()) as Record<string, unknown>;
    expect(body).toMatchObject({ intent: "say_hi", say: "Hi there!" });
    expect(body.audio).toBeUndefined();
  });
  it("never logs the transcript", async () => {
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
    const db = fakeD1();
    const key = await newKey(db);
    await handleVoice(voiceReq(wav({ seconds: 1 }), key), envWith(db, fakeAi({ text: "remind me at 3 to stretch" })));
    await handleVoice(voiceReq(wav({ seconds: 1 }), key), envWith(db, { run: async (m: string) => { if (m === STT_MODEL) return { text: "remind me at 3 to stretch" }; throw new Error("stretch"); } }));
    for (const s of spies) for (const call of s.mock.calls) expect(JSON.stringify(call)).not.toContain("stretch");
  });
  it("is routed by the Worker", async () => {
    const db = fakeD1();
    expect((await worker.fetch(voiceReq(wav({ seconds: 1 }), await newKey(db)), envWith(db, fakeAi()) as never, {} as never)).status).toBe(200);
  });
});

describe("POST /api/tts", () => {
  it("tts: ≤200 characters, 50 a day, wav back", async () => {
    const db = fakeD1();
    const key = await newKey(db);
    const e = envWith(db, fakeAi());
    expect((await handleTts(ttsReq({ text: "x".repeat(201) }, key), e)).status).toBe(400);
    expect((await handleTts(ttsReq({ text: "" }, key), e)).status).toBe(400);
    expect((await handleTts(ttsReq({ text: "hi" }, "y".repeat(43)), e)).status).toBe(401);
    const ok = await handleTts(ttsReq({ text: "stretch" }, key), e);
    expect(ok.status).toBe(200);
    expect(ok.headers.get("content-type")).toBe("audio/wav");
    expect(new TextDecoder().decode((await ok.arrayBuffer()).slice(0, 4))).toBe("RIFF");
    for (let i = 1; i < TTS_LIMIT; i++) expect((await handleTts(ttsReq({ text: "stretch" }, key), e)).status).toBe(200);
    const over = await handleTts(ttsReq({ text: "stretch" }, key), e);
    expect(over.status).toBe(429);
    expect(await over.json()).toEqual({ error: "limit" });
  });
  it("caps tts site-wide too, whatever the number of keys", async () => {
    const db = fakeD1();
    const e = envWith(db, fakeAi());
    const bots = Math.ceil(TTS_SITE_LIMIT / TTS_LIMIT);
    const keys = await Promise.all(Array.from({ length: bots + 1 }, (_, i) => insertKey(db, i)));
    let n = 0;
    for (const key of keys.slice(0, bots)) for (let i = 0; i < TTS_LIMIT && n < TTS_SITE_LIMIT; i++, n++) expect((await handleTts(ttsReq({ text: "a" }, key), e)).status).toBe(200);
    const r = await handleTts(ttsReq({ text: "a" }, keys[bots]), e);
    expect(r.status).toBe(429);
    expect(await r.json()).toEqual({ error: "limit" });
  }, 60000);
  it("tts: AI failure is 503 so the bot falls back to the chime", async () => {
    const db = fakeD1();
    const r = await handleTts(ttsReq({ text: "stretch" }, await newKey(db)), envWith(db, { run: async () => { throw new Error("down"); } }));
    expect(r.status).toBe(503);
    expect(await r.json()).toEqual({ error: "unavailable" });
  });
  it("accepts a stream or base64 audio from Workers AI", async () => {
    const db = fakeD1();
    const key = await newKey(db);
    const stream = { run: async () => new Response(RIFF).body };
    expect((await handleTts(ttsReq({ text: "a" }, key), envWith(db, stream as never))).status).toBe(200);
    const b64 = { run: async () => ({ audio: btoa(String.fromCharCode(...RIFF)) }) };
    expect((await handleTts(ttsReq({ text: "a" }, key), envWith(db, b64))).status).toBe(200);
    const junk = { run: async () => new Uint8Array([1, 2, 3, 4, 5]) };
    expect((await handleTts(ttsReq({ text: "a" }, key), envWith(db, junk))).status).toBe(503);
  });
  it("is routed by the Worker", async () => {
    const db = fakeD1();
    expect((await worker.fetch(ttsReq({ text: "hi" }, await newKey(db)), envWith(db, fakeAi()) as never, {} as never)).status).toBe(200);
  });
});

describe("the canned clip", () => {
  it("the canned clip request names the aura model and the exact sentence", () => {
    const r = cannedRequest("acc");
    expect(r.url).toBe("https://api.cloudflare.com/client/v4/accounts/acc/ai/run/@cf/deepgram/aura-1");
    expect(JSON.parse(r.body).text).toBe("I can't talk right now, try again tomorrow.");
  });
});
