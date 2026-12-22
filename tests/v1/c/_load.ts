/** Loads the chat fresh, as a page load does, for the first-message tests. */
import { vi } from "vitest";
import type { IntakeDraft } from "@/intake/draft";

function fakeStorage() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
}
type Answer = (url: string) => Promise<Response> | Response;
export const json = (b: unknown) => new Response(JSON.stringify(b), { headers: { "content-type": "application/json" } });

/** The chat with the real stores and a stubbed server (offline unless `answer` says otherwise). */
export async function load(answer: Answer = () => Promise.reject(new Error("offline")), storage = fakeStorage()) {
  vi.resetModules();
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("navigator", { language: "en-US" });
  const fetchMock = vi.fn(async (url: string) => answer(url));
  vi.stubGlobal("fetch", fetchMock);
  const { send } = await import("@/ui/workspace/ChatPanel");
  const chat = await import("@/chat/send");
  const { useProject } = await import("@/model/store");
  const { useChat } = await import("@/chat/store");
  const { pickChoice, choicesOf } = await import("@/intake/summary");
  const s = () => useProject.getState();
  const history = () => useChat.getState().byDesign[s().openId] ?? [];
  const last = () => history()[history().length - 1];
  const card = () => [...history()].reverse().find((m) => m.intake)!;
  const change = (patch: Partial<IntakeDraft>) => useChat.getState().update(s().openId, card().id, { intake: { ...card().intake!, ...patch } });
  const pick = (label: string) => change(pickChoice(card().intake!, choicesOf(card().intake!).find((c) => c.label === label)!.id));
  const on = () => s().project.features.filter((f) => f.enabled).map((f) => f.id);
  return { send, ...chat, useProject, useChat, s, history, last, card, change, pick, on, fetchMock, storage };
}
