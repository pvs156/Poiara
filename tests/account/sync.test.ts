import { describe, it, expect } from "vitest";
import { SignedOutError, type DesignsApi, type PutResult, type RemoteDesign } from "@/account/api";
import { freshen, saveOne, syncAll } from "@/account/sync";
import type { DesignsState, LocalDesign } from "@/model/designs";
import { newProject, type ProjectDoc } from "@/model/project";

const T0 = "2026-12-01T00:00:00.000Z";
const T1 = "2026-12-02T00:00:00.000Z";
const T2 = "2026-12-03T00:00:00.000Z";
type Row = { owner: string; name: string; doc: ProjectDoc; updatedAt: string };

/** An in-memory account that applies the Worker's PUT rules. */
function fakeApi(rows: Record<string, Row>, owner: string) {
  let clock = Date.parse(T2);
  let seq = 0;
  const puts: { id: string; baseUpdatedAt: string | null; name: string }[] = [];
  const tick = () => new Date(++clock).toISOString();
  const api: DesignsApi = {
    async list() {
      return Object.entries(rows)
        .filter(([, r]) => r.owner === owner)
        .map(([id, r]) => ({ id, name: r.name, updatedAt: r.updatedAt }));
    },
    async get(id): Promise<RemoteDesign> {
      const r = rows[id];
      if (!r || r.owner !== owner) throw new Error("not found");
      return { id, name: r.name, doc: structuredClone(r.doc), updatedAt: r.updatedAt };
    },
    async put(id, body): Promise<PutResult> {
      puts.push({ id, baseUpdatedAt: body.baseUpdatedAt, name: body.name });
      const r = rows[id];
      if (r && r.owner !== owner) return { notFound: true };
      let copy: { id: string; name: string; updatedAt: string } | undefined;
      if (r && r.updatedAt !== body.baseUpdatedAt) {
        const cid = `copy-${++seq}`;
        rows[cid] = { ...r, name: r.name + " (from another device)" };
        copy = { id: cid, name: rows[cid].name, updatedAt: r.updatedAt };
      }
      const updatedAt = tick();
      rows[id] = { owner, name: body.name, doc: structuredClone(body.doc), updatedAt };
      return copy ? { updatedAt, copy } : { updatedAt };
    },
    async remove(id) {
      delete rows[id];
    },
  };
  return { api, puts, rows };
}

const local = (id: string, prompt: string, over: Partial<LocalDesign> = {}): LocalDesign => ({
  id,
  name: null,
  doc: newProject(prompt),
  updatedAt: T0,
  baseUpdatedAt: null,
  dirty: true,
  ...over,
});
const ids = () => {
  let n = 0;
  return () => `new-${++n}`;
};
const find = (s: DesignsState, id: string) => s.designs.find((d) => d.id === id)!;

describe("syncAll", () => {
  it("uploads local designs as extras and downloads the account's", async () => {
    const f = fakeApi({ c: { owner: "me", name: "Clock", doc: newProject("a clock"), updatedAt: T1 } }, "me");
    const s: DesignsState = { designs: [local("a", "a lamp"), local("b", "a fan")], openId: "b" };
    const r = await syncAll(s, f.api, ids());
    expect(r.designs.map((d) => d.id).sort()).toEqual(["a", "b", "c"]);
    expect(r.openId).toBe("b");
    for (const id of ["a", "b"]) {
      expect(find(r, id).dirty).toBe(false);
      expect(find(r, id).baseUpdatedAt).toBe(f.rows[id].updatedAt);
    }
    expect(find(r, "c")).toMatchObject({ name: "Clock", baseUpdatedAt: T1, dirty: false });
    expect(find(r, "c").doc.prompt).toBe("a clock");
    expect(f.puts.map((p) => [p.id, p.baseUpdatedAt])).toEqual([
      ["a", null],
      ["b", null],
    ]);
  });

  it("never overwrites the account on sign-in", async () => {
    const x = { owner: "me", name: "X", doc: newProject("x"), updatedAt: T1 };
    const f = fakeApi({ x: { ...x } }, "me");
    await syncAll({ designs: [local("a", "a lamp")], openId: "a" }, f.api, ids());
    expect(f.rows.x).toEqual(x);
    expect(f.puts.map((p) => p.id)).toEqual(["a"]);
  });

  it("doesn't upload a design that was never touched", async () => {
    const f = fakeApi({}, "me");
    const r = await syncAll({ designs: [local("a", "", { dirty: false })], openId: "a" }, f.api, ids());
    expect(f.puts).toEqual([]);
    expect(r.designs.map((d) => d.id)).toEqual(["a"]);
  });

  it("gives designs from another account new ids", async () => {
    const theirs = { owner: "them", name: "Theirs", doc: newProject("theirs"), updatedAt: T1 };
    const f = fakeApi({ a: { ...theirs } }, "me");
    const r = await syncAll({ designs: [local("a", "mine", { baseUpdatedAt: T1, dirty: false }), local("z", "other")], openId: "a" }, f.api, ids());
    expect(r.openId).toBe("new-1");
    expect(r.designs.map((d) => d.id).sort()).toEqual(["new-1", "z"]);
    expect(find(r, "new-1")).toMatchObject({ dirty: false, baseUpdatedAt: f.rows["new-1"].updatedAt });
    expect(find(r, "new-1").doc.prompt).toBe("mine");
    expect(f.rows["new-1"].owner).toBe("me");
    expect(f.rows.a).toEqual(theirs);
  });

  it("takes the account copy when this browser has no edits", async () => {
    const f = fakeApi({ a: { owner: "me", name: "Lamp", doc: newProject("remote"), updatedAt: T2 } }, "me");
    const r = await syncAll({ designs: [local("a", "local", { baseUpdatedAt: T1, dirty: false })], openId: "a" }, f.api, ids());
    expect(find(r, "a").doc.prompt).toBe("remote");
    expect(find(r, "a")).toMatchObject({ baseUpdatedAt: T2, dirty: false, name: "Lamp" });
    expect(f.puts).toEqual([]);
  });

  it("keeps both when both changed", async () => {
    const f = fakeApi({ a: { owner: "me", name: "Lamp", doc: newProject("remote"), updatedAt: T2 } }, "me");
    const r = await syncAll({ designs: [local("a", "local", { name: "Lamp", baseUpdatedAt: T1, dirty: true })], openId: "a" }, f.api, ids());
    expect(r.designs).toHaveLength(2);
    expect(find(r, "a").doc.prompt).toBe("local");
    expect(find(r, "a").dirty).toBe(false);
    const other = r.designs.find((d) => d.id !== "a")!;
    expect(other.name).toBe("Lamp (from another device)");
    expect(other.doc.prompt).toBe("remote");
    expect(r.openId).toBe("a");
  });

  it("drops a clean design that was deleted from this account on another computer", async () => {
    const f = fakeApi({ b: { owner: "me", name: "Clock", doc: newProject("clock"), updatedAt: T1 } }, "me");
    const s: DesignsState = {
      designs: [local("a", "lamp", { owner: "me", baseUpdatedAt: T1, dirty: false }), local("b", "clock", { owner: "me", baseUpdatedAt: T1, dirty: false })],
      openId: "a",
    };
    const r = await syncAll(s, f.api, ids(), "me");
    expect(f.puts).toEqual([]);
    expect(r.designs.map((d) => d.id)).toEqual(["b"]);
    expect(r.openId).toBe("b");
    expect(f.rows.a).toBeUndefined();
  });

  it("re-uploads a design deleted elsewhere when this browser has unsaved edits", async () => {
    const f = fakeApi({}, "me");
    const r = await syncAll({ designs: [local("a", "lamp", { owner: "me", baseUpdatedAt: T1, dirty: true })], openId: "a" }, f.api, ids(), "me");
    expect(f.puts).toEqual([{ id: "a", baseUpdatedAt: null, name: "lamp" }]);
    expect(r.designs.map((d) => d.id)).toEqual(["a"]);
  });

  it("uploads clean designs saved to another account as extras", async () => {
    const f = fakeApi({ a: { owner: "them", name: "Lamp", doc: newProject("lamp"), updatedAt: T1 } }, "me");
    const r = await syncAll({ designs: [local("a", "lamp", { owner: "them", baseUpdatedAt: T1, dirty: false })], openId: "a" }, f.api, ids(), "me");
    expect(r.designs.map((d) => [d.id, d.owner])).toEqual([["new-1", "me"]]);
    expect(f.rows.a.owner).toBe("them");
  });

  it("marks saved and downloaded designs with the account", async () => {
    const f = fakeApi({ c: { owner: "me", name: "Clock", doc: newProject("a clock"), updatedAt: T1 } }, "me");
    const r = await syncAll({ designs: [local("a", "a lamp")], openId: "a" }, f.api, ids(), "me");
    expect(r.designs.map((d) => d.owner)).toEqual(["me", "me"]);
  });

  it("leaves local designs alone when the session has ended", async () => {
    const api: DesignsApi = {
      list: async () => {
        throw new SignedOutError();
      },
      get: async () => {
        throw new SignedOutError();
      },
      put: async () => {
        throw new SignedOutError();
      },
      remove: async () => {},
    };
    const s: DesignsState = { designs: [local("a", "a lamp")], openId: "a" };
    const before = structuredClone(s);
    await expect(syncAll(s, api, ids())).rejects.toBeInstanceOf(SignedOutError);
    expect(s).toEqual(before);
  });
});

describe("saveOne", () => {
  it("saves with the base it was based on and clears dirty", async () => {
    const f = fakeApi({ a: { owner: "me", name: "Lamp", doc: newProject("old"), updatedAt: T1 } }, "me");
    const r = await saveOne(local("a", "new", { name: "Lamp", baseUpdatedAt: T1 }), f.api, ids());
    expect(f.puts).toEqual([{ id: "a", baseUpdatedAt: T1, name: "Lamp" }]);
    expect(r.saved).toMatchObject({ id: "a", dirty: false, baseUpdatedAt: f.rows.a.updatedAt });
    expect(r.extra).toBeUndefined();
    expect(r.renamedFrom).toBeUndefined();
  });
});

describe("freshen", () => {
  it("freshen takes a newer account copy on open", async () => {
    const f = fakeApi({ a: { owner: "me", name: "Lamp", doc: newProject("newer"), updatedAt: T2 } }, "me");
    const d = await freshen(local("a", "older", { baseUpdatedAt: T1, dirty: false }), f.api);
    expect(d.doc.prompt).toBe("newer");
    expect(d.baseUpdatedAt).toBe(T2);
  });
  it("keeps local edits and an up-to-date copy", async () => {
    const f = fakeApi({ a: { owner: "me", name: "Lamp", doc: newProject("newer"), updatedAt: T2 } }, "me");
    const dirty = local("a", "mine", { baseUpdatedAt: T1, dirty: true });
    expect(await freshen(dirty, f.api)).toBe(dirty);
    const same = local("a", "same", { baseUpdatedAt: T2, dirty: false });
    expect((await freshen(same, f.api)).doc.prompt).toBe("same");
  });
});
