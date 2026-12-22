/** A Pod takes many seconds to build, so builds of a design that has changed since must not hold up the one on show. */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { ProjectDoc } from "@/model/project";

type Msg = { id: number; project: { prompt: string }; want?: string };
class FakeWorker {
  static all: FakeWorker[] = [];
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onerror: (() => void) | null = null;
  got: Msg[] = [];
  dead = false;
  constructor() { FakeWorker.all.push(this); }
  postMessage(m: Msg) { this.got.push(m); }
  terminate() { this.dead = true; }
  finish(i = this.got.length - 1) { const m = this.got[i]; this.onmessage?.({ data: { id: m.id, ok: true, pieces: [m.project.prompt], coupons: [m.project.prompt] } }); }
}
const doc = (prompt: string) => ({ prompt }) as unknown as ProjectDoc;
const names = () => FakeWorker.all.map((w) => w.got.map((m) => m.project.prompt));
const settled = (p: Promise<unknown>) => p.then((v) => v, (e: Error) => e.name);
let client: typeof import("@/geometry/client");

beforeEach(async () => {
  FakeWorker.all = [];
  vi.useFakeTimers();
  vi.stubGlobal("Worker", FakeWorker);
  vi.resetModules();
  client = await import("@/geometry/client");
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("builds of a design that keeps changing", () => {
  it("skips the ones in between: only the first and the latest are built", async () => {
    const [a, b, c] = ["a", "b", "c"].map((x) => settled(client.buildInWorker(doc(x))));
    expect(names()).toEqual([["a"]]);
    FakeWorker.all[0].finish();
    expect(names()).toEqual([["a", "c"]]);
    FakeWorker.all[0].finish();
    expect([await a, await b, await c]).toEqual([["a"], "SupersededError", ["c"]]);
  });
  it("stops an outdated build that has already run for 3 seconds, and starts the latest at once", async () => {
    const a = settled(client.buildInWorker(doc("a")));
    vi.advanceTimersByTime(3000);
    const b = settled(client.buildInWorker(doc("b")));
    expect(FakeWorker.all[0].dead).toBe(true);
    expect(names()).toEqual([["a"], ["b"]]);
    FakeWorker.all[0].finish(); // a late answer from the stopped one changes nothing
    FakeWorker.all[1].finish();
    expect([await a, await b]).toEqual(["SupersededError", ["b"]]);
  });
  it("never drops the preview or the fit-test pieces", async () => {
    const preview = settled(client.buildInWorker(doc("preview"), { keep: true }));
    const coupons = settled(client.buildCouponsInWorker(doc("coupons")));
    vi.advanceTimersByTime(10_000);
    const a = settled(client.buildInWorker(doc("a")));
    expect(FakeWorker.all).toHaveLength(1);
    for (let i = 0; i < 3; i++) FakeWorker.all[0].finish();
    expect([await preview, await coupons, await a]).toEqual([["preview"], ["coupons"], ["a"]]);
  });
  it("fails every request when the builder can't start, and the next one tries again", async () => {
    const a = settled(client.buildInWorker(doc("a"), { keep: true }));
    const b = settled(client.buildInWorker(doc("b")));
    FakeWorker.all[0].onerror!();
    expect([await a, await b]).toEqual(["Error", "Error"]);
    const c = settled(client.buildInWorker(doc("c")));
    FakeWorker.all[1].finish();
    expect(await c).toEqual(["c"]);
  });
});
