/** The firmware side of the device link, run on the host, and checked against the browser side line for line. */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { formatRequest, parseLinkLine, LINK_MAX_REPLY, LINK_MAX_REQUEST, LINK_PROTO } from "@/flash/deviceLink";
import { describeHost, hostCpp, FIRMWARE_DIR } from "../_kit/hostCpp";

const host = hostCpp("tests/v1/foundation/host/link_host.cpp");
const out = (...args: string[]) => host.run(...args).stdout;

describeHost(host, "link_core.h", () => {
  describe("linkParse", () => {
    it("reads the id, the command and the arguments", () => {
      expect(out("parse", "@poi 1 hello")).toBe("ok 1 hello -");
      expect(out("parse", '@poi 42 settings.set {"name":"Clocky","blink":4}')).toBe('ok 42 settings.set {"name":"Clocky","blink":4}');
      expect(out("parse", "@poi 9999 sim.time {}")).toBe("ok 9999 sim.time {}");
      expect(out("parse", "@poi 7 ping\r")).toBe("ok 7 ping -");
    });
    it("takes exactly what the browser's formatRequest writes", () => {
      const cases: [number, string, Record<string, unknown> | undefined][] = [
        [1, "hello", undefined],
        [250, "check.run", {}],
        [9999, "settings.set", { name: "Tick Tock", tz: "GMT0BST,M3.5.0/1,M10.5.0", blink: 4, nod: { min: 75, max: 105, every: 30 } }],
        [3, "beh.x1", { text: 'quote " and \\ slash', list: [1, 2, 3], on: true, none: null }],
        [4, "a", { t: "x".repeat(LINK_MAX_REQUEST - '@poi 4 a {"t":""}'.length) }],
      ];
      for (const [id, cmd, args] of cases) expect(out("parse", formatRequest(id, cmd, args).trimEnd()), cmd).toBe(`ok ${id} ${cmd} ${args === undefined ? "-" : JSON.stringify(args)}`);
    });
    it("ignores every line that is not a request: log text, replies to nobody, events", () => {
      for (const line of ["", "hello", "Reminder: stand up", "@evt button {}", "@poiX 1 ping", "@po", " @poi 1 ping", "poi 1 ping"]) expect(out("parse", line), line).toBe("none");
    });
    it("answers bad-request for a broken request, keeping the id when it has one", () => {
      const bad: [string, number][] = [
        ["@poi", 0], ["@poi ", 0], ["@poi x ping", 0], ["@poi 0 ping", 0], ["@poi 10000 ping", 0], ["@poi -1 ping", 0], ["@poi 12345 ping", 0],
        ["@poi 5", 5], ["@poi 5 ", 5], ["@poi 5 Ping", 5], ["@poi 5 1up", 5], ["@poi 5 a_b", 5], [`@poi 5 ${"x".repeat(25)}`, 5],
        ["@poi 5 ping not-json", 5], ["@poi 5 ping [1,2]", 5], ['@poi 5 ping "text"', 5], ["@poi 5 ping 7", 5], ['@poi 5 ping {"a":', 5], ["@poi 5  ping", 5],
      ];
      for (const [line, id] of bad) expect(out("parse", line), line).toBe(`err ${id} bad-request`);
      expect(out("parse", `@poi 5 ${"x".repeat(24)}`)).toBe(`ok 5 ${"x".repeat(24)} -`);
    });
    it("answers too-long for a request line over 512 bytes, and takes one of exactly 512", () => {
      const at = (n: number) => `@poi 6 echo {"t":"${"x".repeat(n - '@poi 6 echo {"t":""}'.length)}"}`;
      expect(at(512)).toHaveLength(512);
      expect(out("parse", at(512))).toMatch(/^ok 6 echo \{"t":"x+"\}$/);
      expect(out("parse", at(513))).toBe("err 6 too-long");
      expect(out("parse", at(900))).toBe("err 6 too-long");
    });
  });

  describe("linkDispatch", () => {
    it("finds a command in any of the tables and replies ok with its JSON", () => {
      expect(out("dispatch", "@poi 1 hello")).toBe(`@poi 1 ok {"proto":${LINK_PROTO},"fw":"host"}`);
      expect(out("dispatch", "@poi 2 ping")).toBe("@poi 2 ok {}");
      expect(out("dispatch", '@poi 3 beh.sum {"a":2,"b":40}')).toBe('@poi 3 ok {"sum":42}');
      expect(out("dispatch", '@poi 4 echo {"k":[1,{"z":true}],"s":"é"}')).toBe('@poi 4 ok {"got":{"k":[1,{"z":true}],"s":"é"}}');
    });
    it("a handler's own error becomes err <code> <text>, with no data", () => {
      expect(out("dispatch", '@poi 9 settings.set {"pins":{}}')).toBe("@poi 9 err refused only name, tz, blink and nod can be set");
      expect(out("dispatch", "@poi 9 beh.sum {}")).toBe("@poi 9 err bad-args a and b must be numbers");
    });
    it("an unknown command, a broken request and a long one get the dispatcher's own codes", () => {
      expect(out("dispatch", "@poi 8 check.run")).toBe("@poi 8 err unknown-command check.run"); // its table is still empty
      expect(out("dispatch", "@poi 8 nope")).toBe("@poi 8 err unknown-command nope");
      expect(out("dispatch", "@poi 8 Nope")).toMatch(/^@poi 8 err bad-request /);
      expect(out("dispatch", "@poi nope")).toMatch(/^@poi 0 err bad-request /);
      expect(out("dispatch", `@poi 8 echo {"t":"${"x".repeat(600)}"}`)).toMatch(/^@poi 8 err too-long /);
      expect(out("dispatch", "Reminder: stand up")).toBe("none");
    });
    it("a handler that asks the dispatcher again is told busy: one request at a time", () => {
      const reply = parseLinkLine(out("dispatch", "@poi 3 beh.reenter"));
      expect(reply.kind === "reply" && reply.reply.ok && (reply.reply.data as { inner: string }).inner).toMatch(/^@poi 77 err busy /);
      expect(out("dispatch", "@poi 4 ping")).toBe("@poi 4 ok {}"); // and it is free again afterwards
    });
    it("a reply line is at most 4608 bytes: a bigger answer becomes err too-long", () => {
      const fits = out("big", "4500");
      expect(fits.length).toBeLessThanOrEqual(LINK_MAX_REPLY);
      expect(fits).toMatch(/^@poi 5 ok \{"text":"x{4500}"\}$/);
      const edge = LINK_MAX_REPLY - '@poi 5 ok {"text":""}'.length;
      expect(out("big", String(edge))).toHaveLength(LINK_MAX_REPLY);
      expect(out("big", String(edge + 1))).toMatch(/^@poi 5 err too-long /);
      expect(out("big", "20000")).toMatch(/^@poi 5 err too-long /);
    });
    it("every reply it writes is one the browser parses", () => {
      const lines = ["@poi 1 hello", "@poi 2 ping", '@poi 3 beh.sum {"a":1,"b":2}', "@poi 9 settings.set {}", "@poi 8 nope", "@poi 8 Nope", "@poi x", `@poi 8 echo {"t":"${"x".repeat(600)}"}`];
      for (const line of lines) {
        const reply = parseLinkLine(out("dispatch", line));
        expect(reply.kind, line).toBe("reply");
      }
      const ok = parseLinkLine(out("dispatch", '@poi 3 beh.sum {"a":1,"b":2}'));
      expect(ok).toEqual({ kind: "reply", id: 3, reply: { ok: true, data: { sum: 3 } } });
      const err = parseLinkLine(out("dispatch", "@poi 9 settings.set {}"));
      expect(err).toEqual({ kind: "reply", id: 9, reply: { ok: false, code: "refused", message: "only name, tz, blink and nod can be set" } });
    });
  });

  describe("linkFormatEvent", () => {
    it("writes @evt <name> <json>, which the browser parses as an event", () => {
      const line = out("event", "beh.fire", '{"rule":"r1","at":"09:00"}');
      expect(line).toBe('@evt beh.fire {"rule":"r1","at":"09:00"}');
      expect(parseLinkLine(line)).toEqual({ kind: "event", event: { name: "beh.fire", data: { rule: "r1", at: "09:00" } } });
      expect(out("event", "button", "{}")).toBe("@evt button {}");
    });
    it("refuses a name that is not a name", () => {
      for (const name of ["Button", "a b", "", "x".repeat(25), "9lives"]) expect(out("event", name, "{}"), name).toBe("none");
    });
  });

  describe("linkCheckTables", () => {
    it("accepts the tables as they are, with an empty table among them", () => {
      expect(out("tables", "ok")).toBe("ok");
    });
    it("refuses a name used twice across tables, and names it", () => {
      expect(out("tables", "dup")).toBe("bad ping");
    });
    it("refuses a name that breaks the naming rule", () => {
      expect(out("tables", "badname")).toBe("bad Check.Run");
    });
  });

  describe("linkFeed, the line assembler", () => {
    const feed = (bytes: string) => out("feed", host.file(bytes)).split("\n").filter(Boolean);
    it("answers each request in a stream of bytes and lets log text pass", () => {
      expect(feed('Reminder: hi\n@poi 1 ping\r\n\n@poi 2 beh.sum {"a":1,"b":1}\nnoise @poi 3 ping\n@poi 4 hello\n')).toEqual(["none", "@poi 1 ok {}", "none", '@poi 2 ok {"sum":2}', "none", `@poi 4 ok {"proto":${LINK_PROTO},"fw":"host"}`]);
    });
    it("an over-long line is answered too-long once, and the next line is read normally", () => {
      const long = `@poi 6 echo {"t":"${"x".repeat(3000)}"}`;
      expect(feed(`${long}\n@poi 7 ping\n`)).toEqual([expect.stringMatching(/^@poi 6 err too-long /), "@poi 7 ok {}"]);
    });
    it("an over-long line of log text is dropped quietly", () => {
      expect(feed(`${"z".repeat(5000)}\n@poi 7 ping\n`)).toEqual(["none", "@poi 7 ok {}"]);
    });
    it("a line with no newline yet gets no answer", () => {
      expect(feed("@poi 1 ping")).toEqual([]);
    });
  });
});

describe("the link in the firmware sources", () => {
  const read = (f: string) => readFileSync(`${FIRMWARE_DIR}/${f}`, "utf8");
  it("link_core.h is plain C++: no Arduino.h, no Serial", () => {
    const core = read("link_core.h");
    expect(core).not.toMatch(/#include\s*<Arduino\.h>/);
    expect(core).not.toMatch(/\bSerial\b|\bmillis\(/);
    expect(core).toMatch(new RegExp(`LINK_MAX_REQUEST\\s*=\\s*${LINK_MAX_REQUEST}\\b`));
    expect(core).toMatch(new RegExp(`LINK_MAX_REPLY\\s*=\\s*${LINK_MAX_REPLY}\\b`));
    expect(core).toMatch(new RegExp(`LINK_PROTO\\s*=\\s*${LINK_PROTO}\\b`));
  });
  it("mod_link.h dispatches over the four tables in order, and its own table has hello and ping", () => {
    const mod = read("mod_link.h");
    expect(mod).toMatch(/LINK_TABLES\[\]\s*=\s*\{\s*CORE_COMMANDS,\s*BEHAVIOR_COMMANDS,\s*CHECK_COMMANDS,\s*IDENT_COMMANDS,\s*nullptr\s*\}/);
    expect(mod).toMatch(/CORE_COMMANDS\[\]\s*=\s*\{\s*\{"hello",[^}]+\},\s*\{"ping",[^}]+\},\s*\{nullptr,\s*nullptr\}\s*\}/);
    for (const key of ["proto", "fw", "chip", "mac", "settingsFormat", "unset", "body", "features"]) expect(mod, key).toContain(`"${key}"`);
    expect(mod).toContain('"ESP32-S3"');
    expect(mod).toMatch(/void setup_link\(\)/);
    expect(mod).toMatch(/void loop_link\(\)/);
    expect(mod).toMatch(/void link_event\(const char\* name, JsonObjectConst data\)/);
  });
  it("each stream's module has its own command table, ending the way the dispatcher expects", () => {
    for (const [file, table] of [["mod_behavior.h", "BEHAVIOR_COMMANDS"], ["mod_check.h", "CHECK_COMMANDS"], ["mod_ident.h", "IDENT_COMMANDS"]])
      expect(read(file), file).toMatch(new RegExp(`static const LinkCommand ${table}\\[\\]\\s*=\\s*\\{[\\s\\S]*\\{nullptr,\\s*nullptr\\}\\s*\\};`));
  });
});
