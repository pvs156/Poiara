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
  error?: { message?: string; code?: unknown };
  model?: string;
  choices?: { finish_reason?: string; message?: { content?: string | null; tool_calls?: { id?: string; function?: { name?: string; arguments?: string } }[] } }[];
  usage?: Record<string, unknown>;
};
export type Settings = { key: string; model?: string; url?: string; fetchFn?: typeof fetch; /** Settings for this model, over the request's own. */ extra?: Record<string, unknown> };

export const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";
/** The best score for its price in tests/models, once it answers without thinking first: half a second instead of two to eleven. */
export const DEFAULT_MODEL = "deepseek/deepseek-v4.1-flash";
const EXTRAS: Record<string, Record<string, unknown>> = {
  [DEFAULT_MODEL]: { reasoning: { enabled: false }, provider: { sort: "throughput", max_price: { prompt: 0.3, completion: 1.2 } } },
};
/** The model's answer was an error. `status`: the HTTP status, or the code OpenRouter gave inside a 200. */
export class ModelError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = "ModelError";
  }
}
const TIMEOUT_MS = 25_000;
const STOP: Record<string, string> = { stop: "end_turn", tool_calls: "tool_use", length: "max_tokens", content_filter: "refusal" };

export function openRouter({ key, model = DEFAULT_MODEL, url = OPENROUTER_URL, fetchFn, extra = EXTRAS[model] }: Settings): MessagesLike {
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
        ...extra,
        // Only hosts that take every setting above, and that don't keep what people type.
        provider: { require_parameters: true, data_collection: "deny", ...(extra?.provider as object | undefined) },
      };
      const r = await (fetchFn ?? fetch)(url, {
        method: "POST",
        headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(opts?.timeout ?? TIMEOUT_MS),
      });
      const res = (await r.json().catch((e: unknown) => {
        if (r.ok) throw e;
        return {}; // an error page: its status says enough
      })) as Completion;
      const choice = res.choices?.[0];
      if (!r.ok || !choice?.message) {
        const status = r.ok && typeof res.error?.code === "number" ? res.error.code : r.status;
        throw new ModelError(status, `The model didn't answer (${status}): ${res.error?.message ?? "no choice"}`);
      }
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
