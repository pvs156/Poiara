/** A chat server that takes the message and never answers. */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { load } from "../../c/_load";

beforeEach(() => vi.unstubAllGlobals());
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("a server that never answers", () => {
  it("a clear first message is built by the rules after the time limit", async () => {
    vi.useFakeTimers();
    vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
      const c = new AbortController();
      setTimeout(() => c.abort(new DOMException("timed out", "TimeoutError")), ms);
      return c.signal;
    });
    const t = await load();
    t.fetchMock.mockImplementation(((_url: string, init?: RequestInit) => new Promise((_, no) => init?.signal?.addEventListener("abort", () => no(init.signal!.reason)))) as never);
    let done = false;
    void t.send("a clock").then(() => (done = true));
    await vi.advanceTimersByTimeAsync(20_000);
    expect(done).toBe(false); // a slow answer still gets its time
    await vi.advanceTimersByTimeAsync(15_000);
    expect(done).toBe(true);
    expect(t.on()).toEqual(["clock"]);
  });
});
