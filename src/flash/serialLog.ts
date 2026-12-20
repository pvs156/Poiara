/** Reading the bot's USB serial output, line by line, for the guide's "Your bot says" panel. */

export type LogState = { lines: string[]; partial: string };

/** Adds a chunk of text: complete lines go to `lines` (without \r), the unfinished tail stays in `partial`. Keeps the last `max` lines. */
export function appendChunk(state: LogState, chunk: string, max = 200): LogState {
  const parts = (state.partial + chunk).split("\n");
  const partial = parts.pop() ?? "";
  const lines = [...state.lines, ...parts.map((l) => (l.endsWith("\r") ? l.slice(0, -1) : l))];
  return { lines: lines.length > max ? lines.slice(-max) : lines, partial };
}

export class PortBusyError extends Error {
  constructor() {
    super("Close other apps or tabs using the bot's USB port, then try again.");
    this.name = "PortBusyError";
  }
}

/** Chrome says "already open" (this page holds it) or "Failed to open serial port" (another app or tab holds it). */
function isBusy(err: unknown): boolean {
  const name = err instanceof Error || err instanceof DOMException ? err.name : "";
  const msg = err instanceof Error || err instanceof DOMException ? err.message : String(err);
  return name === "InvalidStateError" || /already open|busy|in use|failed to open serial port/i.test(msg);
}

/**
 * Opens the port at 115200 and calls `onLines` with each batch of new complete lines.
 * `onClose` is called once if the bot goes away (the stream ends or errors); not after `close()`.
 */
export async function openBotLog(port: SerialPort, onLines: (lines: string[]) => void, onClose: () => void): Promise<{ close(): Promise<void> }> {
  try {
    await port.open({ baudRate: 115200 });
  } catch (e) {
    if (isBusy(e)) throw new PortBusyError();
    throw e;
  }
  const readable = port.readable;
  if (!readable) {
    await port.close().catch(() => {});
    throw new Error("The bot's USB port isn't readable.");
  }
  const decoder = new TextDecoderStream();
  const piped = readable.pipeTo(decoder.writable as WritableStream<Uint8Array>).catch(() => {});
  const reader = decoder.readable.getReader();
  let closing = false;
  let partial = "";

  const loop = (async () => {
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        const next = appendChunk({ lines: [], partial }, value, Infinity);
        partial = next.partial;
        if (next.lines.length) onLines(next.lines);
      }
    } catch {
      // The device went away mid-read.
    }
    if (partial && !closing) onLines([partial.replace(/\r$/, "")]);
    reader.releaseLock();
    await piped;
    await port.close().catch(() => {});
    if (!closing) onClose();
  })();

  return {
    async close() {
      if (closing) return;
      closing = true;
      await reader.cancel().catch(() => {});
      await loop;
    },
  };
}
