/** How much text one chat request may hold. The browser and the Worker both keep to it. Pure. */
import type { ChatTurn } from "@/ai/chatPrompt";

/** The person's text in one request to the model, in characters: the messages and the design's summary together. */
export const CHAT_MAX_CHARS = 6000;
export const MAX_TURNS = 12;
export const MAX_TURN_CHARS = 2000;
/** In UTF-8 bytes, so never more characters than that: with the longest last message it still fits CHAT_MAX_CHARS. */
export const SUMMARY_MAX_BYTES = CHAT_MAX_CHARS - MAX_TURN_CHARS;

/** The newest turns that fit beside a summary of `used` characters. The person's last message always does; the oldest one kept may be cut. */
export function fitTurns(turns: ChatTurn[], used: number): ChatTurn[] {
  const newest = turns.slice(-MAX_TURNS).map((t) => ({ role: t.role, text: t.text.slice(0, MAX_TURN_CHARS) }));
  const asked = newest.map((t) => t.role).lastIndexOf("user");
  let left = CHAT_MAX_CHARS - used - (newest[asked]?.text.length ?? 0);
  const out: ChatTurn[] = [];
  for (let i = newest.length - 1; i >= 0; i--) {
    if (i === asked) out.unshift(newest[i]);
    else if (left > 0) {
      const text = newest[i].text.slice(0, left);
      left -= text.length;
      out.unshift({ role: newest[i].role, text });
    }
  }
  return out;
}
