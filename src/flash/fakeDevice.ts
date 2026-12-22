/**
 * Test doubles for the device link: a bot that answers poi/1 with no hardware. `fakeLink` is a DeviceLink for unit
 * tests; `fakeSerialPort` is a SerialPort for tests that go through the real port code (and for end-to-end tests,
 * through the `__poiaraTestSerial` hook: tests/e2e/v1/kit.ts). No React, no zustand.
 */
import { LINK_MAX_REPLY, LINK_PROTO, createLink, type DeviceLink, type Hello } from "./deviceLink";

/** A command's handler: gets the request's arguments, returns the reply's data (or a promise of it). Throw to answer `err`; an error with a `code` uses it. */
export type FakeHandlers = Record<string, (args: unknown) => unknown>;
export type FakeOptions = { hello?: Partial<Hello>; /** Lines the bot prints when the port opens. */ log?: string[] };
/** What a test can make the fake bot do on its own. */
export type FakeControls = {
  /** Replace or add handlers while the test runs. */
  handlers: FakeHandlers;
  /** The bot sends `@evt <name> <json>`. */
  emit(name: string, data: Record<string, unknown>): void;
  /** The bot prints a log line. */
  print(line: string): void;
};

export const FAKE_HELLO: Hello = { proto: LINK_PROTO, fw: "fake", chip: "ESP32-S3", mac: "A0B1C2D3E4F5", settingsFormat: 1, unset: false, body: "pod", features: ["clock"] };

/** The bot's side of the conversation: one request line in, one reply line out. */
function answerer(handlers: FakeHandlers, opts: FakeOptions) {
  const builtin: FakeHandlers = { hello: () => ({ ...FAKE_HELLO, ...opts.hello }), ping: () => ({}) };
  return async (line: string): Promise<string | null> => {
    const m = /^@poi (\d{1,4}) ([a-z][a-z0-9.]{0,23})(?: (.*))?$/.exec(line.trim());
    if (!m) return line.startsWith("@poi") ? "@poi 0 err bad-request not a request" : null;
    const [, id, cmd, json] = m;
    let args: unknown;
    if (json !== undefined) {
      try {
        args = JSON.parse(json);
      } catch {
        return `@poi ${id} err bad-request arguments are not JSON`;
      }
    }
    const handler = handlers[cmd] ?? builtin[cmd];
    if (!handler) return `@poi ${id} err unknown-command ${cmd}`;
    try {
      const data = (await handler(args)) ?? {};
      const reply = `@poi ${id} ok ${JSON.stringify(data)}`;
      return reply.length > LINK_MAX_REPLY ? `@poi ${id} err too-long the reply is over ${LINK_MAX_REPLY} bytes` : reply;
    } catch (err) {
      const code = err && typeof err === "object" && "code" in err && typeof err.code === "string" ? err.code : "failed";
      return `@poi ${id} err ${code} ${err instanceof Error ? err.message : String(err)}`;
    }
  };
}

/** A DeviceLink with a fake bot behind it. `hello` and `ping` are answered unless `handlers` replaces them. */
export function fakeLink(handlers: FakeHandlers, opts: FakeOptions = {}): DeviceLink & FakeControls {
  const live = { ...handlers };
  const answer = answerer(live, opts);
  const core = createLink({
    canWrite: true,
    write: async (line) => {
      void answer(line).then((reply) => reply !== null && core.feed([reply]));
    },
    close: async () => {},
  });
  if (opts.log?.length) core.feed(opts.log);
  return Object.assign(core.link, {
    handlers: live,
    emit: (name: string, data: Record<string, unknown>) => core.feed([`@evt ${name} ${JSON.stringify(data)}`]),
    print: (line: string) => core.feed([line]),
  });
}

/**
 * A SerialPort with a fake bot behind it. Opening an open port fails the way Chrome does. `readOnly` leaves out the
 * writable side, like a port that can only be listened to. `unplug()` ends the stream, as pulling the cable does.
 */
export function fakeSerialPort(handlers: FakeHandlers, opts: FakeOptions & { readOnly?: boolean } = {}): SerialPort & FakeControls & { unplug(): void } {
  const live = { ...handlers };
  const answer = answerer(live, opts);
  const encoder = new TextEncoder();
  let out: ReadableStreamDefaultController<Uint8Array> | null = null;
  let isOpen = false;
  const send = (line: string) => {
    try {
      out?.enqueue(encoder.encode(`${line}\n`));
    } catch {
      // the stream was closed under us: the line is lost, as on a pulled cable
    }
  };
  const port: Record<string, unknown> = {
    readable: null,
    async open() {
      if (isOpen) throw new DOMException("The port is already open.", "InvalidStateError");
      isOpen = true;
      port.readable = new ReadableStream<Uint8Array>({
        start(controller) {
          out = controller;
          for (const line of opts.log ?? []) send(line);
        },
        cancel() {
          out = null;
        },
      });
      if (!opts.readOnly) {
        const decoder = new TextDecoder();
        let partial = "";
        port.writable = new WritableStream<Uint8Array>({
          write(chunk) {
            const lines = (partial + decoder.decode(chunk, { stream: true })).split("\n");
            partial = lines.pop() ?? "";
            for (const line of lines) void answer(line).then((reply) => reply !== null && send(reply));
          },
        });
      }
    },
    async close() {
      isOpen = false;
      out = null;
      port.readable = null;
      if (!opts.readOnly) port.writable = null;
    },
    handlers: live,
    emit: (name: string, data: Record<string, unknown>) => send(`@evt ${name} ${JSON.stringify(data)}`),
    print: (line: string) => send(line),
    unplug() {
      try {
        out?.close();
      } catch {
        // already closed
      }
      out = null;
    },
  };
  if (!opts.readOnly) port.writable = null;
  return port as unknown as SerialPort & FakeControls & { unplug(): void };
}
