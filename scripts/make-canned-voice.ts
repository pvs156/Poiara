/**
 * Writes the "I can't talk right now" clip the bot plays past its voice limit: npx tsx scripts/make-canned-voice.ts <out.wav>
 * Uses Workers AI over the REST API (CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN, with "Workers AI: Read").
 * If the call fails it prints a notice and exits 0: the bot then shows the words and plays a chime.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { pathToFileURL } from "node:url";

export const CANNED_TEXT = "I can't talk right now, try again tomorrow.";

export function cannedRequest(accountId: string): { url: string; body: string } {
  return {
    url: `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/@cf/deepgram/aura-1`,
    body: JSON.stringify({ text: CANNED_TEXT, encoding: "linear16", container: "wav", sample_rate: 16000 }),
  };
}

async function main() {
  const out = process.argv[2];
  const account = process.env.CLOUDFLARE_ACCOUNT_ID, token = process.env.CLOUDFLARE_API_TOKEN;
  if (!out || !account || !token) {
    console.log("::notice::Canned voice clip skipped: needs an output path, CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN.");
    return;
  }
  try {
    const { url, body } = cannedRequest(account);
    const r = await fetch(url, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    let bytes = new Uint8Array(await r.arrayBuffer());
    if (new TextDecoder().decode(bytes.slice(0, 1)) === "{") {
      const j = JSON.parse(new TextDecoder().decode(bytes)) as { result?: { audio?: string } };
      bytes = Uint8Array.from(Buffer.from(j.result?.audio ?? "", "base64"));
    }
    if (new TextDecoder().decode(bytes.slice(0, 4)) !== "RIFF") throw new Error("not a WAV");
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, bytes);
    console.log(`Canned voice clip: ${out} (${bytes.length} bytes)`);
  } catch (e) {
    console.log(`::notice::Canned voice clip skipped (${e instanceof Error ? e.message : e}). Give the API token "Workers AI: Read" to make it.`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) void main();
