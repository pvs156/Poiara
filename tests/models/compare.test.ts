/**
 * How well a model plans bots, through the same code the site uses. Costs money, so it only runs when asked:
 *   OPENROUTER_API_KEY=... COMPARE_MODEL=openai/gpt-6-luna COMPARE_OUT=/tmp/luna.json npx vitest run tests/models
 * COMPARE_EXTRA is JSON with settings for the model. COMPARE_LIMIT takes that many briefs of each set, spread evenly; COMPARE_MAX_USD stops it (default 1).
 */
import { writeFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { chatWithClaude, type ChatTurn } from "@/ai/chatPrompt";
import { mapWithClaude, type MessagesLike } from "@/ai/mapPrompt";
import { openRouter } from "@/ai/openrouter";
import { applyEdits } from "@/chat/edits";
import { EXCLUSIONS } from "@/derive/resolve";
import { newProject } from "@/model/project";
import { exclusionsOf, type ExclusionId } from "@/model/v1/brief";
import { BRIEFS, type Brief } from "../promise/briefs";
import { HARD } from "../promise/hard";
import { consistent, matches, rulesOf } from "../promise/_check";
import { json, load } from "../v1/c/_load";
import { IDEAS } from "./ideas";

vi.mock("@/stores/checkpoint", () => ({ checkpoint: () => "v1", restoreVersion: () => false }));

const { OPENROUTER_API_KEY: key, COMPARE_MODEL: model, COMPARE_OUT: out, COMPARE_LIMIT, COMPARE_MAX_USD, COMPARE_EXTRA } = process.env;
const LIMIT = Number(COMPARE_LIMIT ?? 1000);
const MAX_USD = Number(COMPARE_MAX_USD ?? 1);
/** What the browser waits for each route before its own rules answer. */
const WAITS: Record<string, number> = { "/api/map": 8000, "/api/chat": 30_000 };
const realFetch = globalThis.fetch;
/** New OpenRouter accounts get 20 requests a minute for each model. */
const GAP_MS = 3300;
let next = 0;
const turn = () => {
  const at = Math.max(Date.now(), next);
  next = at + GAP_MS;
  return new Promise((r) => setTimeout(r, at - Date.now()));
};
/** Do both name the same thing? */
const about = (a: string, b: string) => (b.toLowerCase().match(/[a-z]{2,}/g) ?? []).some((w) => a.toLowerCase().includes(w.slice(0, 5)));
/** What a set of exclusions really rules out: "no sound" already means no buzzer. */
const ruledOut = (xs: ExclusionId[]) => [...new Set(xs.flatMap((x) => [...EXCLUSIONS[x].features, ...EXCLUSIONS[x].parts]))].sort();

type Call = { ms: number; usd: number; in: number; out: number; error?: string };
type Answer = { ms: number; body: { source: string; edits?: never[] } };
type Request = { prompt: string; turns: ChatTurn[]; summary: string; built: boolean; doc: never };

const spread = (all: Brief[]) => all.filter((_, i) => i % Math.max(1, Math.ceil(all.length / LIMIT)) === 0);
const check = (f: () => void): string | null => {
  try {
    f();
    return null;
  } catch (e) {
    return (e as Error).message.split("\n")[0].slice(0, 200);
  }
};

it.runIf(Boolean(key && model && out))("compares", async () => {
  const calls: Call[] = [];
  const inner = openRouter({ key: key!, model: model!, fetchFn: realFetch, extra: COMPARE_EXTRA ? JSON.parse(COMPARE_EXTRA) : undefined });
  const messages: MessagesLike = {
    async create(req, opts) {
      if (calls.reduce((n, c) => n + c.usd, 0) > MAX_USD) throw new Error("over budget");
      const t = Date.now();
      try {
        const res = (await inner.create(req, opts)) as { usage?: { cost?: number; prompt_tokens?: number; completion_tokens?: number } };
        calls.push({ ms: Date.now() - t, usd: res.usage?.cost ?? 0, in: res.usage?.prompt_tokens ?? 0, out: res.usage?.completion_tokens ?? 0 });
        return res;
      } catch (e) {
        calls.push({ ms: Date.now() - t, usd: 0, in: 0, out: 0, error: (e as Error).message.slice(0, 200) });
        throw e;
      }
    },
  };
  /** Answers are kept, so the first messages can be asked side by side and then played back in order. */
  const kept = new Map<string, Promise<Answer>>();
  const ask = (url: string, b: Request): Promise<Answer> => {
    const id = url + JSON.stringify([b.prompt, b.turns, b.summary]);
    if (!kept.has(id)) {
      let t = 0;
      kept.set(id, turn().then(() => ((t = Date.now()), url === "/api/map" ? mapWithClaude(b.prompt, messages) as Promise<unknown> : chatWithClaude(b.turns, b.summary, b.built, messages, b.doc))).then((body) => ({ ms: Date.now() - t, body: body as never })));
    }
    return kept.get(id)!;
  };
  const sent = (): Request => JSON.parse((globalThis.fetch as unknown as { mock: { calls: [string, { body: string }][] } }).mock.calls.at(-1)![1].body);

  const sets = { briefs: spread([...BRIEFS, ...HARD]), ideas: spread(IDEAS) };
  const all = [...sets.briefs, ...sets.ideas];
  const first: [string, Request][] = [];
  for (const b of all) {
    const t = await load((url) => {
      first.push([url, sent()]);
      throw new Error("later");
    });
    await t.send(b.turns[0][0]);
  }
  await Promise.all(first.map(([url, b]) => ask(url, b)));

  const rows = [];
  for (const b of all) {
    const seen: Answer[] = [];
    const t = await load(async (url) => {
      const a = await ask(url, sent());
      if (url === "/api/chat") seen.push(a);
      if (a.ms > (WAITS[url] ?? 30_000)) throw new Error("too slow");
      return json(a.body);
    });
    let wrong: string | null = null;
    const replies: string[] = [];
    for (const [say, want] of b.turns) {
      await t.send(say);
      const reply = [t.last().text, ...(t.last().refused ?? [])].join(" ");
      replies.push(reply);
      wrong ??= check(() => {
        consistent(t.s().project, reply);
        // a model may word the message its own way: the time, the days and the subject have to be right
        matches(t.s().project, { ...want, exclude: undefined, rules: undefined, says: want.says?.filter((re) => !/“/.test(re.source)) }, reply);
        // school or work days are a fair reading of an idea that names none
        const loose = b.id.startsWith("idea");
        if (want.rules) expect(rulesOf(t.s().project).map(([when, days, text, draft], i) => [when, loose && (days as number[]).length === 5 ? want.rules![i]?.[1] : days, about(String(text), String(want.rules![i]?.[2])), draft])).toEqual(want.rules.map(([when, days, , draft]) => [when, days, true, draft]));
        if (want.exclude) expect(ruledOut(exclusionsOf(t.s().project))).toEqual(ruledOut(want.exclude));
      });
    }
    if (b.id.startsWith("idea")) wrong ??= t.s().project.parts.length ? null : "no bot";
    // the model's own edits, before the site puts back what the words say
    const { on, off, body } = b.turns[0][1];
    const mine = seen[0]?.body;
    const alone = mine?.source === "claude" ? check(() => matches(applyEdits(newProject(""), mine.edits ?? []).doc, { on, off, body }, "")) : "no answer";
    rows.push({ id: b.id, want: b.turns[0][1].rules, idea: b.id.startsWith("idea"), say: b.turns.map(([x]) => x), wrong, alone, replies, edits: mine?.edits, on: t.on(), body: t.s().project.shell.styleId, built: t.s().project.parts.length > 0, rules: t.s().project.behavior?.rules });
  }
  writeFileSync(out!, JSON.stringify({ model, calls, rows }, null, 1));
  expect(rows).toHaveLength(all.length);
}, 1_800_000);
