import { describe, it, expect } from "vitest";
import worker from "../../worker/src/index";
import { ACCOUNT_MAX_BYTES, DESIGN_MAX_BYTES, DESIGNS_PER_USER, handleDesigns, SAVE_LIMIT } from "../../worker/src/designs";
import { newProject } from "../../src/model/project";
import { fakeD1 } from "./d1fake";
import { call, env, signIn, type DB } from "./http";

const NOW = 1_800_000_000_000;
const doc = newProject("a lamp");
type Put = { updatedAt: string; copy?: { id: string; name: string; updatedAt: string } };

const put = (db: DB, cookie: string | undefined, id: string, body: unknown, now = NOW, origin?: string) =>
  handleDesigns(call(`/api/designs/${id}`, { method: "PUT", body, cookie, origin }), env(db), now);
const get = (db: DB, cookie: string | undefined, path: string, now = NOW) => handleDesigns(call(path, { cookie }), env(db), now);
const del = (db: DB, cookie: string | undefined, id: string, now = NOW, origin?: string) =>
  handleDesigns(call(`/api/designs/${id}`, { method: "DELETE", cookie, origin }), env(db), now);
const rowOf = (db: DB, id: string) => db.raw.prepare("SELECT * FROM designs WHERE id = ?").get(id);

describe("/api/designs", () => {
  it("needs a session", async () => {
    const db = fakeD1();
    for (const r of [await get(db, undefined, "/api/designs"), await get(db, undefined, "/api/designs/d1"), await put(db, undefined, "d1", { name: "Lamp", doc, baseUpdatedAt: null }), await del(db, undefined, "d1")]) {
      expect(r.status).toBe(401);
      expect(await r.json()).toEqual({ error: "sign in" });
    }
    const { cookie } = await signIn(db, { now: NOW - 31 * 24 * 3600_000 });
    expect((await get(db, cookie, "/api/designs")).status).toBe(401);
  });

  it("saves, lists, reads and deletes your own design", async () => {
    const db = fakeD1();
    const { cookie } = await signIn(db, { now: NOW });
    const p = await put(db, cookie, "d1", { name: "Lamp", doc, baseUpdatedAt: null });
    expect(p.status).toBe(200);
    const { updatedAt } = (await p.json()) as Put;
    expect(updatedAt).toBe(new Date(NOW).toISOString());
    expect(await (await get(db, cookie, "/api/designs")).json()).toEqual({ designs: [{ id: "d1", name: "Lamp", updatedAt }] });
    expect(await (await get(db, cookie, "/api/designs/d1")).json()).toEqual({ id: "d1", name: "Lamp", doc, updatedAt });
    const d = await del(db, cookie, "d1");
    expect(await d.json()).toEqual({ ok: true });
    expect((await get(db, cookie, "/api/designs/d1")).status).toBe(404);
  });

  it("lists newest first", async () => {
    const db = fakeD1();
    const { cookie } = await signIn(db, { now: NOW });
    await put(db, cookie, "old", { name: "Old", doc, baseUpdatedAt: null }, NOW);
    await put(db, cookie, "new", { name: "New", doc, baseUpdatedAt: null }, NOW + 5000);
    const { designs } = (await (await get(db, cookie, "/api/designs")).json()) as { designs: { id: string }[] };
    expect(designs.map((d) => d.id)).toEqual(["new", "old"]);
  });

  it("never shows or touches another account's design", async () => {
    const db = fakeD1();
    const a = await signIn(db, { now: NOW });
    const b = await signIn(db, { now: NOW });
    const { updatedAt } = (await (await put(db, a.cookie, "d1", { name: "Lamp", doc, baseUpdatedAt: null })).json()) as Put;
    const before = rowOf(db, "d1");
    expect((await get(db, b.cookie, "/api/designs/d1")).status).toBe(404);
    expect((await put(db, b.cookie, "d1", { name: "Mine", doc: newProject("mine"), baseUpdatedAt: null })).status).toBe(404);
    expect((await put(db, b.cookie, "d1", { name: "Mine", doc: newProject("mine"), baseUpdatedAt: updatedAt })).status).toBe(404);
    const d = await del(db, b.cookie, "d1");
    expect(d.status).toBe(404);
    expect(await d.json()).toEqual({ error: "not found" });
    expect(rowOf(db, "d1")).toEqual(before);
    expect(await (await get(db, b.cookie, "/api/designs")).json()).toEqual({ designs: [] });
  });

  it("keeps both copies when the account copy moved on", async () => {
    const db = fakeD1();
    const { cookie } = await signIn(db, { now: NOW });
    const t1 = ((await (await put(db, cookie, "d1", { name: "Lamp", doc, baseUpdatedAt: null }, NOW)).json()) as Put).updatedAt;
    const t2 = ((await (await put(db, cookie, "d1", { name: "Lamp", doc: newProject("v2"), baseUpdatedAt: t1 }, NOW + 1000)).json()) as Put).updatedAt;
    expect(t2 > t1).toBe(true);
    const r = await put(db, cookie, "d1", { name: "Lamp", doc: newProject("v3"), baseUpdatedAt: t1 }, NOW + 2000);
    expect(r.status).toBe(200);
    const body = (await r.json()) as Put;
    expect(body.copy?.name).toBe("Lamp (from another device)");
    const { designs } = (await (await get(db, cookie, "/api/designs")).json()) as { designs: { id: string }[] };
    expect(designs).toHaveLength(2);
    const d1 = (await (await get(db, cookie, "/api/designs/d1")).json()) as { doc: { prompt: string } };
    expect(d1.doc.prompt).toBe("v3");
    const copy = (await (await get(db, cookie, `/api/designs/${body.copy!.id}`)).json()) as { doc: { prompt: string }; updatedAt: string };
    expect(copy.doc.prompt).toBe("v2");
    expect(copy.updatedAt).toBe(body.copy!.updatedAt);
  });

  it("keeps a conflict copy's name within 80 characters", async () => {
    const db = fakeD1();
    const { cookie } = await signIn(db, { now: NOW });
    const long = "L".repeat(80);
    const t1 = ((await (await put(db, cookie, "d1", { name: long, doc, baseUpdatedAt: null }, NOW)).json()) as Put).updatedAt;
    await put(db, cookie, "d1", { name: long, doc, baseUpdatedAt: t1 }, NOW + 1000);
    const { copy } = (await (await put(db, cookie, "d1", { name: long, doc, baseUpdatedAt: t1 }, NOW + 2000)).json()) as Put;
    expect(copy!.name).toHaveLength(80);
    expect(copy!.name.endsWith(" (from another device)")).toBe(true);
  });

  it("keeps both copies when another save lands between the check and the write", async () => {
    const db = fakeD1();
    const { cookie } = await signIn(db, { now: NOW });
    const t1 = ((await (await put(db, cookie, "d1", { name: "Lamp", doc, baseUpdatedAt: null }, NOW)).json()) as Put).updatedAt;
    // A second computer's save (also based on t1) commits just before this one writes.
    let raced = false;
    const racing = {
      ...db,
      prepare(sql: string) {
        if (!raced && /^\s*UPDATE designs/i.test(sql)) {
          raced = true;
          db.raw.prepare("UPDATE designs SET doc = ?, updated_at = ? WHERE id = 'd1'").run(JSON.stringify(newProject("other computer")), new Date(NOW + 500).toISOString());
        }
        return db.prepare(sql);
      },
    } as DB;
    const r = await handleDesigns(call("/api/designs/d1", { method: "PUT", body: { name: "Lamp", doc: newProject("this computer"), baseUpdatedAt: t1 }, cookie }), env(racing), NOW + 1000);
    expect(r.status).toBe(200);
    const body = (await r.json()) as Put;
    expect(body.copy?.name).toBe("Lamp (from another device)");
    const prompts = (db.raw.prepare("SELECT doc FROM designs").all() as { doc: string }[]).map((x) => JSON.parse(x.doc).prompt).sort();
    expect(prompts).toEqual(["other computer", "this computer"]);
  });

  it("keeps both when two first saves of one id arrive together", async () => {
    const db = fakeD1();
    const { userId, cookie } = await signIn(db, { now: NOW });
    let raced = false;
    const racing = {
      ...db,
      prepare(sql: string) {
        if (!raced && /^\s*INSERT INTO designs/i.test(sql)) {
          raced = true;
          db.raw.prepare("INSERT INTO designs VALUES ('d1', ?, 'Lamp', ?, ?)").run(userId, JSON.stringify(newProject("first")), new Date(NOW).toISOString());
        }
        return db.prepare(sql);
      },
    } as DB;
    const r = await handleDesigns(call("/api/designs/d1", { method: "PUT", body: { name: "Lamp", doc: newProject("second"), baseUpdatedAt: null }, cookie }), env(racing), NOW + 1000);
    expect(r.status).toBe(200);
    expect(((await r.json()) as Put).copy).toBeTruthy();
    const prompts = (db.raw.prepare("SELECT doc FROM designs").all() as { doc: string }[]).map((x) => JSON.parse(x.doc).prompt).sort();
    expect(prompts).toEqual(["first", "second"]);
  });

  it("makes every save later than the last", async () => {
    const db = fakeD1();
    const { cookie } = await signIn(db, { now: NOW });
    const t1 = ((await (await put(db, cookie, "d1", { name: "Lamp", doc, baseUpdatedAt: null })).json()) as Put).updatedAt;
    const t2 = ((await (await put(db, cookie, "d1", { name: "Lamp", doc, baseUpdatedAt: t1 })).json()) as Put).updatedAt;
    expect(Date.parse(t2)).toBeGreaterThan(Date.parse(t1));
  });

  it("validates the doc and the size", async () => {
    const db = fakeD1();
    const { cookie } = await signIn(db, { now: NOW });
    const bad = async (id: string, body: unknown) => {
      const r = await put(db, cookie, id, body);
      expect(r.status).toBe(400);
      return r;
    };
    expect(await (await bad("d1", { name: "Lamp", doc: { hello: 1 }, baseUpdatedAt: null })).json()).toEqual({ error: "invalid" });
    await bad("d1", { name: "", doc, baseUpdatedAt: null });
    await bad("d1", { name: "   ", doc, baseUpdatedAt: null });
    await bad("d1", { name: "x".repeat(81), doc, baseUpdatedAt: null });
    await bad("..%2Fx", { name: "Lamp", doc, baseUpdatedAt: null });
    await bad("d1", { name: "Lamp", doc, baseUpdatedAt: 5 });

    const sized = (n: number) => {
      const base = JSON.stringify({ name: "Lamp", doc: { ...doc, prompt: "" }, baseUpdatedAt: null });
      return JSON.stringify({ name: "Lamp", doc: { ...doc, prompt: "p".repeat(n - base.length) }, baseUpdatedAt: null });
    };
    expect(sized(DESIGN_MAX_BYTES + 1).length).toBe(DESIGN_MAX_BYTES + 1);
    expect((await put(db, cookie, "big", sized(DESIGN_MAX_BYTES + 1))).status).toBe(413);
    expect((await put(db, cookie, "big", sized(DESIGN_MAX_BYTES - 10))).status).toBe(200);
  });

  it("refuses a foreign origin", async () => {
    const db = fakeD1();
    const { cookie } = await signIn(db, { now: NOW });
    await put(db, cookie, "d1", { name: "Lamp", doc, baseUpdatedAt: null });
    expect((await put(db, cookie, "d1", { name: "Lamp", doc, baseUpdatedAt: null }, NOW, "https://evil.example")).status).toBe(403);
    expect((await del(db, cookie, "d1", NOW, "https://evil.example")).status).toBe(403);
    expect(rowOf(db, "d1")).toBeTruthy();
  });

  it("caps an account at 100 designs", async () => {
    const db = fakeD1();
    const { userId, cookie } = await signIn(db, { now: NOW });
    const ins = db.raw.prepare("INSERT INTO designs (id, user_id, name, doc, updated_at) VALUES (?, ?, 'x', ?, ?)");
    for (let i = 0; i < 100; i++) ins.run(`d${i}`, userId, JSON.stringify(doc), new Date(NOW).toISOString());
    const r = await put(db, cookie, "d100", { name: "One more", doc, baseUpdatedAt: null });
    expect(r.status).toBe(403);
    expect(await r.json()).toEqual({ error: "too many designs" });
    expect((await put(db, cookie, "d5", { name: "Again", doc, baseUpdatedAt: new Date(NOW).toISOString() })).status).toBe(200);
  });

  it("re-sends the refreshed session cookie", async () => {
    const db = fakeD1();
    const { cookie } = await signIn(db, { now: NOW });
    const r = await get(db, cookie, "/api/designs", NOW + 2 * 24 * 3600_000);
    expect(r.headers.getSetCookie().some((c) => c.startsWith("poiara_session="))).toBe(true);
  });

  it("keeps a design's installedAt, screenUpgradedAt and powerUpgradedAt", async () => {
    const db = fakeD1();
    const { cookie } = await signIn(db, { now: NOW });
    const marked = { ...doc, installedAt: "2026-12-01T00:00:00.000Z", screenUpgradedAt: "2026-12-20T12:00:00.000Z", powerUpgradedAt: "2026-12-21T12:00:00.000Z" };
    expect((await put(db, cookie, "d1", { name: "Lamp", doc: marked, baseUpdatedAt: null })).status).toBe(200);
    const back = (await (await get(db, cookie, "/api/designs/d1")).json()) as { doc: typeof marked };
    expect(back.doc).toEqual(marked);
  });

  it("routes /api/designs through the Worker", async () => {
    const r = await worker.fetch(call("/api/designs"), env(), {} as never);
    expect(r.status).toBe(401);
  });
});

describe("an account can't fill the database", () => {
  const big = (n: number) => ({ ...newProject("a lamp"), prompt: "x".repeat(n) });
  const rows = (db: DB) => Number((db.raw.prepare("SELECT count(*) AS n FROM designs").get() as { n: number }).n);

  it("counts a conflict copy against the 100 designs, and then changes nothing", async () => {
    const db = fakeD1();
    const { userId, cookie } = await signIn(db, { now: NOW });
    await put(db, cookie, "d1", { name: "Lamp", doc, baseUpdatedAt: null });
    for (let i = 1; i < DESIGNS_PER_USER; i++) db.raw.prepare("INSERT INTO designs VALUES (?, ?, 'x', '{}', ?)").run(`x${i}`, userId, new Date(NOW).toISOString());
    const before = rowOf(db, "d1");
    const r = await put(db, cookie, "d1", { name: "Lamp", doc: newProject("other"), baseUpdatedAt: "stale" });
    expect(r.status).toBe(403);
    expect(await r.json()).toEqual({ error: "too many designs" });
    expect(rowOf(db, "d1")).toEqual(before);
    expect(rows(db)).toBe(DESIGNS_PER_USER);
    expect((await put(db, cookie, "d1", { name: "Lamp", doc: newProject("other"), baseUpdatedAt: (before as { updated_at: string }).updated_at })).status).toBe(200);
  });

  it("holds each account to a total size, and lets a design that shrinks through", async () => {
    const db = fakeD1();
    const { userId, cookie } = await signIn(db, { now: NOW });
    const other = await signIn(db, { now: NOW });
    const at = new Date(NOW).toISOString();
    db.raw.prepare("INSERT INTO designs VALUES ('full', ?, 'x', ?, ?)").run(userId, "é".repeat(ACCOUNT_MAX_BYTES / 2), at);
    const r = await put(db, cookie, "d2", { name: "Lamp", doc, baseUpdatedAt: null });
    expect(r.status).toBe(403);
    expect(await r.json()).toEqual({ error: "account full" });
    expect((await put(db, cookie, "full", { name: "Lamp", doc, baseUpdatedAt: at })).status).toBe(200);
    expect((await put(db, cookie, "d2", { name: "Lamp", doc, baseUpdatedAt: null })).status).toBe(200);
    expect((await put(db, other.cookie, "d3", { name: "Lamp", doc, baseUpdatedAt: null })).status).toBe(200);
  });

  it("slows down past the saves one person makes, for that account alone", async () => {
    const db = fakeD1();
    const a = await signIn(db, { now: NOW });
    const b = await signIn(db, { now: NOW });
    for (let i = 0; i < SAVE_LIMIT.count; i++) expect((await put(db, a.cookie, `d${i % 5}`, { name: "Lamp", doc, baseUpdatedAt: null })).status, String(i)).toBeLessThan(404);
    const over = await put(db, a.cookie, "d1", { name: "Lamp", doc, baseUpdatedAt: null });
    expect(over.status).toBe(429);
    expect(await over.json()).toEqual({ error: "slow down" });
    expect((await put(db, b.cookie, "b1", { name: "Lamp", doc, baseUpdatedAt: null })).status).toBe(200);
    expect((await put(db, a.cookie, "d1", { name: "Lamp", doc, baseUpdatedAt: null }, NOW + SAVE_LIMIT.windowSec * 1000)).status).toBeLessThan(404);
  });

  it("300 out-of-date saves leave no more than the 100 designs", async () => {
    const db = fakeD1();
    const { cookie } = await signIn(db, { now: NOW });
    for (let i = 0; i < 300; i++) await put(db, cookie, "d1", { name: "Lamp", doc: big(1000), baseUpdatedAt: null }, NOW + i * 60_000);
    expect(rows(db)).toBeLessThanOrEqual(DESIGNS_PER_USER);
  });
});
