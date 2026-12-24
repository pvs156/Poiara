/** Plays a case through the chat's own code (src/chat/send.ts), with `answer` standing in for the server. */
import type { Call, Case, Result, Shot } from "./grade";

export type Body = Record<string, unknown>;
/** The answer to the case's own message. Its set-up messages are answered by the word rules, so every run starts alike. */
export type Answer = (kind: Call["kind"], init: RequestInit) => Promise<Omit<Call, "kind">>;

export async function player() {
  const [send, store, chat, map, rules, message, fit] = await Promise.all([import("@/chat/send"), import("@/model/store"), import("@/chat/store"), import("@/ai/mapPrompt"), import("@/chat/rules"), import("@/intake/message"), import("@/geometry/fit")]);
  const { useProject } = store;
  const wordRules = (kind: Call["kind"], b: Body) => {
    if (kind === "map") return map.mapPromptRules(b.prompt as string);
    const turns = b.turns as { role: string; text: string }[];
    return rules.chatRules([...turns].reverse().find((t) => t.role === "user")!.text, b.doc as never);
  };
  const shot = (): Shot => {
    const s = useProject.getState();
    const d = s.designs.find((x) => x.id === s.openId)!;
    const p = d.doc;
    return structuredClone({
      name: d.name, prompt: p.prompt, on: p.features.filter((f) => f.enabled).map((f) => f.id), exclude: (p.brief?.exclude ?? []).map((x) => x.what), blocked: p.brief?.blocked ?? [],
      rules: p.behavior?.rules ?? [], quiet: p.behavior?.quietHours, tz: p.behavior?.timeZone, unsupported: p.unsupported, body: p.shell.styleId, size: p.shell.params as never,
      printer: p.printer?.presetId ?? null, printerName: p.brief?.printerName, intake: p.intake as never, parts: p.parts.length, unfit: p.parts.length ? fit.fitIssuesFor(p).length : 0,
    });
  };
  const say = (t: string) => (send.isFirstMessage(t) ? send.startChat(t) : send.sendChat(t));

  /** `answer` null: the word rules answer everything, as they do without a key. */
  return async (c: Case, answer: Answer | null): Promise<Result & { kind: string }> => {
    let live = false;
    let calls: Call[] = [];
    globalThis.fetch = (async (url: string, init: RequestInit) => {
      const kind = url === "/api/map" ? "map" : "chat";
      if (!live || !answer) return Response.json(wordRules(kind, JSON.parse(init.body as string)));
      const a = await answer(kind, init);
      calls.push({ kind, ...a });
      return Response.json(a.body);
    }) as typeof fetch;
    useProject.getState().newDesign("");
    for (const s of c.setup) await say(s);
    const before = shot();
    const { openId } = useProject.getState();
    const messages = () => chat.useChat.getState().byDesign[openId] ?? [];
    const had = messages().length;
    calls = [];
    live = true;
    let error: string | undefined;
    await say(c.say).catch((e: unknown) => (error = String(e)));
    const shown = messages().slice(had + 1).map((x) => ({
      role: x.role, text: x.text, refused: x.refused, notes: x.notes, actions: x.actions?.map((a) => a.label),
      card: x.intake && x.intake.why !== "fit" && x.intake.stage !== "offer" ? { why: x.intake.why, stage: x.intake.stage } : undefined,
    }));
    return { id: c.id, group: c.group, say: c.say, kind: message.readMessage(c.say).kind, before, after: shot(), shown, calls, ...(error ? { error } : {}) };
  };
}
