import { guardLocalJson } from "@/server/localGuard";
import { WaitlistSchema, upsertWaitlist, DEFAULT_WAITLIST_FILE } from "@/landing/waitlist";

/** Kit waitlist: local JSON requests only; entries go to a JSONL file. Emails are never logged. */
export async function POST(request: Request) {
  const g = await guardLocalJson(request, 4096);
  if (!g.ok) return g.response;
  const parsed = WaitlistSchema.safeParse(g.body);
  if (!parsed.success) return Response.json({ error: "Please check the highlighted fields." }, { status: 400 });
  if (parsed.data.website) return Response.json({ ok: true });
  const result = await upsertWaitlist(parsed.data, process.env.POIARA_WAITLIST_FILE ?? DEFAULT_WAITLIST_FILE);
  return Response.json({ ok: true, result });
}
