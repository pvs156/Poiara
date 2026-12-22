/**
 * The device link: protocol poi/1, a request/response conversation with the bot over the same USB serial port its
 * log comes from (115200 8N1, text lines ended by "\n").
 *
 *   request   @poi <id> <cmd> [<json object>]
 *   reply     @poi <id> ok <json object>
 *             @poi <id> err <code> <text>
 *   event     @evt <name> <json object>
 *
 * Any other line is log text and passes through untouched. One request at a time: the browser queues.
 * No React, no zustand: the firmware side is firmware/poiara/link_core.h and mod_link.h.
 */
import { openBotLog } from "./serialLog";

export const LINK_PROTO = 1;
/** A request line is at most this many bytes (without its newline); a reply line at most LINK_MAX_REPLY. */
export const LINK_MAX_REQUEST = 512;
export const LINK_MAX_REPLY = 4608;

export type LinkReply<T> = { ok: true; data: T } | { ok: false; code: string; message: string };
/** The bot's answer to `hello`. Clients ignore keys they do not know. */
export type Hello = { proto: number; fw: string; chip: string; mac: string; settingsFormat: number; unset: boolean; body?: string; features?: string[] };
export type LinkEvent = { name: string; data: unknown };

export interface DeviceLink {
  /** false for a read-only port: requests fail with code "no-write", the log still works. */
  readonly canWrite: boolean;
  /**
   * Never rejects. Besides the bot's own error codes, the browser side answers "no-write", "timeout", "closed",
   * "bad-request" (a bad command name) and "too-long" (a line over 512 bytes).
   */
  request<T = unknown>(cmd: string, args?: Record<string, unknown>, opts?: { timeoutMs?: number }): Promise<LinkReply<T>>;
  /** Retried for up to 8 s: a board may restart when the port opens. The MAC comes back normalised. */
  hello(opts?: { tryMs?: number; totalMs?: number }): Promise<LinkReply<Hello>>;
  /** Log lines, in batches. A new listener first gets the lines this link has already read (the last 200). */
  onLog(fn: (lines: string[]) => void): () => void;
  onEvent(fn: (e: LinkEvent) => void): () => void;
  /** Called once if the bot goes away. Not called after close(). */
  onClose(fn: () => void): () => void;
  close(): Promise<void>;
}

const NAME = /^[a-z][a-z0-9.]{0,23}$/;
const MAX_ID = 9999;
const BACKLOG = 200;
const DEFAULT_TIMEOUT_MS = 2000;

/** `@poi <id> <cmd> [<json>]` plus its newline. Throws RangeError for an id outside 1–9999, a bad command name, or a line over 512 bytes. */
export function formatRequest(id: number, cmd: string, args?: Record<string, unknown>): string {
  if (!Number.isInteger(id) || id < 1 || id > MAX_ID) throw new RangeError(`A request id is 1 to ${MAX_ID}.`);
  if (!NAME.test(cmd)) throw new RangeError(`"${cmd}" is not a command name.`);
  const line = `@poi ${id} ${cmd}${args === undefined ? "" : ` ${JSON.stringify(args)}`}`;
  if (new TextEncoder().encode(line).length > LINK_MAX_REQUEST) throw new RangeError(`A request line is at most ${LINK_MAX_REQUEST} bytes.`);
  return `${line}\n`;
}

const jsonObject = (text: string): Record<string, unknown> | null => {
  try {
    const v: unknown = JSON.parse(text);
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
};

/** What one line from the bot is: a reply, an event, or log text (anything else, untouched). */
export function parseLinkLine(line: string): { kind: "reply"; id: number; reply: LinkReply<unknown> } | { kind: "event"; event: LinkEvent } | { kind: "log"; text: string } {
  const log = { kind: "log" as const, text: line };
  const s = line.endsWith("\r") ? line.slice(0, -1) : line;
  if (s.startsWith("@poi ")) {
    const m = /^@poi (\d{1,4}) (ok|err) (.*)$/.exec(s) ?? /^@poi (\d{1,4}) (err) ([a-z][a-z0-9.-]*)()$/.exec(s);
    if (!m) return log;
    const id = Number(m[1]);
    if (m[2] === "ok") {
      const data = jsonObject(m[3]);
      return data ? { kind: "reply", id, reply: { ok: true, data } } : log;
    }
    const e = /^([a-z][a-z0-9.-]*)(?: (.*))?$/.exec(m[3]);
    return e ? { kind: "reply", id, reply: { ok: false, code: e[1], message: e[2] ?? "" } } : log;
  }
  if (s.startsWith("@evt ")) {
    const m = /^@evt (\S+) (.*)$/.exec(s);
    const data = m && NAME.test(m[1]) ? jsonObject(m[2]) : null;
    return m && data ? { kind: "event", event: { name: m[1], data } } : log;
  }
  return log;
}

/** 12 upper-case hex digits with no separators, or "" when `s` is not a MAC. */
export function normalizeMac(s: string): string {
  const hex = s.replace(/[\s:.-]/g, "").toUpperCase();
  return /^[0-9A-F]{12}$/.test(hex) ? hex : "";
}

/** What a link needs from whatever carries its lines: a real port, or a fake. */
export type LinkTransport = { canWrite: boolean; write(line: string): Promise<void>; close(): Promise<void> };

/**
 * The protocol over any transport. Feed it the lines that arrive with `feed`, and call `gone` when the far end
 * goes away. openDeviceLink and the test doubles in fakeDevice.ts are both built on this.
 */
export function createLink(transport: LinkTransport): { link: DeviceLink; feed: (lines: string[]) => void; gone: () => void } {
  const logFns = new Set<(lines: string[]) => void>();
  const eventFns = new Set<(e: LinkEvent) => void>();
  const closeFns = new Set<() => void>();
  let backlog: string[] = [];
  let closed = false;
  let nextId = 1;
  let queue: Promise<unknown> = Promise.resolve();
  let waiting: { id: number; settle: (r: LinkReply<unknown>) => void } | null = null;

  const fail = <T,>(code: string, message: string): LinkReply<T> => ({ ok: false, code, message });
  const end = () => {
    closed = true;
    waiting?.settle(fail("closed", "The bot is not connected."));
    waiting = null;
  };

  const feed = (lines: string[]) => {
    const log: string[] = [];
    for (const line of lines) {
      const p = parseLinkLine(line);
      if (p.kind === "log") log.push(p.text);
      else if (p.kind === "event") for (const fn of [...eventFns]) fn(p.event);
      else if (waiting && waiting.id === p.id) {
        const w = waiting;
        waiting = null;
        w.settle(p.reply);
      } // else: a reply nobody is waiting for (it timed out): dropped
    }
    if (!log.length) return;
    backlog = [...backlog, ...log].slice(-BACKLOG);
    for (const fn of [...logFns]) fn(log);
  };

  const one = <T,>(cmd: string, args: Record<string, unknown> | undefined, timeoutMs: number): Promise<LinkReply<T>> => {
    if (closed) return Promise.resolve(fail("closed", "The bot is not connected."));
    const id = nextId;
    nextId = nextId >= MAX_ID ? 1 : nextId + 1;
    let line: string;
    try {
      line = formatRequest(id, cmd, args);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return Promise.resolve(fail(/bytes/.test(message) ? "too-long" : "bad-request", message));
    }
    return new Promise<LinkReply<T>>((resolve) => {
      const timer = setTimeout(() => {
        if (waiting?.id === id) waiting = null;
        resolve(fail("timeout", "The bot did not answer."));
      }, timeoutMs);
      waiting = {
        id,
        settle: (r) => {
          clearTimeout(timer);
          resolve(r as LinkReply<T>);
        },
      };
      transport.write(line).catch((err: unknown) => {
        if (waiting?.id !== id) return;
        waiting = null;
        clearTimeout(timer);
        resolve(fail("closed", err instanceof Error ? err.message : String(err)));
      });
    });
  };

  const link: DeviceLink = {
    canWrite: transport.canWrite,
    request<T = unknown>(cmd: string, args?: Record<string, unknown>, opts: { timeoutMs?: number } = {}) {
      if (!transport.canWrite) return Promise.resolve(fail<T>("no-write", "This USB port can only be read: the bot's log still works."));
      const run = queue.then(() => one<T>(cmd, args, opts.timeoutMs ?? DEFAULT_TIMEOUT_MS));
      queue = run;
      return run;
    },
    async hello(opts = {}) {
      if (!transport.canWrite) return fail("no-write", "This USB port can only be read: the bot's log still works.");
      const tryMs = opts.tryMs ?? 1000;
      const until = Date.now() + (opts.totalMs ?? 8000);
      for (;;) {
        const r = await link.request<Hello>("hello", undefined, { timeoutMs: tryMs });
        if (r.ok) {
          const mac = typeof r.data.mac === "string" ? normalizeMac(r.data.mac) : "";
          if (r.data.proto !== LINK_PROTO || typeof r.data.fw !== "string" || !mac) return fail("bad-reply", "The bot answered, but not with a poi/1 hello.");
          return { ok: true, data: { ...r.data, mac } };
        }
        if (r.code !== "timeout" || Date.now() >= until) return r;
      }
    },
    onLog(fn) {
      logFns.add(fn);
      if (backlog.length) fn([...backlog]);
      return () => void logFns.delete(fn);
    },
    onEvent(fn) {
      eventFns.add(fn);
      return () => void eventFns.delete(fn);
    },
    onClose(fn) {
      closeFns.add(fn);
      return () => void closeFns.delete(fn);
    },
    async close() {
      if (closed) return;
      end();
      await transport.close();
    },
  };

  const gone = () => {
    if (closed) return;
    end();
    for (const fn of [...closeFns]) fn();
  };
  return { link, feed, gone };
}

/**
 * Opens the port at 115200 and speaks poi/1 on it. Throws PortBusyError (src/flash/serialLog.ts) when another tab or
 * app holds the port. A port with no writable side gives a read-only link.
 */
export async function openDeviceLink(port: SerialPort): Promise<DeviceLink> {
  const encoder = new TextEncoder();
  let reader: { close(): Promise<void> } | null = null;
  const core = createLink({
    // A real port has no `writable` until it is open, so ask the object, not the value. A port without the
    // property at all (a read-only stand-in) gives a read-only link.
    canWrite: "writable" in port,
    // The writer is taken per line and given back, so close() never finds the stream locked.
    async write(line) {
      const writable = port.writable;
      if (!writable) throw new Error("The bot's USB port can't be written.");
      const writer = writable.getWriter();
      try {
        await writer.write(encoder.encode(line));
      } finally {
        writer.releaseLock();
      }
    },
    close: async () => reader?.close(),
  });
  reader = await openBotLog(port, core.feed, core.gone);
  return core.link;
}
