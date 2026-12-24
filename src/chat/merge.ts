/** Two tabs' chats put together. Pure. */
import type { ChatMessage } from "./store";

export const MAX_MESSAGES = 50;
/** The most deleted messages remembered. A design holds MAX_MESSAGES. */
const MAX_GONE = 400;

/** `gone`: messages that were deleted, or moved, with their design ("<design>/<message>"), so another tab can't bring them back. */
export type Chats = { byDesign: Record<string, ChatMessage[]>; gone?: string[] };

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const revOf = (m: ChatMessage) => m.rev ?? 0;

/** One design's messages, each once: as they are in the copy that was changed more often, and `theirs` when both were as often. */
export function mergeMessages(mine: ChatMessage[], theirs: ChatMessage[]): ChatMessage[] {
  const own = new Map(mine.map((m) => [m.id, m]));
  const out = theirs.map((t) => {
    const m = own.get(t.id);
    return m && (revOf(m) > revOf(t) || same(m, t)) ? m : t;
  });
  const has = new Set(theirs.map((t) => t.id));
  let after = -1;
  for (const m of mine) {
    if (has.has(m.id)) after = out.findIndex((x) => x.id === m.id);
    else out.splice(++after, 0, m);
  }
  return out.slice(-MAX_MESSAGES);
}

export function mergeChats(mine: Chats, theirs: Chats): Chats {
  const gone = [...new Set([...(theirs.gone ?? []), ...(mine.gone ?? [])])].slice(-MAX_GONE);
  const out = new Set(gone);
  const byDesign: Chats["byDesign"] = {};
  for (const id of new Set([...Object.keys(theirs.byDesign), ...Object.keys(mine.byDesign)])) {
    const left = (list: ChatMessage[] = []) => (out.size ? list.filter((m) => !out.has(`${id}/${m.id}`)) : list);
    const all = mergeMessages(left(mine.byDesign[id]), left(theirs.byDesign[id]));
    if (all.length) byDesign[id] = all;
  }
  return { byDesign, ...(gone.length ? { gone } : {}) };
}

/** Remembers that these messages are no longer in design `id`. */
export const without = (c: Chats, id: string): Chats => {
  const { [id]: messages = [], ...byDesign } = c.byDesign;
  return { byDesign, gone: [...(c.gone ?? []), ...messages.map((m) => `${id}/${m.id}`)].slice(-MAX_GONE) };
};

/** `all` holds something that `theirs` doesn't: what was saved last was saved without knowing of it. */
export function addsTo(theirs: Chats, all: Chats): boolean {
  // A full list has dropped some of what the other remembers: each tab would tell the other for ever.
  if ((theirs.gone?.length ?? 0) < MAX_GONE && all.gone?.some((g) => !theirs.gone?.includes(g))) return true;
  return Object.entries(all.byDesign).some(([id, list]) => {
    const there = new Map((theirs.byDesign[id] ?? []).map((m) => [m.id, revOf(m)]));
    return list.some((m) => (there.get(m.id) ?? -1) < revOf(m));
  });
}
