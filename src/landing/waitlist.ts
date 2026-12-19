import { z } from "zod";
import { mkdir, readFile, writeFile, appendFile } from "node:fs/promises";
import path from "node:path";

export const WaitlistSchema = z.object({
  email: z.string().trim().email().max(254),
  hasPrinter: z.boolean(),
  kit: z.enum(["parts", "parts-and-body", "assembled", "not-sure"]),
  sentence: z.string().trim().max(200).optional(),
  price: z.enum(["$49", "$79", "$129", "skip"]).optional(),
  consent: z.literal(true),
  /** Honeypot: people never see this field, so anything in it means a bot. */
  website: z.string().optional(),
});
export type WaitlistEntry = z.infer<typeof WaitlistSchema>;

export const DEFAULT_WAITLIST_FILE = "data/waitlist.jsonl";

/** Add the entry, or replace the existing one with the same email (case-insensitive). */
export async function upsertWaitlist(entry: WaitlistEntry, file: string = DEFAULT_WAITLIST_FILE): Promise<"added" | "updated"> {
  const { website: _honeypot, ...rest } = entry;
  void _honeypot;
  const record = { ...rest, email: rest.email.toLowerCase(), at: new Date().toISOString() };
  await mkdir(path.dirname(file), { recursive: true });
  const existing = (await readFile(file, "utf8").catch(() => "")).split("\n").filter(Boolean);
  const idx = existing.findIndex((l) => {
    try {
      return (JSON.parse(l) as { email?: string }).email === record.email;
    } catch {
      return false;
    }
  });
  if (idx === -1) {
    await appendFile(file, JSON.stringify(record) + "\n");
    return "added";
  }
  existing[idx] = JSON.stringify(record);
  await writeFile(file, existing.join("\n") + "\n");
  return "updated";
}
