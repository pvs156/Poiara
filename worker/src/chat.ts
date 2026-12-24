/** POST /api/chat: the chat workspace's turns → a reply and validated design edits, via Claude when it can, the rules otherwise. Always 200. */
import { chatWithClaude, type ChatTurn } from "../../src/ai/chatPrompt";
import type { MessagesLike } from "../../src/ai/mapPrompt";
import { chatRules } from "../../src/chat/rules";
import { newProject, ProjectDocSchema, type ProjectDoc } from "../../src/model/project";
import type { Env } from "./env";
import { clientIp, guardJson, json } from "./guard";
import { allow, DAY, sweep, visitorKey } from "./rate";
import { plannerFor } from "./planner";
import { logFailure, watched } from "./watch";

export const CHAT_LIMIT = { count: 30, windowSec: 10 * 60 };
/** One address, a day (UTC): nobody can use up the whole site's. */
export const CHAT_VISITOR_DAY = 150;
/** Site-wide ceiling on model calls for the chat per day: a message can take two. Past it, everyone gets the rules. */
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
    const who = visitorKey(clientIp(req));
    allowed =
      (await allow(env.DB, `chat:${who}`, CHAT_LIMIT.count, CHAT_LIMIT.windowSec, deps.now)) &&
      (await allow(env.DB, `chat-day:${who}`, CHAT_VISITOR_DAY, DAY, deps.now));
  } catch {
    logFailure("database", "chat", { reason: "write" }); // no counter, no Claude: the rules are free
  }
  if (!allowed) return rules();
  const messages = deps.messages ?? plannerFor(env);
  if (!messages) return rules();
  const model = watched(messages, "chat", () => allow(env.DB, "chat:all", CHAT_DAILY_CAP, DAY, deps.now));
  const answer = await chatWithClaude(turns, summary, built, model.messages, doc);
  await model.report(env.DB, answer.source === "claude", deps.now);
  return json(answer);
}
