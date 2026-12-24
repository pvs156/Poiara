/** Two tabs on one browser: each keeps what the other said, and nothing that was taken away comes back. */
import { afterEach, expect, it, vi } from "vitest";
import type { ChatMessage } from "@/chat/store";

const KEY = "poiara.chat.v1";
type Listener = (e: { key: string | null; newValue: string | null }) => void;
type Tab = { chat: () => { byDesign: Record<string, ChatMessage[]> } & Record<"push" | "update" | "clear" | "move", (...a: never[]) => void>; hear: Listener; ids: (d?: string) => string[] };

const values = new Map<string, string>();
/** Writes that the other tabs haven't been told of yet. */
let news: { from: number; newValue: string }[] = [];
const tabs: Tab[] = [];

async function open(): Promise<Tab> {
  vi.resetModules();
  const n = tabs.length;
  let hear: Listener = () => {};
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => values.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (k === KEY && values.get(k) !== v) news.push({ from: n, newValue: v });
      values.set(k, v);
    },
    removeItem: (k: string) => void values.delete(k),
  });
  const mine = globalThis.localStorage;
  vi.stubGlobal("window", { addEventListener: (_: string, fn: Listener) => (hear = fn) });
  const { useChat } = await import("@/chat/store");
  // Each tab writes through its own storage, whichever was opened last.
  const as = <T,>(fn: () => T): T => {
    vi.stubGlobal("localStorage", mine);
    return fn();
  };
  const act = (k: "push" | "update" | "clear" | "move") => (...a: never[]) => as(() => (useChat.getState()[k] as (...a: never[]) => void)(...a));
  const tab: Tab = { chat: () => ({ ...useChat.getState(), push: act("push"), update: act("update"), clear: act("clear"), move: act("move") }) as never, hear: (e) => as(() => hear(e)), ids: (d = "d") => (useChat.getState().byDesign[d] ?? []).map((m) => m.id) };
  tabs.push(tab);
  return tab;
}
/** The browser tells the other tabs, until nobody has anything new to say. */
function settle() {
  const most = news.length + 10;
  for (let i = 0; news.length; i++) {
    if (i > most) throw new Error("the tabs keep answering each other");
    const { from, newValue } = news.shift()!;
    tabs.forEach((t, n) => n !== from && t.hear({ key: KEY, newValue }));
  }
}
const say = (t: Tab, id: string, more: Partial<ChatMessage> = {}) => t.chat().push("d" as never, { id, role: "user", text: id, ...more } as never);
const change = (t: Tab, id: string, patch: Partial<ChatMessage>) => t.chat().update("d" as never, id as never, patch as never);
const stored = (d = "d") => (JSON.parse(values.get(KEY)!).state.byDesign[d] ?? []).map((m: ChatMessage) => m.id);

afterEach(() => {
  values.clear();
  news = [];
  tabs.length = 0;
  vi.unstubAllGlobals();
});

it("a tab that was open all along doesn't wipe what the other one wrote", async () => {
  const a = await open();
  const b = await open();
  say(a, "a1");
  say(a, "a2");
  say(b, "b1"); // before it was told
  expect(stored()).toEqual(["a1", "a2", "b1"]);
  settle();
  expect(a.ids()).toEqual(["a1", "a2", "b1"]);
  expect(b.ids()).toEqual(["a1", "a2", "b1"]);
});

it("a message lost to two writes at once is put back, once", async () => {
  const a = await open();
  const b = await open();
  say(a, "hello");
  settle();
  const before = values.get(KEY)!;
  say(a, "a1");
  values.set(KEY, before); // b hasn't seen a's write either
  say(b, "b1");
  expect(stored()).toEqual(["hello", "b1"]);
  settle();
  expect([...stored()].sort()).toEqual(["a1", "b1", "hello"]);
  expect([...a.ids()].sort()).toEqual(["a1", "b1", "hello"]);
  expect([...b.ids()].sort()).toEqual(["a1", "b1", "hello"]);
});

it("an undone change stays undone, and can be taken up again", async () => {
  const a = await open();
  const b = await open();
  say(a, "a1", { undoId: "u" });
  settle();
  change(a, "a1", { undone: true });
  say(b, "b1"); // still thinks a1 is in the design
  settle();
  for (const t of [a, b]) expect(t.chat().byDesign.d[0].undone).toBe(true);
  change(b, "a1", { undone: false });
  settle();
  expect(a.chat().byDesign.d[0].undone).toBe(false);
});

it("an answered question isn't asked again", async () => {
  const a = await open();
  const b = await open();
  say(a, "q", { pending: { edits: [] } });
  settle();
  change(a, "q", { pending: undefined });
  say(b, "b1");
  settle();
  expect(b.chat().byDesign.d[0].pending).toBeUndefined();
  expect(JSON.parse(values.get(KEY)!).state.byDesign.d[0].pending).toBeUndefined();
});

it("a deleted design's chat stays deleted, also when the other tab didn't know yet", async () => {
  const a = await open();
  const b = await open();
  say(a, "a1");
  settle();
  a.chat().clear("d" as never);
  b.chat().push("other" as never, { id: "o1", role: "user", text: "hi" } as never);
  settle();
  for (const t of [a, b]) expect([t.ids(), t.ids("other")]).toEqual([[], ["o1"]]);
  expect(JSON.parse(values.get(KEY)!).state.byDesign).toEqual({ other: [expect.objectContaining({ id: "o1" })] });
});

it("a design with a new id has its chat once", async () => {
  const a = await open();
  const b = await open();
  say(a, "a1");
  settle();
  a.chat().move("d" as never, "new" as never);
  b.chat().push("other" as never, { id: "o1", role: "user", text: "hi" } as never);
  settle();
  for (const t of [a, b]) expect([t.ids(), t.ids("new")]).toEqual([[], ["a1"]]);
});

it("the oldest messages past 50 don't come back", async () => {
  const a = await open();
  const b = await open();
  for (let i = 0; i < 50; i++) say(a, `m${i}`);
  settle();
  for (let i = 50; i < 55; i++) say(a, `m${i}`);
  say(b, "b1");
  settle();
  expect(b.ids()).toHaveLength(50);
  expect(b.ids()[0]).toBe("m6");
  expect(a.ids()).toEqual(b.ids());
});

it("two copies that each remember a full list of deleted messages agree, so tabs stop answering each other", async () => {
  const { addsTo, mergeChats } = await import("@/chat/merge");
  const ids = (from: number) => Array.from({ length: 400 }, (_, i) => `d/${from + i}`);
  const [mine, theirs] = [{ byDesign: {}, gone: ids(0) }, { byDesign: {}, gone: ids(20) }];
  expect(addsTo(theirs, mergeChats(mine, theirs))).toBe(false);
  expect(mergeChats(mine, theirs).gone).toEqual(expect.arrayContaining(ids(400).slice(0, 20)));
  expect(addsTo({ byDesign: {}, gone: ["d/1"] }, { byDesign: {}, gone: ["d/1", "d/2"] })).toBe(true);
});
