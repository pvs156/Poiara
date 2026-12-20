import { mkdir, readFile, writeFile, rename } from "node:fs/promises";
import path from "node:path";

import { WaitlistSchema, type WaitlistEntry } from "./waitlistSchema";
export { WaitlistSchema, type WaitlistEntry };

export const DEFAULT_WAITLIST_FILE = "data/waitlist.jsonl";

/** One write at a time per process, so concurrent sign-ups can't overwrite each other. */
let queue: Promise<unknown> = Promise.resolve();
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn);
  queue = run.catch(() => undefined);
  return run;
}

/** Add the entry, or replace the existing one with the same email (case-insensitive). The file is replaced atomically. */
export function upsertWaitlist(entry: WaitlistEntry, file: string = DEFAULT_WAITLIST_FILE): Promise<"added" | "updated"> {
  return serial(async () => {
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
    if (idx === -1) existing.push(JSON.stringify(record));
    else existing[idx] = JSON.stringify(record);
    const tmp = `${file}.${process.pid}.tmp`;
    await writeFile(tmp, existing.join("\n") + "\n");
    await rename(tmp, file);
    return idx === -1 ? "added" : "updated";
  });
}
