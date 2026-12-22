import { describe, it, expect, afterEach, vi } from "vitest";
import { readFileSync } from "node:fs";
import { LINK_PROTO, formatRequest, normalizeMac, openDeviceLink, parseLinkLine, type DeviceLink, type Hello } from "@/flash/deviceLink";
import { fakeLink, fakeSerialPort } from "@/flash/fakeDevice";
import { connectLink, currentLink, releaseLink, subscribeLink, withPortReleased } from "@/flash/linkSession";
import { PortBusyError } from "@/flash/serialLog";

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const g = globalThis as { __poiaraTestSerial?: unknown };
let open: DeviceLink[] = [];
afterEach(async () => {
  for (const l of open) await l.close();
  open = [];
  await releaseLink();
  delete g.__poiaraTestSerial;
});
const linkOn = async (port: SerialPort) => {
  const l = await openDeviceLink(port);
  open.push(l);
  return l;
};

describe("the poi/1 line format", () => {
  it("formats a request line: @poi <id> <cmd> [<json>], ended by a newline", () => {
    expect(LINK_PROTO).toBe(1);
    expect(formatRequest(1, "hello")).toBe("@poi 1 hello\n");
    expect(formatRequest(42, "settings.set", { name: "Clocky", blink: 4 })).toBe('@poi 42 settings.set {"name":"Clocky","blink":4}\n');
    expect(formatRequest(9999, "sim.time", {})).toBe("@poi 9999 sim.time {}\n");
  });
  it("refuses an id outside 1–9999, a bad command name, and a line over 512 bytes", () => {
    for (const id of [0, -1, 10000, 1.5, NaN]) expect(() => formatRequest(id, "ping"), String(id)).toThrow();
    for (const cmd of ["", "Hello", "1up", "a b", "a_b", "x".repeat(25), "é"]) expect(() => formatRequest(1, cmd), cmd).toThrow();
    expect(() => formatRequest(1, "x".repeat(24))).not.toThrow();
    expect(() => formatRequest(1, "settings.set", { name: "x".repeat(600) })).toThrow(/512/);
    const fits = formatRequest(1, "a", { t: "x".repeat(512 - '@poi 1 a {"t":""}'.length) });
    expect(new TextEncoder().encode(fits).length).toBe(513); // 512 bytes and the newline
    expect(() => formatRequest(1, "a", { t: "é".repeat(260) })).toThrow(/512/); // bytes, not characters
  });
  it("parses an ok reply, an err reply and an event", () => {
    expect(parseLinkLine('@poi 7 ok {"proto":1,"fw":"abc"}')).toEqual({ kind: "reply", id: 7, reply: { ok: true, data: { proto: 1, fw: "abc" } } });
    expect(parseLinkLine("@poi 7 ok {}\r")).toEqual({ kind: "reply", id: 7, reply: { ok: true, data: {} } });
    expect(parseLinkLine("@poi 12 err unknown-command no such command")).toEqual({ kind: "reply", id: 12, reply: { ok: false, code: "unknown-command", message: "no such command" } });
    expect(parseLinkLine("@poi 12 err busy")).toEqual({ kind: "reply", id: 12, reply: { ok: false, code: "busy", message: "" } });
    expect(parseLinkLine('@evt beh.fire {"rule":"r1","at":"09:00"}')).toEqual({ kind: "event", event: { name: "beh.fire", data: { rule: "r1", at: "09:00" } } });
    expect(parseLinkLine("@evt button {}")).toEqual({ kind: "event", event: { name: "button", data: {} } });
  });
  it("any other line is log text and passes through untouched", () => {
    const lines = ["Poiara abc · body pod · features: clock · 2.4in display on GPIO12/11/10/13/14/21", "Reminder: stand up", "", "@poi", "@poi x ok {}", "@poi 7 ok not-json", "@poi 7 ok [1]", "@poi 7 maybe {}", "@evt", "@evt Bad {}", "@evt boot nope", " @poi 7 ok {}", "@poi 0 ok {}x"];
    for (const text of lines) expect(parseLinkLine(text), text).toEqual({ kind: "log", text });
  });
  it("normalizeMac gives 12 upper-case hex digits with no separators", () => {
    expect(normalizeMac("a1:b2:c3:d4:e5:f6")).toBe("A1B2C3D4E5F6");
    expect(normalizeMac("A1-B2-C3-D4-E5-F6")).toBe("A1B2C3D4E5F6");
    expect(normalizeMac(" a1b2.c3d4.e5f6 ")).toBe("A1B2C3D4E5F6");
    expect(normalizeMac("A1B2C3D4E5F6")).toBe("A1B2C3D4E5F6");
    expect(normalizeMac("not a mac")).toBe("");
    expect(normalizeMac("A1B2C3")).toBe("");
  });
});

describe("a device link over a serial port", () => {
  it("hello and ping work against the fake device, and unknown keys are kept", async () => {
    const link = await linkOn(fakeSerialPort({}, { hello: { mac: "AABBCCDDEEFF", body: "pod", features: ["clock"] } }));
    expect(link.canWrite).toBe(true);
    const hello = await link.hello();
    expect(hello).toEqual({ ok: true, data: { proto: 1, fw: "fake", chip: "ESP32-S3", mac: "AABBCCDDEEFF", settingsFormat: 1, unset: false, body: "pod", features: ["clock"] } });
    expect((await link.request("ping")).ok).toBe(true);
  });
  it("a request reaches its handler with its arguments, and the reply comes back typed", async () => {
    const seen: unknown[] = [];
    const link = await linkOn(fakeSerialPort({ "settings.get": () => ({ name: "Clocky", blink: 5 }), "settings.set": (args) => (seen.push(args), { saved: true }) }));
    expect(await link.request<{ name: string }>("settings.get")).toEqual({ ok: true, data: { name: "Clocky", blink: 5 } });
    expect(await link.request("settings.set", { name: "Tock", nod: { min: 80, max: 100, every: 0 } })).toEqual({ ok: true, data: { saved: true } });
    expect(seen).toEqual([{ name: "Tock", nod: { min: 80, max: 100, every: 0 } }]);
  });
  it("an unknown command and a handler's own error come back as err replies, never as a rejection", async () => {
    const link = await linkOn(
      fakeSerialPort({
        "settings.set": () => {
          throw Object.assign(new Error("only name, tz, blink and nod can be set"), { code: "refused" });
        },
        "check.run": () => {
          throw new Error("kaput");
        },
      }),
    );
    expect(await link.request("nope")).toEqual({ ok: false, code: "unknown-command", message: "nope" });
    expect(await link.request("settings.set", { pins: {} })).toEqual({ ok: false, code: "refused", message: "only name, tz, blink and nod can be set" });
    expect(await link.request("check.run")).toEqual({ ok: false, code: "failed", message: "kaput" });
    expect(await link.request("Bad Name")).toMatchObject({ ok: false, code: "bad-request" });
    expect(await link.request("settings.set", { name: "x".repeat(600) })).toMatchObject({ ok: false, code: "too-long" });
  });
  it("one request at a time: the browser queues, and replies match their requests", async () => {
    let running = 0;
    let most = 0;
    const order: number[] = [];
    const slow = async (args: unknown) => {
      most = Math.max(most, ++running);
      await tick(15);
      running--;
      order.push((args as { n: number }).n);
      return args;
    };
    const link = await linkOn(fakeSerialPort({ "check.run": slow }));
    const replies = await Promise.all([1, 2, 3, 4].map((n) => link.request("check.run", { n })));
    expect(replies).toEqual([1, 2, 3, 4].map((n) => ({ ok: true, data: { n } })));
    expect(order).toEqual([1, 2, 3, 4]);
    expect(most).toBe(1);
  });
  it("a request with no reply times out with code timeout, and the next request still works", async () => {
    const link = await linkOn(fakeSerialPort({ "check.run": () => new Promise(() => {}), ping: () => ({ late: false }) }));
    const t0 = Date.now();
    expect(await link.request("check.run", undefined, { timeoutMs: 40 })).toMatchObject({ ok: false, code: "timeout" });
    expect(Date.now() - t0).toBeLessThan(1000);
    expect(await link.request("ping")).toEqual({ ok: true, data: { late: false } });
  });
  it("a late reply to a timed-out request is dropped, not given to the next one", async () => {
    const link = await linkOn(fakeSerialPort({ "check.run": async () => (await tick(60), { stale: true }), ping: async () => (await tick(80), { fresh: true }) }));
    expect(await link.request("check.run", undefined, { timeoutMs: 20 })).toMatchObject({ ok: false, code: "timeout" });
    expect(await link.request("ping", undefined, { timeoutMs: 500 })).toEqual({ ok: true, data: { fresh: true } });
  });
  it("log lines pass through to onLog; replies and events do not", async () => {
    const port = fakeSerialPort({}, { log: ["Poiara abc · body pod", "Reminder: stand up"] });
    const link = await linkOn(port);
    const log: string[] = [];
    link.onLog((lines) => log.push(...lines));
    await link.request("ping");
    port.emit("button", {});
    port.print("hello from the bot");
    await tick(20);
    expect(log).toEqual(["Poiara abc · body pod", "Reminder: stand up", "hello from the bot"]);
  });
  it("a later onLog listener first gets what this link has already read", async () => {
    const port = fakeSerialPort({}, { log: ["boot line"] });
    const link = await linkOn(port);
    await tick(20);
    const late: string[] = [];
    const off = link.onLog((lines) => late.push(...lines));
    expect(late).toEqual(["boot line"]);
    off();
    port.print("after off");
    await tick(20);
    expect(late).toEqual(["boot line"]);
  });
  it("events arriving between a request and its reply reach onEvent, in order, and do not disturb the reply", async () => {
    const port = fakeSerialPort({});
    port.handlers["beh.test"] = async () => {
      port.emit("beh.fire", { rule: "r1" });
      await tick(5);
      port.emit("alert.start", { text: "Stand up" });
      port.print("Reminder: Stand up");
      return { fired: 1 };
    };
    const link = await linkOn(port);
    const events: unknown[] = [];
    const log: string[] = [];
    link.onEvent((e) => events.push(e));
    link.onLog((l) => log.push(...l));
    expect(await link.request("beh.test")).toEqual({ ok: true, data: { fired: 1 } });
    await tick(10);
    expect(events).toEqual([{ name: "beh.fire", data: { rule: "r1" } }, { name: "alert.start", data: { text: "Stand up" } }]);
    expect(log).toEqual(["Reminder: Stand up"]);
  });
  it("a read-only port: canWrite is false, requests fail with no-write at once, and the log still works", async () => {
    const link = await linkOn(fakeSerialPort({ ping: () => ({}) }, { readOnly: true, log: ["still readable"] }));
    const log: string[] = [];
    link.onLog((l) => log.push(...l));
    expect(link.canWrite).toBe(false);
    const t0 = Date.now();
    expect(await link.request("ping")).toMatchObject({ ok: false, code: "no-write" });
    expect(await link.hello()).toMatchObject({ ok: false, code: "no-write" });
    expect(Date.now() - t0).toBeLessThan(500);
    await tick(20);
    expect(log).toEqual(["still readable"]);
  });
  it("hello is retried while the board restarts, and gives up after its budget", async () => {
    let calls = 0;
    const waking = fakeSerialPort({ hello: () => (++calls < 3 ? new Promise(() => {}) : { proto: 1, fw: "v", chip: "ESP32-S3", mac: "a1:b2:c3:d4:e5:f6", settingsFormat: 1, unset: false }) });
    const link = await linkOn(waking);
    const hello = await link.hello({ tryMs: 30, totalMs: 2000 });
    expect(calls).toBe(3);
    expect(hello.ok && hello.data.mac).toBe("A1B2C3D4E5F6");
    const silent = await linkOn(fakeSerialPort({ hello: () => new Promise(() => {}) }));
    const t0 = Date.now();
    expect(await silent.hello({ tryMs: 20, totalMs: 100 })).toMatchObject({ ok: false, code: "timeout" });
    expect(Date.now() - t0).toBeLessThan(1500);
  });
  it("a hello that is not a poi/1 hello is refused", async () => {
    const link = await linkOn(fakeSerialPort({ hello: () => ({ fw: "v" }) }));
    expect(await link.hello({ tryMs: 30, totalMs: 60 })).toMatchObject({ ok: false, code: "bad-reply" });
  });
  it("close() lets go of the port (it can be opened again) and does not call onClose; later requests fail with closed", async () => {
    const port = fakeSerialPort({});
    const link = await openDeviceLink(port);
    const gone = vi.fn();
    link.onClose(gone);
    await link.close();
    expect(gone).not.toHaveBeenCalled();
    expect(await link.request("ping")).toMatchObject({ ok: false, code: "closed" });
    const again = await linkOn(port);
    expect((await again.request("ping")).ok).toBe(true);
  });
  it("unplugging calls onClose once and fails the request in flight", async () => {
    const port = fakeSerialPort({ "check.run": () => new Promise(() => {}) });
    const link = await linkOn(port);
    const gone = vi.fn();
    link.onClose(gone);
    const pending = link.request("check.run", undefined, { timeoutMs: 5000 });
    await tick(10);
    port.unplug();
    expect(await pending).toMatchObject({ ok: false, code: "closed" });
    await tick(10);
    expect(gone).toHaveBeenCalledTimes(1);
  });
  it("a port another tab holds is reported as busy", async () => {
    const port = fakeSerialPort({});
    await linkOn(port);
    await expect(openDeviceLink(port)).rejects.toBeInstanceOf(PortBusyError);
  });
});

describe("fakeLink, the test double without a port", () => {
  it("answers hello and its handlers, emits events and log lines, and reports no-write when asked to be read-only", async () => {
    const link = fakeLink({ "check.run": () => ({ wifi: true, buttonPresses: 2 }) }, { hello: { mac: "001122334455", fw: "abc1234" }, log: ["boot"] });
    const hello: { ok: true; data: Hello } = (await link.hello()) as never;
    expect(hello.data.mac).toBe("001122334455");
    expect(hello.data.fw).toBe("abc1234");
    expect(await link.request("check.run")).toEqual({ ok: true, data: { wifi: true, buttonPresses: 2 } });
    expect(await link.request("nope")).toMatchObject({ ok: false, code: "unknown-command" });
    const log: string[] = [];
    const events: unknown[] = [];
    link.onLog((l) => log.push(...l));
    link.onEvent((e) => events.push(e));
    link.emit("check.button", { presses: 3 });
    link.print("a line");
    await tick(5);
    expect(log).toEqual(["boot", "a line"]);
    expect(events).toEqual([{ name: "check.button", data: { presses: 3 } }]);
    const gone = vi.fn();
    link.onClose(gone);
    await link.close();
    expect(gone).not.toHaveBeenCalled();
  });
});

describe("the link session: one open link per page", () => {
  it("has no link until asked, connects to the one allowed port without asking, and tells its subscribers", async () => {
    g.__poiaraTestSerial = fakeSerialPort({}, { hello: { mac: "AABBCCDDEEFF" } });
    const changes = vi.fn();
    const off = subscribeLink(changes);
    expect(currentLink()).toBeNull();
    const link = await connectLink({ mayAsk: false });
    expect(link).not.toBeNull();
    expect(currentLink()).toBe(link);
    expect(changes).toHaveBeenCalledTimes(1);
    expect(await connectLink({ mayAsk: false })).toBe(link); // the same link, not a second open
    await releaseLink();
    expect(currentLink()).toBeNull();
    expect(changes).toHaveBeenCalledTimes(2);
    off();
  });
  it("two callers at once share one connection", async () => {
    g.__poiaraTestSerial = fakeSerialPort({});
    const [a, b] = await Promise.all([connectLink({ mayAsk: true }), connectLink({ mayAsk: false })]);
    expect(a).toBe(b);
    expect(a).not.toBeNull();
  });
  it("with several allowed ports it connects only when it may ask, and takes the picked one", async () => {
    const picked = fakeSerialPort({}, { hello: { fw: "picked" } });
    g.__poiaraTestSerial = [fakeSerialPort({}), picked];
    expect(await connectLink({ mayAsk: false })).toBeNull();
    const link = await connectLink({ mayAsk: true });
    const hello = await link!.hello();
    expect(hello.ok && hello.data.fw).toBe("picked");
  });
  it("with no serial support there is no link", async () => {
    expect(await connectLink({ mayAsk: true })).toBeNull();
    expect(await connectLink({ mayAsk: true, pick: true })).toBeNull();
    expect(currentLink()).toBeNull();
  });
  describe("pick: choosing a robot when one is already allowed", () => {
    const fw = async (link: DeviceLink | null) => {
      const hello = await link!.hello();
      return hello.ok ? hello.data.fw : "no hello";
    };
    it("two bots plugged in, one allowed: without pick the allowed one is used and the picker never opens", async () => {
      const first = fakeSerialPort({}, { hello: { fw: "first" } });
      const second = fakeSerialPort({}, { hello: { fw: "second" } });
      g.__poiaraTestSerial = { allowed: [first], picked: second };
      expect(await fw(await connectLink({ mayAsk: true }))).toBe("first");
    });
    it("with pick the picker opens even though one port is allowed, and the picked bot is the link", async () => {
      const first = fakeSerialPort({}, { hello: { fw: "first" } });
      const second = fakeSerialPort({}, { hello: { fw: "second" } });
      g.__poiaraTestSerial = { allowed: [first], picked: second };
      expect(await fw(await connectLink({ mayAsk: true, pick: true }))).toBe("second");
    });
    it("with a link already open, pick switches the page's link to the picked bot and lets the first port go", async () => {
      const first = fakeSerialPort({}, { hello: { fw: "first" } });
      const second = fakeSerialPort({}, { hello: { fw: "second" } });
      g.__poiaraTestSerial = { allowed: [first], picked: second };
      const a = await connectLink({ mayAsk: false });
      const changes = vi.fn();
      const off = subscribeLink(changes);
      const b = await connectLink({ mayAsk: true, pick: true });
      expect(await fw(b)).toBe("second");
      expect(b).not.toBe(a);
      expect(currentLink()).toBe(b);
      expect(changes).toHaveBeenCalled();
      await first.open({ baudRate: 115200 }); // free again: opening it does not throw
      await first.close();
      off();
    });
    it("picking the bot that is already linked keeps the open link", async () => {
      const only = fakeSerialPort({}, { hello: { fw: "only" } });
      g.__poiaraTestSerial = { allowed: [only], picked: only };
      const a = await connectLink({ mayAsk: false });
      expect(await connectLink({ mayAsk: true, pick: true })).toBe(a);
      expect((await a!.request("ping")).ok).toBe(true);
    });
    it("a closed picker throws, and the link that was open stays open", async () => {
      const first = fakeSerialPort({}, { hello: { fw: "first" } });
      g.__poiaraTestSerial = { allowed: [first], picked: null };
      const a = await connectLink({ mayAsk: false });
      await expect(connectLink({ mayAsk: true, pick: true })).rejects.toThrow(/No port selected/);
      expect(currentLink()).toBe(a);
      expect((await a!.request("ping")).ok).toBe(true);
    });
    it("pick never opens the picker without a button press", async () => {
      const first = fakeSerialPort({}, { hello: { fw: "first" } });
      const second = fakeSerialPort({}, { hello: { fw: "second" } });
      g.__poiaraTestSerial = { allowed: [first], picked: second };
      expect(await fw(await connectLink({ mayAsk: false, pick: true }))).toBe("first");
    });
    it("a picked port counts as allowed afterwards, as in the browser", async () => {
      const first = fakeSerialPort({});
      const second = fakeSerialPort({}, { hello: { fw: "second" } });
      const serial = { allowed: [first], picked: second };
      g.__poiaraTestSerial = serial;
      await connectLink({ mayAsk: true, pick: true });
      expect(serial.allowed).toEqual([first, second]);
      await releaseLink();
      expect(await connectLink({ mayAsk: false })).toBeNull(); // two allowed now: only a button press may ask
    });
    it("a pick while another connect is still opening waits for it, then picks", async () => {
      const first = fakeSerialPort({}, { hello: { fw: "first" } });
      const second = fakeSerialPort({}, { hello: { fw: "second" } });
      g.__poiaraTestSerial = { allowed: [first], picked: second };
      const [a, b] = await Promise.all([connectLink({ mayAsk: false }), connectLink({ mayAsk: true, pick: true })]);
      expect(await fw(b)).toBe("second");
      expect(currentLink()).toBe(b);
      expect(a).not.toBe(b);
    });
  });
  it("when the bot is unplugged the session forgets the link and tells its subscribers", async () => {
    const port = fakeSerialPort({});
    g.__poiaraTestSerial = port;
    await connectLink({ mayAsk: false });
    const changes = vi.fn();
    const off = subscribeLink(changes);
    port.unplug();
    await tick(20);
    expect(currentLink()).toBeNull();
    expect(changes).toHaveBeenCalled();
    off();
  });
  it("withPortReleased gives the installer the port to itself, and connecting waits until it is done", async () => {
    const port = fakeSerialPort({});
    g.__poiaraTestSerial = port;
    await connectLink({ mayAsk: false });
    const steps: string[] = [];
    let during: Promise<DeviceLink | null> | null = null;
    const result = await withPortReleased(async () => {
      expect(currentLink()).toBeNull();
      await port.open({ baudRate: 921600 }); // the installer can open it: the link let go
      steps.push("installer has the port");
      during = connectLink({ mayAsk: false }).then((l) => (steps.push("reconnected"), l));
      await tick(30);
      await port.close();
      steps.push("installer done");
      return "installed";
    });
    expect(result).toBe("installed");
    const link = await during!;
    expect(steps).toEqual(["installer has the port", "installer done", "reconnected"]);
    expect(link).not.toBeNull();
    expect((await link!.request("ping")).ok).toBe(true);
  });
  it("withPortReleased passes the installer's failure on, and connecting works again afterwards", async () => {
    g.__poiaraTestSerial = fakeSerialPort({});
    await expect(withPortReleased(async () => Promise.reject(new Error("write failed")))).rejects.toThrow("write failed");
    expect(await connectLink({ mayAsk: false })).not.toBeNull();
  });
});

describe("the link's own files", () => {
  it.each(["src/flash/deviceLink.ts", "src/flash/linkSession.ts", "src/flash/fakeDevice.ts"])("%s uses no React and no zustand", (file) => {
    const src = readFileSync(file, "utf8");
    expect(src).not.toMatch(/from\s+["'](react|react-dom|zustand)(\/[^"']*)?["']/);
    expect(src).not.toMatch(/from\s+["']@\/(ui|stores|model\/store)/);
  });
});
