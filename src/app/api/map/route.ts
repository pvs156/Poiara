import Anthropic from "@anthropic-ai/sdk";
import { mapPromptRules, mapWithClaude, type MessagesLike } from "@/ai/mapPrompt";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { prompt?: unknown };
  const prompt = typeof body.prompt === "string" ? body.prompt.slice(0, 2000) : "";
  if (!prompt.trim()) return Response.json(mapPromptRules(""));
  let client: Anthropic;
  try {
    // Resolves ANTHROPIC_API_KEY, ANTHROPIC_AUTH_TOKEN, or an `ant auth login` profile.
    client = new Anthropic();
  } catch {
    return Response.json(mapPromptRules(prompt));
  }
  const messages = client.beta.messages as unknown as MessagesLike;
  return Response.json(await mapWithClaude(prompt, messages));
}
