/** Speech stays inside Workers AI's free day, one bot can't use it up, and a limit is only named when it is the reason. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { STT_MODEL } from "../../worker/src/ai";
import { hashKey } from "../../worker/src/bots";
import { handleHealth } from "../../worker/src/health";
import { BOT_SPEECH_CHARS, SPEECH_CHARS, VISITOR_SPEECH_CHARS } from "../../worker/src/speech";
import { handleTts } from "../../worker/src/tts";
import { CANNED, handleVoice, UNAVAILABLE, VOICE_LIMIT } from "../../worker/src/voice";
import { fakeD1 } from "./d1fake";
import { env, ORIGIN, type DB } from "./http";

const NOW = Date.UTC(2026, 0, 1);
const RIFF = new Uint8Array([0x52, 0x49, 0x46, 0x46, 4, 0, 0, 0, 0x57, 0x41, 0x56, 0x45]);
const ai = (over: { stt?: () => unknown; tts?: () => unknown } = {}) => ({ run: vi.fn(async (m: string, _input: unknown) => (m === STT_MODEL ? (over.stt ?? (() => ({ text: "say hi" })))() : (over.tts ?? (() => RIFF))())) });
const boom = (message: string) => () => {
  throw new Error(message);
};

async function bot(db: DB, n: number): Promise<string> {
  const key = String(n).padStart(43, "k");
  db.raw.prepare("INSERT INTO bots (id, key_hash, name, created_at, last_seen) VALUES (?, ?, '', '', '')").run(`bot-${n}`, await hashKey(key));
  return key;
}
const wav = () => {
  const b = new Uint8Array(1644);
  const v = new DataView(b.buffer);
  b.set(new TextEncoder().encode("RIFF"), 0);
  b.set(new TextEncoder().encode("WAVEfmt "), 8);
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, 16000, true);
  v.setUint16(34, 16, true);
  return b;
};
/** Each bot is in a home of its own, unless the test says where. */
const tts = (db: DB, key: string, text: string, a: unknown = ai(), ip = key) =>
  handleTts(new Request(ORIGIN + "/api/tts", { method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": ip, authorization: `Bot ${key}` }, body: JSON.stringify({ text }) }), env(db, { AI: a as never }), { now: NOW });
const voice = (db: DB, key: string, a: unknown = ai(), ip = key) =>
  handleVoice(new Request(ORIGIN + "/api/voice", { method: "POST", headers: { "content-type": "audio/wav", "cf-connecting-ip": ip, authorization: `Bot ${key}`, "x-poiara-time": "14:05" }, body: wav() }), env(db, { AI: a as never }), { now: NOW });

let log: ReturnType<typeof vi.spyOn>;
beforeEach(() => void (log = vi.spyOn(console, "error").mockImplementation(() => {})));
afterEach(() => vi.restoreAllMocks());

it("a full day of speech and recordings fits in the free 10,000 units", () => {
  // Cloudflare's prices: aura-1 is 1,364 units per 1,000 characters, whisper-large-v3-turbo 46.63 per minute. A recording is 8 s at most.
  expect((SPEECH_CHARS / 1000) * 1364 + VOICE_LIMIT.site * (8 / 60) * 46.63).toBeLessThan(9500);
});

describe("characters", () => {
  it("one bot has its share, and another still speaks", async () => {
    const db = fakeD1();
    const [a, b] = [await bot(db, 1), await bot(db, 2)];
    for (let used = 0; used + 200 <= BOT_SPEECH_CHARS; used += 200) expect((await tts(db, a, "x".repeat(200))).status).toBe(200);
    const over = await tts(db, a, "x".repeat(200));
    expect(over.status).toBe(429);
    expect(await over.json()).toEqual({ error: "limit" });
    expect((await tts(db, b, "stretch")).status).toBe(200);
  });
  it("one address has its share, however many bots it signs for, and everyone else still hears theirs", async () => {
    expect(VISITOR_SPEECH_CHARS).toBeLessThan(SPEECH_CHARS / 2);
    const db = fakeD1();
    const home = "1.2.3.4";
    let spoken = 0;
    for (let n = 0; n < 5; n++) {
      const key = await bot(db, n);
      for (let i = 0; i < 6; i++) if ((await tts(db, key, "x".repeat(200), ai(), home)).status === 200) spoken += 200;
    }
    expect(spoken).toBe(VISITOR_SPEECH_CHARS);
    const sixth = await bot(db, 6);
    expect(await (await voice(db, sixth, ai(), home)).json()).toMatchObject({ intent: "say_hi", audioUrl: CANNED.audioUrl });
    expect((await tts(db, await bot(db, 7), "take a break", ai(), "9.9.9.9")).status).toBe(200);
    // An IPv6 home is its whole /64.
    const v6 = await bot(db, 8);
    const v6b = await bot(db, 9);
    for (let i = 0; i < 6; i++) await tts(db, v6, "x".repeat(200), ai(), "2001:db8:1:2::1");
    for (let i = 0; i < 4; i++) await tts(db, v6b, "x".repeat(200), ai(), "2001:db8:1:2::2");
    expect((await tts(db, v6b, "hello there", ai(), "2001:db8:1:2::3")).status).toBe(429);
  });
  it("reminders and spoken answers share the site's day", async () => {
    const db = fakeD1();
    let used = 0;
    for (let n = 0; used + 200 <= SPEECH_CHARS; n++) {
      const key = await bot(db, n);
      for (let own = 0; own + 200 <= BOT_SPEECH_CHARS && used + 200 <= SPEECH_CHARS; own += 200, used += 200) expect((await tts(db, key, "x".repeat(200))).status).toBe(200);
    }
    const key = await bot(db, 999);
    expect((await tts(db, key, "x".repeat(200))).status).toBe(429);
    for (let i = 0; i < 40; i++) await tts(db, key, "x".repeat(10));
    const a = ai();
    const r = await voice(db, key, a);
    // It still understands and does what was asked; the clip says that the speaking is what has run out.
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ intent: "say_hi", args: {}, say: "Hi there!", audioUrl: CANNED.audioUrl });
    expect(a.run).toHaveBeenCalledTimes(1);
  });
});

describe("the reason", () => {
  it("something broken isn't called a limit", async () => {
    const db = fakeD1();
    const key = await bot(db, 1);
    const r = await voice(db, key, ai({ stt: boom("5xx") }));
    expect(r.status).toBe(503);
    expect(await r.json()).toEqual(UNAVAILABLE);
    expect(UNAVAILABLE.say).not.toMatch(/tomorrow/);
    expect("audioUrl" in UNAVAILABLE).toBe(false); // the clip says "tomorrow"
  });
  it("Cloudflare's own free limit is one, whichever half meets it", async () => {
    const db = fakeD1();
    const key = await bot(db, 1);
    const spent = boom("4006: you have used up your daily free allocation of 10,000 neurons");
    expect(await (await voice(db, key, ai({ stt: spent }))).json()).toEqual(CANNED);
    expect(await (await voice(db, key, ai({ tts: spent }))).json()).toEqual({ intent: "say_hi", args: {}, say: "Hi there!", audioUrl: CANNED.audioUrl });
    const r = await tts(db, key, "stretch", ai({ tts: spent }));
    expect([r.status, await r.json()]).toEqual([429, { error: "limit" }]);
  });
  it("a voice service that is down turns the health check bad; a spent allowance doesn't", async () => {
    const health = async (db: DB) => (await handleHealth(new Request(ORIGIN + "/api/health"), env(db, { AI: ai() as never }), NOW)).json();
    const down = fakeD1();
    const key = await bot(down, 1);
    for (let i = 0; i < 3; i++) await tts(down, key, "hi", ai({ tts: boom("down") }));
    expect(await health(down)).toEqual({ status: "degraded", areas: ["voice"] });
    expect(log.mock.calls.map((c: unknown[]) => JSON.parse(String(c[0])))).toEqual(Array(3).fill({ event: "failure", area: "voice", route: "tts", reason: "down" }));
    const spent = fakeD1();
    const other = await bot(spent, 1);
    for (let i = 0; i < 3; i++) await tts(spent, other, "hi", ai({ tts: boom("4006: daily free allocation") }));
    expect(await health(spent)).toEqual({ status: "ok" });
  });
});
