/**
 * Measures how often a person's words become the robot they meant, with the real model or without it.
 *
 *   npx tsx tests/quality/run.ts                       the word rules alone: free, no network
 *   MODE=live npx tsx tests/quality/run.ts             the real model, through a Worker you started on URL
 *   MODE=replay IN=tests/quality/recorded.json npx tsx tests/quality/run.ts      recorded answers: free, no network
 *
 * MODE=live costs money: 101 cases make about 165 calls to DeepSeek V4.1 Flash, some 3,500 tokens in and 150 out each,
 * so roughly 10 US cents. It stops after MAX calls (default 200) and never sees the key: that belongs to the Worker.
 * The Worker answers 30 chat messages and 20 first descriptions from one address in ten minutes, and 150 and 60 a day.
 * Past that the word rules answer, which would spoil the score, so this waits for the next ten minutes. Start the Worker
 * with a new --persist-to folder for a new day's count.
 *
 * Settings: OUT (results, default quality.json; a listing to read goes beside it as .txt), ONLY=id,id, TIMES=n, APPEND=1,
 * URL (default http://localhost:8799), KEEP=file (only the model's answers, for the replay test).
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { grade, listing, type Call, type Case, type Result } from "./grade";
import type { Answer } from "./play";

const kept = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", { value: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) }, configurable: true });
Object.defineProperty(globalThis, "navigator", { value: { language: "en-US" }, configurable: true });

const { MODE = "rules", OUT = "quality.json", IN = "", ONLY = "", TIMES = "1", APPEND, KEEP, URL: base = "http://localhost:8799", MAX = "200" } = process.env;
const net = globalThis.fetch;
const here = path.dirname(new URL(import.meta.url).pathname);
const read = <T,>(file: string): T => JSON.parse(readFileSync(file, "utf8")) as T;
export type Recorded = { id: string; calls: Pick<Call, "kind" | "ms" | "body">[] };

const WINDOW_MS = 600_000;
const PER_WINDOW = { chat: 29, map: 19 };
const sent: { kind: string; window: number }[] = [];
const nextWindow = () => {
  console.log("waiting for the next ten minutes");
  return new Promise((r) => setTimeout(r, WINDOW_MS - (Date.now() % WINDOW_MS) + 1500));
};
const live: Answer = async (kind, init) => {
  for (;;) {
    const window = Math.floor(Date.now() / WINDOW_MS);
    if (sent.length >= Number(MAX)) throw new Error(`stopped after ${MAX} calls`);
    if (sent.filter((s) => s.kind === kind && s.window === window).length >= PER_WINDOW[kind]) {
      await nextWindow();
      continue;
    }
    sent.push({ kind, window });
    const from = Date.now();
    const body = (await (await net(`${base}/api/${kind}`, { method: "POST", headers: init.headers, body: init.body })).json()) as Call["body"];
    return { ms: Date.now() - from, body };
  }
};

async function main() {
  const { player } = await import("./play");
  const play = await player();
  const cases = [...read<Case[]>(path.join(here, "cases.json")), ...read<Case[]>(path.join(here, "cases-new.json"))].filter((c) => !ONLY || ONLY.split(",").includes(c.id));
  const recorded = MODE === "replay" ? read<Recorded[]>(IN) : [];
  const out: Result[] = APPEND && existsSync(OUT) ? read<Result[]>(OUT) : [];
  for (const c of cases)
    for (let n = 0; n < Number(TIMES); n++) {
      const left = [...(recorded.filter((r) => r.id === c.id)[n]?.calls ?? [])];
      if (MODE === "replay" && !recorded.some((r) => r.id === c.id)) continue;
      const replay: Answer = async (kind) => {
        const i = left.findIndex((x) => x.kind === kind);
        if (i < 0) throw new Error("no recorded answer");
        return left.splice(i, 1)[0];
      };
      out.push(await play(c, MODE === "live" ? live : MODE === "replay" ? replay : null));
      writeFileSync(OUT, JSON.stringify(out, null, 1));
      if (sent.length) console.log(c.id, sent.length);
    }
  const byId = new Map(cases.map((c) => [c.id, c]));
  const scores = new Map<string, [number, number]>();
  const text = out.filter((r) => byId.has(r.id)).map((r) => {
    const c = byId.get(r.id)!;
    const bad = grade(r, c.want);
    for (const k of [r.group, c.id.startsWith("n-") ? "= new 25" : c.group === "questions2" ? "= later 5" : "= first 71"]) {
      const s = scores.get(k) ?? [0, 0];
      scores.set(k, [s[0] + (bad.length ? 0 : 1), s[1] + 1]);
    }
    return listing(r, c, bad);
  });
  writeFileSync(OUT.replace(/\.json$/, ".txt"), text.join("\n\n"));
  if (KEEP) writeFileSync(KEEP, `[\n${out.map((r) => JSON.stringify({ id: r.id, calls: r.calls })).join(",\n")}\n]\n`);
  for (const [k, [right, all]] of [...scores].sort()) console.log(k.padEnd(14), `${right}/${all}`);
  const ms = out.flatMap((r) => r.calls.map((x) => x.ms)).sort((a, b) => a - b);
  if (ms.length) console.log(`answers: ${ms.length}, middle ${ms[ms.length >> 1]} ms, 9 in 10 under ${ms[Math.floor(ms.length * 0.9)]} ms`);
}
void main().then(() => process.exit(0), (e) => (console.error(e), process.exit(1)));
