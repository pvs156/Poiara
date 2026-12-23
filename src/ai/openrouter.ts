/**
 * Any model behind the calls Poiara makes to Claude. Takes a Messages API request, sends it as an OpenAI-style chat
 * completion (OpenRouter, and most other providers, speak that) and gives the answer back in the Messages API's shape.
 */
import type { MessagesLike } from "./mapPrompt";

type Turn = { role: string; content: unknown };
type Tool = { name: string; description?: string; input_schema: unknown };
type Request = {
  max_tokens?: number;
  system?: string | { text: string }[];
  messages: Turn[];
  tools?: Tool[];
  output_config?: { effort?: string; format?: { type: string; schema: unknown } };
};
type Completion = {
  error?: { message?: string };
  model?: string;
  choices?: { finish_reason?: string; message?: { content?: string | null; tool_calls?: { id?: string; function?: { name?: string; arguments?: string } }[] } }[];
  usage?: Record<string, unknown>;
};
export type Settings = { key: string; model: string; url?: string; fetchFn?: typeof fetch };

export const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";
const TIMEOUT_MS = 25_000;
const STOP: Record<string, string> = { stop: "end_turn", tool_calls: "tool_use", length: "max_tokens", content_filter: "refusal" };

export function openRouter({ key, model, url = OPENROUTER_URL, fetchFn }: Settings): MessagesLike {
  return {
    async create(raw, opts) {
      const req = raw as unknown as Request;
      const system = typeof req.system === "string" ? req.system : (req.system ?? []).map((b) => b.text).join("\n\n");
      const format = req.output_config?.format;
      const body = {
        model,
        max_tokens: req.max_tokens,
        messages: [...(system ? [{ role: "system", content: system }] : []), ...req.messages],
        ...(req.tools?.length ? { tools: req.tools.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.input_schema } })) } : {}),
        ...(format ? { response_format: { type: "json_schema", json_schema: { name: "answer", strict: true, schema: format.schema } } } : {}),
        ...(req.output_config?.effort ? { reasoning: { effort: req.output_config.effort } } : {}),
        // Only hosts that take every setting above, and that don't keep what people type.
        provider: { require_parameters: true, data_collection: "deny" },
      };
      const r = await (fetchFn ?? fetch)(url, {
        method: "POST",
        headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(opts?.timeout ?? TIMEOUT_MS),
      });
      const res = (await r.json()) as Completion;
      const choice = res.choices?.[0];
      if (!r.ok || !choice?.message) throw new Error(`The model didn't answer (${r.status}): ${res.error?.message ?? "no choice"}`);
      const { content, tool_calls = [] } = choice.message;
      return {
        model: res.model,
        stop_reason: STOP[choice.finish_reason ?? ""] ?? choice.finish_reason,
        content: [
          ...(content ? [{ type: "text", text: content }] : []),
          ...tool_calls.map((c) => ({ type: "tool_use", id: c.id, name: c.function?.name, input: JSON.parse(c.function?.arguments || "{}") as unknown })),
        ],
        usage: res.usage,
      };
    },
  };
}
