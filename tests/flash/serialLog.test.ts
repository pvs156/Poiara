import { describe, it, expect, vi } from "vitest";
import { appendChunk, openBotLog, PortBusyError } from "@/flash/serialLog";

const enc = new TextEncoder();

/** A SerialPort-like fake: `chunks` arrive on readable, then it ends (the bot unplugged). */
function fakePort(chunks: string[], opts: { openError?: unknown; hold?: boolean } = {}) {
  let cancelled = false;
  const port = {
    opened: 0,
    closed: 0,
    readable: null as ReadableStream<Uint8Array> | null,
    async open(o: { baudRate: number }) {
      if (opts.openError) throw opts.openError;
      expect(o.baudRate).toBe(115200);
      port.opened++;
      port.readable = new ReadableStream<Uint8Array>({
        start(c) {
          for (const s of chunks) c.enqueue(enc.encode(s));
          if (!opts.hold) c.close();
        },
        cancel() {
          cancelled = true;
        },
      });
    },
    async close() {
      port.closed++;
    },
    get cancelled() {
      return cancelled;
    },
  };
  return port;
}

const tick = () => new Promise((r) => setTimeout(r, 20));

describe("appendChunk", () => {
  it("joins a line split across reads and strips \\r", () => {
    let s = appendChunk({ lines: [], partial: "" }, "Hel");
    s = appendChunk(s, "lo\r\nWor");
    s = appendChunk(s, "ld\n");
    expect(s).toEqual({ lines: ["Hello", "World"], partial: "" });
  });
  it("keeps the last 200 lines", () => {
    let s = { lines: [] as string[], partial: "" };
    for (let i = 0; i < 250; i++) s = appendChunk(s, `line ${i}\n`);
    expect(s.lines).toHaveLength(200);
    expect(s.lines.at(-1)).toBe("line 249");
    expect(s.lines[0]).toBe("line 50");
  });
  it("keeps an unfinished line as partial", () => {
    expect(appendChunk({ lines: ["a"], partial: "" }, "b\nc")).toEqual({ lines: ["a", "b"], partial: "c" });
  });
});

describe("openBotLog", () => {
  it("reads lines at 115200 and says once when the bot goes away", async () => {
    const port = fakePort(["Poiara abc · bo", "dy pod\n"]);
    const onLines = vi.fn();
    const onClose = vi.fn();
    await openBotLog(port as unknown as SerialPort, onLines, onClose);
    await tick();
    expect(onLines.mock.calls.flat(1)).toEqual([["Poiara abc · body pod"]]);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(port.closed).toBe(1);
  });
  it("close() stops reading without reporting a disconnect", async () => {
    const port = fakePort(["hi\n"], { hold: true });
    const onClose = vi.fn();
    const log = await openBotLog(port as unknown as SerialPort, () => {}, onClose);
    await tick();
    await log.close();
    await tick();
    expect(port.cancelled).toBe(true);
    expect(port.closed).toBe(1);
    expect(onClose).not.toHaveBeenCalled();
  });
  it("a port that's already open is busy", async () => {
    const port = fakePort([], { openError: new DOMException("The port is already open.", "InvalidStateError") });
    await expect(openBotLog(port as unknown as SerialPort, () => {}, () => {})).rejects.toBeInstanceOf(PortBusyError);
  });
  it("a port another app holds is busy", async () => {
    const port = fakePort([], { openError: new Error("Failed to open serial port: device busy") });
    await expect(openBotLog(port as unknown as SerialPort, () => {}, () => {})).rejects.toBeInstanceOf(PortBusyError);
  });
  it("Chrome's message for a port another app or tab holds is busy", async () => {
    const port = fakePort([], { openError: new DOMException("Failed to execute 'open' on 'SerialPort': Failed to open serial port.", "NetworkError") });
    await expect(openBotLog(port as unknown as SerialPort, () => {}, () => {})).rejects.toBeInstanceOf(PortBusyError);
  });
  it("other open errors pass through", async () => {
    const err = new DOMException("The device was lost.", "NotFoundError");
    const port = fakePort([], { openError: err });
    await expect(openBotLog(port as unknown as SerialPort, () => {}, () => {})).rejects.toBe(err);
  });
});
