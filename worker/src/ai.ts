/** Workers AI: speech to text and text to speech. The binding is `AI` (worker/wrangler.jsonc). */
export type AiLike = { run(model: string, input: unknown): Promise<unknown> };

export const STT_MODEL = "@cf/openai/whisper-large-v3-turbo";
export const TTS_MODEL = "@cf/deepgram/aura-1";

export function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

function fromBase64(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

export async function transcribe(ai: AiLike, wav: Uint8Array): Promise<string> {
  const r = (await ai.run(STT_MODEL, { audio: toBase64(wav) })) as { text?: unknown } | null;
  return typeof r?.text === "string" ? r.text.trim() : "";
}

/** 16 kHz mono 16-bit WAV of `text`. Throws if the model doesn't hand back a WAV. */
export async function speak(ai: AiLike, text: string): Promise<Uint8Array> {
  const r = await ai.run(TTS_MODEL, { text, encoding: "linear16", container: "wav", sample_rate: 16000 });
  let bytes: Uint8Array;
  if (r instanceof Uint8Array) bytes = r;
  else if (r instanceof ArrayBuffer) bytes = new Uint8Array(r);
  else if (r instanceof ReadableStream) bytes = new Uint8Array(await new Response(r).arrayBuffer());
  else if (r && typeof (r as { audio?: unknown }).audio === "string") bytes = fromBase64((r as { audio: string }).audio);
  else throw new Error("no audio");
  if (bytes.length < 12 || String.fromCharCode(...bytes.subarray(0, 4)) !== "RIFF") throw new Error("not a WAV");
  return bytes;
}
