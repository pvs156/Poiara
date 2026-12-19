import { describe, it, expect, beforeEach } from "vitest";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { WaitlistSchema, upsertWaitlist } from "@/landing/waitlist";
import { POST } from "@/app/api/waitlist/route";

const good = { email: "Maker@Example.com", hasPrinter: true, kit: "parts", consent: true };
let file = "";
beforeEach(async () => {
  file = path.join(await mkdtemp(path.join(tmpdir(), "wl-")), "waitlist.jsonl");
  process.env.POIARA_WAITLIST_FILE = file;
});
const post = (body: unknown, headers: Record<string, string> = {}) =>
  POST(new Request("http://localhost:3000/api/waitlist", { method: "POST", headers: { "content-type": "application/json", host: "localhost:3000", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) }));
const lines = async () => (await readFile(file, "utf8").catch(() => "")).split("\n").filter(Boolean);

describe("waitlist schema", () => {
  it("rejects a bad email", () => expect(WaitlistSchema.safeParse({ ...good, email: "nope" }).success).toBe(false));
  it("requires consent", () => expect(WaitlistSchema.safeParse({ ...good, consent: false }).success).toBe(false));
  it("caps the sentence at 200 characters", () => expect(WaitlistSchema.safeParse({ ...good, sentence: "x".repeat(201) }).success).toBe(false));
});

describe("waitlist store", () => {
  it("updates an existing email instead of adding a line", async () => {
    expect(await upsertWaitlist(WaitlistSchema.parse(good), file)).toBe("added");
    expect(await upsertWaitlist(WaitlistSchema.parse({ ...good, email: "maker@example.com", kit: "assembled" }), file)).toBe("updated");
    const l = await lines();
    expect(l).toHaveLength(1);
    expect(JSON.parse(l[0]).kit).toBe("assembled");
  });
});

describe("waitlist store under concurrent writes", () => {
  it("keeps every entry when many people sign up at once", async () => {
    const emails = Array.from({ length: 25 }, (_, i) => `p${i}@example.com`);
    // An update to an existing entry races with new sign-ups.
    await upsertWaitlist(WaitlistSchema.parse({ ...good, email: "p0@example.com" }), file);
    await Promise.all(emails.map((email) => upsertWaitlist(WaitlistSchema.parse({ ...good, email, kit: "assembled" }), file)));
    const l = await lines();
    expect(l).toHaveLength(25);
    expect(new Set(l.map((x) => JSON.parse(x).email)).size).toBe(25);
  });
  it("stores one line when the same new email is posted twice at once", async () => {
    await Promise.all([upsertWaitlist(WaitlistSchema.parse(good), file), upsertWaitlist(WaitlistSchema.parse(good), file)]);
    expect(await lines()).toHaveLength(1);
  });
});

describe("waitlist route", () => {
  it("stores a valid entry", async () => {
    const r = await post(good);
    expect(r.status).toBe(200);
    expect(await lines()).toHaveLength(1);
  });
  it("silently drops a filled honeypot", async () => {
    const r = await post({ ...good, website: "spam.example" });
    expect(r.status).toBe(200);
    expect(await lines()).toHaveLength(0);
  });
  it("rejects other websites", async () => expect((await post(good, { origin: "https://evil.example" })).status).toBe(403));
  it("rejects non-JSON", async () => expect((await post(JSON.stringify(good), { "content-type": "text/plain" })).status).toBe(415));
  it("rejects bodies over 4 KB", async () => expect((await post({ ...good, sentence: "x".repeat(5000) })).status).toBe(413));
  it("returns 400 for invalid fields", async () => expect((await post({ ...good, email: "nope" })).status).toBe(400));
  it("names the first invalid field", async () => {
    expect(await (await post({ ...good, email: "nope" })).json()).toMatchObject({ field: "email" });
    expect(await (await post({ ...good, consent: false })).json()).toMatchObject({ field: "consent" });
  });
});
