/** POST /api/chat: the chat workspace's turns → a reply and validated design edits, via Claude when it can, the rules otherwise. Always 200. */
import Anthropic from "@anthropic-ai/sdk";
import { chatWithClaude, type ChatTurn } from "../../src/ai/chatPrompt";
import type { MessagesLike } from "../../src/ai/mapPrompt";
import { chatRules } from "../../src/chat/rules";
import { newProject, ProjectDocSchema, type ProjectDoc } from "../../src/model/project";
import type { Env } from "./env";
import { clientIp, guardJson, json } from "./guard";
import { allow, sweep, visitorKey } from "./rate";

export const CHAT_LIMIT = { count: 30, windowSec: 10 * 60 };
/** Site-wide ceiling on Claude chat calls per day. Past it, everyone gets the rules. */
export const CHAT_DAILY_CAP = 3000;

/** Same as SUMMARY_MAX_BYTES in src/chat/summary.ts, which the worker can't import (it pulls in UI code). A test keeps them equal. */
export const CHAT_SUMMARY_MAX_BYTES = 8192;
const MAX_TURNS = 12;
const MAX_TURN_CHARS = 2000;

/** The longest prefix of `s` that fits in `max` UTF-8 bytes, never splitting a character. */
function cutBytes(s: string, max: number): string {
  const enc = new TextEncoder();
  if (enc.encode(s).length <= max) return s;
  let used = 0;
  let out = "";
  for (const ch of s) {
    const n = enc.encode(ch).length;
    if (used + n > max) break;
    used += n;
    out += ch;
  }
  return out;
}

function readTurns(raw: unknown): ChatTurn[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((t): t is ChatTurn => typeof t === "object" && t !== null && (t.role === "user" || t.role === "assistant") && typeof t.text === "string")
    .slice(-MAX_TURNS)
    .map((t) => ({ role: t.role, text: t.text.slice(0, MAX_TURN_CHARS) }));
}

export async function handleChat(req: Request, env: Env, deps: { messages?: MessagesLike; now?: number; sweep?: boolean } = {}): Promise<Response> {
  const g = await guardJson(req, 64 * 1024, env.ALLOWED_ORIGINS);
  if (!g.ok) return g.response;
  const b = (typeof g.body === "object" && g.body !== null && !Array.isArray(g.body) ? g.body : {}) as Record<string, unknown>;
  const turns = readTurns(b.turns);
  const summary = typeof b.summary === "string" ? cutBytes(b.summary, CHAT_SUMMARY_MAX_BYTES) : "";
  const built = b.built === true;
  const parsed = ProjectDocSchema.safeParse(b.doc);
  const doc: ProjectDoc = parsed.success ? parsed.data : newProject("");
  const lastUser = [...turns].reverse().find((t) => t.role === "user")?.text ?? "";
  const rules = () => json(chatRules(lastUser, doc));
  if (!lastUser.trim()) return rules();
  let allowed = false;
  try {
    if (deps.sweep ?? Math.random() < 0.01) await sweep(env.DB, deps.now);
    allowed =
      (await allow(env.DB, `chat:${visitorKey(clientIp(req))}`, CHAT_LIMIT.count, CHAT_LIMIT.windowSec, deps.now)) &&
      (await allow(env.DB, "chat:all", CHAT_DAILY_CAP, 24 * 3600, deps.now));
  } catch {
    allowed = false; // no counter, no Claude: the rules are free
  }
  if (!allowed) return rules();
  const messages = deps.messages ?? (env.ANTHROPIC_API_KEY ? (new Anthropic({ apiKey: env.ANTHROPIC_API_KEY }).beta.messages as unknown as MessagesLike) : null);
  if (!messages) return rules();
  return json(await chatWithClaude(turns, summary, built, messages, doc));
}
