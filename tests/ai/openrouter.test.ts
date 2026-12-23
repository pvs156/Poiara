import { describe, expect, it, vi } from "vitest";
import { chatWithClaude } from "@/ai/chatPrompt";
import { mapWithClaude } from "@/ai/mapPrompt";
import { openRouter } from "@/ai/openrouter";

const reply = (message: unknown, finish_reason = "stop", status = 200) => vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ choices: [{ finish_reason, message }] }), { status }));
const using = (fetchFn: typeof fetch) => openRouter({ key: "k", model: "some/model", fetchFn });
const sent = (f: ReturnType<typeof reply>) => JSON.parse(f.mock.calls[0][1]!.body as string);

describe("another model behind the same calls", () => {
  it("turns tool calls into edits", async () => {
    const f = reply({ content: "Blue it is.", tool_calls: [{ id: "1", function: { name: "set_color", arguments: '{"hex":"#0000ff"}' } }] }, "tool_calls");
    expect(await chatWithClaude([{ role: "user", text: "make it blue" }], "a clock", false, using(f))).toMatchObject({ source: "claude", reply: "Blue it is.", edits: [{ kind: "set_color", hex: "#0000ff" }] });
    const body = sent(f);
    expect(body.model).toBe("some/model");
    expect(body.messages[0].role).toBe("system");
    expect(body.messages[0].content).toContain("<design_summary>\na clock");
    expect(body.tools.map((t: { function: { name: string } }) => t.function.name)).toContain("set_rule");
    expect(body.provider).toEqual({ require_parameters: true, data_collection: "deny" });
    expect(f.mock.calls[0][1]!.headers).toMatchObject({ authorization: "Bearer k" });
  });
  it("asks for JSON with the schema", async () => {
    const f = reply({ content: '{"features":["clock"],"unsupported":[],"styleId":"pod"}' });
    expect(await mapWithClaude("a pod clock", using(f))).toMatchObject({ source: "claude", features: ["clock"], styleId: "pod" });
    expect(sent(f).response_format.json_schema.schema.required).toContain("styleId");
  });
  it.each([
    ["an error", reply(null, "stop", 500)],
    ["a cut-off answer", reply({ content: "I will" }, "length")],
    ["broken arguments", reply({ tool_calls: [{ function: { name: "set_color", arguments: "{" } }] }, "tool_calls")],
  ])("falls back to the rules on %s", async (_, f) => {
    expect((await chatWithClaude([{ role: "user", text: "make it wider" }], "", false, using(f))).source).toBe("rules");
  });
});

it("takes a rule with a made-up id as a new one", async () => {
  const rule = { on: true, when: { kind: "at", time: "22:00", days: [1] }, do: [{ kind: "message", text: "Goodnight!" }] };
  const f = reply({ content: "Done.", tool_calls: [{ function: { name: "set_rule", arguments: JSON.stringify({ id: "goodnight", ...rule }) } }] }, "tool_calls");
  const { edits } = await chatWithClaude([{ role: "user", text: "say goodnight at 10 pm on Mondays" }], "", false, using(f));
  expect(edits).toEqual([{ kind: "set_rule", ...rule }]);
});

it("DeepSeek answers without thinking first, on a fast host at a fair price", async () => {
  const f = reply({ content: "Hi." });
  await chatWithClaude([{ role: "user", text: "hello" }], "", false, openRouter({ key: "k", fetchFn: f }));
  expect(sent(f)).toMatchObject({ model: "deepseek/deepseek-v4.1-flash", reasoning: { enabled: false }, provider: { sort: "throughput", max_price: { prompt: 0.3, completion: 1.2 }, data_collection: "deny" } });
});
