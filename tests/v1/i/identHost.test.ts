/** The robot's side of settings.get and settings.set, and its own name on the network, run on the host. */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { formatRequest, parseLinkLine } from "@/flash/deviceLink";
import { StoredSettingsSchema } from "@/devices/types";
import { FIRMWARE_DIR, describeHost, hostCpp } from "../_kit/hostCpp";
import { LONDON } from "./fixtures";

const host = hostCpp("tests/v1/i/host/ident_host.cpp");
const run = (...args: string[]) => {
  const lines = host.run("run", ...args).stdout.split("\n");
  const stored = JSON.parse(lines.pop()!);
  const saves = Number(lines.pop()!.replace("saves ", ""));
  return { stored, saves, replies: lines.map((l) => { const p = parseLinkLine(l); return p.kind === "reply" ? p.reply : { ok: false as const, code: "not-a-reply", message: l }; }), text: lines.join("\n") };
};
const set = (args: Record<string, unknown>) => formatRequest(1, "settings.set", args).trimEnd();

describeHost(host, "ident_core.h", () => {
  it("the suffix is the last four of the MAC as hello writes it, in the address and the setup network", () => {
    expect(host.run("suffix", "A0B1C2D3E4F5").stdout).toBe("E4F5 poiara-e4f5 Poiara-Setup-E4F5");
    expect(host.run("suffix", "A0B1C2D3000A").stdout).toBe("000A poiara-000a Poiara-Setup-000A");
  });
  it("settings.get gives the settings the browser reads, and never the device key", () => {
    const { replies, text, saves } = run("@poi 1 settings.get");
    expect(text).not.toContain("SECRET");
    expect(text).not.toContain('"device"');
    const r = replies[0];
    if (!r.ok) throw new Error(r.message);
    expect(StoredSettingsSchema.parse(r.data)).toMatchObject({ name: "Clocky", blink: 5, features: ["clock", "nod"], pins: { servo: 6 }, nod: { min: 70, max: 110, every: 0 }, body: "rounded-cube" });
    expect(saves).toBe(0);
  });
  it("settings.set changes name, time zone, blink and nod, saves once, and says what it now holds", () => {
    const { replies, stored, saves } = run(set({ name: "Rosie", tz: LONDON, blink: 9, nod: { min: 80, max: 100, every: 60 } }));
    const now = { name: "Rosie", tz: LONDON, blink: 9, nod: { min: 80, max: 100, every: 60 } };
    expect(replies[0]).toEqual({ ok: true, data: now });
    expect(stored).toMatchObject(now);
    expect(saves).toBe(1);
  });
  it("one field alone leaves the others, the key, the server, the features and the pins as they were", () => {
    const before = run().stored;
    expect(run(set({ blink: 12 })).stored).toEqual({ ...before, blink: 12 });
    expect(before.device).toBe("SECRET-DEVICE-KEY");
  });
  it("nod outside 70 to 110 is clamped, and swapped when it is the wrong way round", () => {
    expect(run(set({ nod: { min: 0, max: 180, every: 5 } })).stored.nod).toEqual({ min: 70, max: 110, every: 5 });
    expect(run(set({ nod: { min: 105, max: 75, every: 0 } })).stored.nod).toEqual({ min: 75, max: 105, every: 0 });
  });
  it.each([["features", ["clock"]], ["pins", { servo: 1 }], ["device", "x"], ["server", "https://x"], ["body", "pod"], ["wifi", "x"]])("refuses %s, and then changes nothing at all", (key, value) => {
    const { replies, stored, saves } = run(set({ name: "Rosie", [key]: value }));
    expect(replies[0]).toMatchObject({ ok: false, code: "not-allowed" });
    expect(stored).toEqual(run().stored);
    expect(saves).toBe(0);
  });
  it.each([
    ["an empty name", { name: "" }], ["a name over 24 bytes", { name: "x".repeat(25) }], ["a name that is a number", { name: 7 }], ["a name with a line break", { name: "a\nb" }],
    ["an empty zone", { tz: "" }], ["a zone over 63 bytes", { tz: "x".repeat(64) }], ["blink 0", { blink: 0 }], ["blink 61", { blink: 61 }], ["blink as text", { blink: "5" }],
    ["half a nod", { nod: { min: 80 } }], ["nod every -1", { nod: { min: 80, max: 100, every: -1 } }], ["nod every 3601", { nod: { min: 80, max: 100, every: 3601 } }], ["an extra nod key", { nod: { min: 80, max: 100, every: 0, pin: 3 } }],
  ])("refuses %s, and keeps the good fields beside it unchanged too", (_what, bad) => {
    const { replies, stored, saves } = run(set({ blink: 9, name: "Rosie", ...bad }));
    expect(replies[0]).toMatchObject({ ok: false, code: "bad-value" });
    expect(stored).toEqual(run().stored);
    expect(saves).toBe(0);
  });
  it("refuses a request with nothing in it", () => {
    expect(run("@poi 1 settings.set").replies[0]).toMatchObject({ ok: false, code: "bad-value" });
    expect(run("@poi 1 settings.set {}").replies[0]).toMatchObject({ ok: false, code: "bad-value" });
  });
  it("a save that fails is an error, and the robot goes back to what it had", () => {
    const { replies, stored } = run("fail", set({ name: "Rosie", blink: 9, nod: { min: 80, max: 100, every: 1 }, tz: LONDON }));
    expect(replies[0]).toMatchObject({ ok: false, code: "save-failed" });
    expect(stored).toEqual(run().stored);
  });
  it("a robot that was never set up takes no settings: it needs an install", () => {
    const { replies, saves } = run("unset", set({ name: "Rosie" }));
    expect(replies[0]).toMatchObject({ ok: false, code: "not-set-up" });
    expect(saves).toBe(0);
  });
});

const modules = hostCpp("tests/v1/i/host/modules_host.cpp", { flags: ["-I", "tests/v1/i/host/stubs"] });
const lines = (...args: string[]) => {
  const r = modules.run(...args);
  expect(r.status, r.stderr).toBe(0);
  return r.stdout.split("\n");
};

describeHost(modules, "mod_ident.h, on the running robot", () => {
  const apply = (features: string[], nods: boolean, args: Record<string, unknown>) => lines("set", JSON.stringify(features), nods ? "1" : "0", set(args));
  it("answers exactly settings.get and settings.set", () => {
    const rows = /IDENT_COMMANDS\[\] = \{([\s\S]*?)\n\};/.exec(readFileSync(`${FIRMWARE_DIR}/mod_ident.h`, "utf8"))![1];
    expect([...rows.matchAll(/\{"([^"]+)"/g)].map((m) => m[1])).toEqual(["settings.get", "settings.set"]);
    expect(lines("set", '["clock"]', "0", formatRequest(1, "settings.get").trimEnd())[0]).toMatch(/^@poi 1 ok .*"name":"Clocky"/);
  });
  it("a new time zone is used at once on a robot that tells the time, without a restart", () => {
    for (const feature of ["clock", "voice"]) expect(apply([feature], false, { tz: LONDON }), feature).toContain(`time zone ${LONDON}`);
    expect(apply(["face"], false, { tz: LONDON }).join("\n")).not.toContain("time zone");
  });
  it("new nod angles are used from the next nod, inside the safe range", () => {
    expect(apply(["nod"], true, { nod: { min: 80, max: 100, every: 60 } })).toContain("nod 90 80 100 90");
    expect(apply(["nod"], true, { nod: { min: 0, max: 180, every: 60 } })).toContain("nod 90 70 110 90");
  });
  it("a robot without a nodding head keeps its servo angles alone", () => {
    expect(apply(["clock"], false, { nod: { min: 80, max: 100, every: 60 } })).toContain("nod 90 70 110 90");
  });
  it("a refused change changes nothing on the running robot either", () => {
    const out = apply(["clock", "nod"], true, { nod: { min: 80, max: 100, every: 60 }, tz: LONDON, features: ["face"] });
    expect(out[0]).toMatch(/^@poi 1 err not-allowed/);
    expect(out.slice(1)).toEqual(["nod 90 70 110 90", "saves 0"]);
  });
});

describeHost(modules, "mod_wifi.h", () => {
  it("a robot with no Wi-Fi opens its own setup network, and names it on its screen", () => {
    expect(lines("wifi", "A0B1C2D3E4F5", "1", "1", "240")).toEqual([
      "portal timeout 180",
      "network Poiara-Setup-E4F5",
      "screen Join the Wi-Fi network Poiara-Setup-E4F5 on your phone to connect me.",
      "mdns poiara-e4f5",
      "screen Connected! Open http://poiara-e4f5.local or http://192.168.1.20",
      "wifi 1",
    ]);
  });
  it("two robots have two names, and the small screen gets the short form", () => {
    expect(lines("wifi", "A0B1C2D30A1B", "0", "1", "128")).toEqual(["portal timeout 180", "mdns poiara-0a1b", "screen Connected! Open poiara-0a1b.local or 192.168.1.20", "wifi 1"]);
    expect(lines("wifi", "A0B1C2D30A1B", "0", "1", "0")).toContain("screen Connected! Open http://poiara-0a1b.local or http://192.168.1.20");
  });
  it("without a network it claims no address", () => {
    const out = lines("wifi", "A0B1C2D3E4F5", "1", "0", "240");
    expect(out.join("\n")).not.toMatch(/mdns|\.local/);
    expect(out.slice(-2)).toEqual(["screen No Wi-Fi - working offline. Replug me to set up Wi-Fi.", "wifi 0"]);
  });
});

describeHost(modules, "mod_web.h", () => {
  it("the page shows which robot it is and its firmware version", () => {
    const page = lines("page", "A0B1C2D3E4F5").join("\n");
    expect(page).toContain("<h1>Clocky</h1><p>Robot <b>E4F5</b> &middot; firmware abc1234</p>");
    expect(page).toContain("<h2>Reminders</h2>");
    expect(page).toContain("Installing again from Poiara can keep these.");
  });
  it("its settings form still saves, and stays inside the limits", () => {
    expect(lines("page", "A0B1C2D3E4F5", "post", "name=Rosie", `tz=${LONDON}`, "blink=90", "nodmin=0", "nodmax=100", "nodevery=60")).toEqual([
      `time zone ${LONDON}`,
      "Location: /",
      "status 303",
      `now Rosie|${LONDON}|60|70-100/60 saves 1`,
    ]);
  });
});
