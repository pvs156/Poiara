/** The robot's side of settings.get and settings.set, and its own name on the network, run on the host. */
import { it, expect } from "vitest";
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
  const MAC = "A0B1C2D3E4F5";
  const fresh = () => modules.file("", "nvs");
  /** One start of a robot whose storage is this file. */
  const wifi = (nvs: string, ...steps: string[]) => lines("wifi", MAC, "240", nvs, ...steps);
  const setUp = ["start", "phone:1", "save:ssid=HomeNet&pass=correct horse", "on:192.168.1.20"];

  it("a robot with no Wi-Fi opens its own setup network, for two phones, and names it on its screen", () => {
    const out = wifi(fresh(), "start", "look");
    expect(out).toContain("network Poiara-Setup-E4F5 open, 2 phones");
    expect(out.at(-1)).toBe("[On your phone, join Wi-Fi Poiara-Setup-E4F5] [] wifi 0");
    expect(out.join("\n")).not.toMatch(/\njoin |\.local/);
  });
  it("a login typed on its page is stored once it works; the address follows, and setup closes", () => {
    const nvs = fresh();
    const out = wifi(nvs, ...setUp, "get:/", "+11", "look");
    expect(out).toContain("join HomeNet correct horse");
    expect(out).toContain("address Connected! Open http://poiara-e4f5.local or http://192.168.1.20");
    expect(out.filter((l) => l === "online" || l === "mdns poiara-e4f5")).toHaveLength(2);
    expect(out.join("\n")).toContain("Your bot is on Wi-Fi");
    expect(out).toContain("setup radio off");
    expect(out.at(-1)).toBe("[] [] wifi 1");
    // The next start joins at once, and never opens the setup network.
    const again = wifi(nvs, "start", "+1", "on:192.168.1.20");
    expect(again).toContain("join HomeNet correct horse");
    expect(again.join("\n")).not.toContain("network ");
    expect(again).toContain("mdns poiara-e4f5");
  });
  it("a wrong password leads back to the page with a message, and is not stored", () => {
    const nvs = fresh();
    const out = wifi(nvs, "start", "phone:1", "save:pick=HomeNet&pass=wrong word", "fail:15", "fail:15", "look", "get:/").join("\n");
    expect(out.match(/join HomeNet/g)).toHaveLength(2); // the first refusal may be a weak signal: it tries twice
    expect(out).toContain("[Password did not work. Try again on your phone.]");
    expect(out).toContain("<p class=bad>Password did not work. Check it and try again.</p>");
    expect(out).not.toContain("wrong word</");
    expect(wifi(nvs, "start")).toContain("network Poiara-Setup-E4F5 open, 2 phones");
  });
  it("the page lists the networks in reach, each once, as text; a login that can't be right is refused at once", () => {
    const page = wifi(fresh(), "near:HomeNet,<b>,HomeNet,,Cafe", "start", "get:/").join("\n");
    expect(page.match(/<option value="HomeNet">/g)).toHaveLength(1);
    expect(page).toContain('<option value="&lt;b&gt;">&lt;b&gt;</option>');
    const bad = wifi(fresh(), "start", "save:ssid=HomeNet&pass=short", "get:/").join("\n");
    expect(bad).toContain("A Wi-Fi password has at least 8 characters.");
    expect(bad).not.toMatch(/^join /m);
    expect(wifi(fresh(), "start", "save:pass=", "get:/").join("\n")).toContain("Pick your Wi-Fi network, or type its name.");
    expect(wifi(fresh(), "start", "save:ssid=Cafe&pass=")).toContain("join Cafe open");
  });
  it("any other address on the setup network leads to the page, and there is nothing else on it", () => {
    for (const path of ["/generate_204", "/update", "/erase", "/restart", "/settings"]) expect(wifi(fresh(), "start", `get:${path}`).slice(-2), path).toEqual(["Location: http://192.168.4.1/", "status 302"]);
  });
  it("after a login worked, the home network does not get to see the setup page", () => {
    expect(wifi(fresh(), ...setUp, "home:/").join("\n")).toContain("One moment. The bot is finishing its Wi-Fi setup.");
  });
  it("the router goes away and comes back: it joins again by itself, without the address filling the screen again", () => {
    const nvs = fresh();
    wifi(nvs, ...setUp);
    const out = wifi(nvs, "start", "on:192.168.1.20", "+60", "off", "look", "+120", "on:192.168.1.20", "look");
    expect(out.filter((l) => l.startsWith("address"))).toHaveLength(1);
    expect(out.filter((l) => l === "online")).toHaveLength(2);
    expect(out).toContain("[] [No Wi-Fi, retrying] wifi 0");
    expect(out.at(-1)).toBe("[] [] wifi 1");
    // a new address is worth showing
    expect(wifi(nvs, "start", "on:192.168.1.20", "off", "+1", "on:192.168.1.77").filter((l) => l.startsWith("address"))).toHaveLength(2);
  });
  it("a robot that was set up with older firmware keeps its Wi-Fi", () => {
    const nvs = fresh();
    expect(wifi(nvs, "old:HomeNet/correct horse", "start")).toContain("join HomeNet correct horse");
    expect(wifi(nvs, "start")).toContain("join HomeNet correct horse"); // copied: the radio's own is not needed again
  });
  it("plugged in three times in a row, each for a moment, it opens setup and keeps the login it has", () => {
    const nvs = fresh();
    wifi(nvs, ...setUp, "+11");
    const starts = [1, 2, 3].map(() => wifi(nvs, "start", "+2").join("\n"));
    expect(starts.map((s) => s.includes("network Poiara-Setup-E4F5"))).toEqual([false, false, true]);
    expect(wifi(nvs, "start")).toContain("join HomeNet correct horse");
    // a start that lasts breaks the row, and so does the installer's restart
    const calm = fresh();
    wifi(calm, ...setUp, "+11");
    for (const steps of [["start", "+2"], ["start", "+11"], ["start", "+2"], ["start", "+2"], ["reset", "start", "+2"]]) expect(wifi(calm, ...steps).join("\n")).not.toMatch(/^network /m);
  });
  it("two robots have two names, and the small screen gets the short form", () => {
    const said = (width: string) => lines("wifi", "A0B1C2D30A1B", width, fresh(), ...setUp).find((l) => l.startsWith("address"));
    expect(said("128")).toBe("address Connected! Open poiara-0a1b.local or 192.168.1.20");
    expect(said("0")).toBe("address Connected! Open http://poiara-0a1b.local or http://192.168.1.20");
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
    expect(lines("page", "A0B1C2D3E4F5", "ask", "POST", "/settings", "name=Rosie", `tz=${LONDON}`, "blink=90", "nodmin=0", "nodmax=100", "nodevery=60")).toEqual([
      `time zone ${LONDON}`,
      "Location: /",
      "status 303",
      `now Rosie|${LONDON}|60|70-100/60 saves 1`,
    ]);
  });
});
