/** The CAD worker's side and the page's side of a request, with the CAD itself replaced. */
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";

const built = vi.hoisted(() => ({ pieces: 0, solids: 0 }));
vi.mock("@/geometry/build", () => ({
  buildPieces: async () => {
    built.pieces++;
    return { pieces: [{ name: "body", mesh: { positions: new Float32Array(9), normals: new Float32Array(9) }, stl: new Uint8Array(84), volume: 1 }], solids: { body: `solids ${built.pieces}` } };
  },
  buildSolids: () => (built.solids++, { body: "fresh solids" }),
}));
vi.mock("@/geometry/coupons", () => ({
  buildCoupons: (_p: unknown, solids: { body: string }) => [{ id: "screen-mount", from: "body", positions: new Float32Array(9), volume: 1, cutFrom: solids.body }],
}));

vi.mock("@/geometry/inside", () => ({ cutOpen: (_p: unknown, solids: { body: string }) => ({ inside: { cutFrom: solids.body }, issues: [] }) }));

import { createServer } from "@/geometry/serve";
import { bot } from "./mesh";

beforeEach(() => {
  built.pieces = 0;
  built.solids = 0;
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("the CAD worker", () => {
  it("answers a plain request with the pieces, as before, and never builds a fit-test piece for it", async () => {
    const { result, transfer } = await createServer()({ id: 1, project: bot("pod") });
    expect(result).toHaveProperty("pieces");
    expect(result).not.toHaveProperty("coupons");
    expect(transfer).toHaveLength(3);
  });
  it("cuts the fit-test pieces from the solids it just built for this design", async () => {
    const serve = createServer();
    const doc = bot("pod");
    await serve({ id: 1, project: doc });
    const { result } = await serve({ id: 2, project: { ...doc, prompt: "renamed" }, want: "coupons" });
    expect(result).toMatchObject({ coupons: [{ id: "screen-mount", cutFrom: "solids 1" }] });
    expect(built.solids).toBe(0);
  });
  it("builds them afresh when the design has changed since, or nothing was built", async () => {
    const serve = createServer();
    const doc = bot("pod");
    await serve({ id: 1, project: doc });
    const wider = { ...doc, shell: { ...doc.shell, params: { ...doc.shell.params, width: 150 } } };
    expect((await serve({ id: 2, project: wider, want: "coupons" })).result).toMatchObject({ coupons: [{ cutFrom: "fresh solids" }] });
    expect((await createServer()({ id: 1, project: doc, want: "coupons" })).result).toMatchObject({ coupons: [{ cutFrom: "fresh solids" }] });
    expect(built.solids).toBe(2);
  });
  it("asking twice cuts the same solids again without rebuilding them", async () => {
    const serve = createServer();
    const doc = bot("pod");
    await serve({ id: 1, project: doc, want: "coupons" });
    await serve({ id: 2, project: doc, want: "coupons" });
    expect(built.solids).toBe(1);
  });
  it("cuts the design open, and plans its wires, from the solids it just built", async () => {
    const serve = createServer();
    const doc = bot("pod");
    await serve({ id: 1, project: doc });
    expect((await serve({ id: 2, project: doc, want: "inside" })).result).toEqual({ opened: { inside: { cutFrom: "solids 1" }, issues: [] } });
    expect(built.solids).toBe(0);
  });
  it("plans the wires again when only they changed", async () => {
    const serve = createServer();
    const doc = bot("pod");
    await serve({ id: 1, project: doc });
    expect((await serve({ id: 2, project: { ...doc, pins: [] }, want: "inside" })).result).toMatchObject({ opened: { inside: { cutFrom: "solids 1" } } });
  });
});

describe("asking the CAD worker from the page", () => {
  type Msg = { id: number; want?: string };
  let sent: Msg[];
  let answer: (m: unknown) => void;
  let crash: () => void;
  let started: number;
  let stopped: number;
  async function client() {
    sent = [];
    started = 0;
    stopped = 0;
    vi.stubGlobal(
      "Worker",
      class {
        onmessage?: (e: { data: unknown }) => void;
        onerror?: (e: { message: string }) => void;
        constructor() {
          answer = (data) => this.onmessage!({ data });
          crash = () => this.onerror!({ message: "Failed to load" });
          started++;
        }
        terminate() {
          stopped++;
        }
        postMessage(m: Msg) {
          sent.push(m);
        }
      },
    );
    return import("@/geometry/client");
  }
  it("one request at a time, in order, and each answer goes to the request it belongs to", async () => {
    const c = await client();
    const pieces = c.buildInWorker(bot("pod"));
    const coupons = c.buildCouponsInWorker(bot("pod"));
    expect(sent.map((m) => m.want)).toEqual([undefined]);
    answer({ id: sent[0].id + 1, ok: true, pieces: ["someone else's"] });
    answer({ id: sent[0].id, ok: true, pieces: ["p"] });
    expect(sent.map((m) => m.want)).toEqual([undefined, "coupons"]);
    answer({ id: sent[1].id, ok: true, coupons: ["c"] });
    expect(await coupons).toEqual(["c"]);
    expect(await pieces).toEqual(["p"]);
  });
  it("a failed cut is an error the caller can show", async () => {
    const c = await client();
    const coupons = c.buildCouponsInWorker(bot("pod"));
    answer({ id: sent[0].id, ok: false, error: "no solid" });
    await expect(coupons).rejects.toThrow("no solid");
  });
  it("a worker that can't start fails the waiting requests instead of hanging, and the next request starts a new one", async () => {
    const c = await client();
    const first = c.buildCouponsInWorker(bot("pod"));
    crash();
    await expect(first).rejects.toThrow(/3D model builder/);
    const second = c.buildCouponsInWorker(bot("pod"));
    expect(started).toBe(2);
    answer({ id: sent[1].id, ok: true, coupons: [] });
    expect(await second).toEqual([]);
  });
  it("a worker that failed is shut down, and a late error from it doesn't touch the one that replaced it", async () => {
    const c = await client();
    const first = c.buildCouponsInWorker(bot("pod"));
    const oldCrash = crash;
    crash();
    await expect(first).rejects.toThrow(/3D model builder/);
    expect(stopped).toBe(1);
    const second = c.buildCouponsInWorker(bot("pod"));
    oldCrash();
    answer({ id: sent[1].id, ok: true, coupons: ["c"] });
    expect(await second).toEqual(["c"]);
    const third = c.buildCouponsInWorker(bot("pod"));
    expect(started).toBe(2);
    answer({ id: sent[2].id, ok: true, coupons: [] });
    await third;
  });
  it("a newer build stops the wire planning of the design before it", async () => {
    const c = await client();
    const old = c.openInWorker(bot("pod"));
    const said = expect(old).rejects.toThrow(c.SupersededError);
    const now = c.buildInWorker(bot("pod"));
    await said;
    expect(stopped).toBe(1);
    expect(sent.map((m) => m.want)).toEqual(["inside", undefined]);
    answer({ id: sent[1].id, ok: true, pieces: ["p"] });
    expect(await now).toEqual(["p"]);
  });
  it("planning the wires waits for the build, and doesn't drop it", async () => {
    const c = await client();
    const pieces = c.buildInWorker(bot("pod"));
    const opened = c.openInWorker(bot("pod"));
    answer({ id: sent[0].id, ok: true, pieces: ["p"] });
    answer({ id: sent[1].id, ok: true, opened: { issues: [] } });
    expect(await pieces).toEqual(["p"]);
    expect(await opened).toEqual({ issues: [] });
  });
});
