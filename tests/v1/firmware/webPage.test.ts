/** The bot's own page: the time zone list, what it refuses, and who may use it. The real mod_web.h on a fake web server. */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { posixTz, TIME_ZONES } from "@/firmware/settings";
import { zoneRows, zonesHeader } from "@/firmware/zones";
import { describeHost, FIRMWARE_DIR, hostCpp } from "../_kit/hostCpp";

const bot = hostCpp("tests/v1/i/host/modules_host.cpp", { flags: ["-I", "tests/v1/i/host/stubs"] });
const ME = "A0B1C2D3E4F5";
const NEW_YORK = "EST5EDT,M3.2.0,M11.1.0";
const page = () => bot.run("page", ME).stdout;
const ask = (method: string, path: string, ...with_: string[]) => bot.run("page", ME, "ask", method, path, ...with_).stdout;
const option = (city: string) => new RegExp(`<option value=(\\d+)>${city}</option>`).exec(page())?.[1] ?? "?";

describe("zones.h, the bot's list of places", () => {
  it("is the app's list, as scripts/build-zones.ts writes it", () => {
    expect(readFileSync(`${FIRMWARE_DIR}/zones.h`, "utf8")).toBe(zonesHeader());
  });
  it("has every zone of the app's picker once, with the app's rule, by region", () => {
    const rows = zoneRows();
    expect(rows).toHaveLength(TIME_ZONES.length);
    expect(rows).toContainEqual({ region: "America", city: "New York", rule: posixTz("America/New_York") });
    expect(rows).toContainEqual({ region: "America", city: "Buenos Aires", rule: "<-03>3" });
    expect(new Set(rows.map((r) => `${r.region}/${r.city}`)).size).toBe(rows.length);
    const regions = rows.map((r) => r.region);
    expect(regions.filter((r, i) => r !== regions[i - 1])).toEqual([...new Set(regions)]);
    expect(regions.at(-1)).toBe("Other");
  });
});

describeHost(bot, "the time zone on the bot's page", () => {
  it("lists places by region, says which one it is on and what time it has, and keeps the code out of the way", () => {
    const html = page();
    expect(html).toContain('<optgroup label="Europe">');
    expect(html).toContain("As it is now: same time as New York");
    expect(html).toContain("09:05");
    expect(html.indexOf("<details>")).toBeGreaterThan(html.indexOf("</select>"));
    expect(html).toContain(`name=tz maxlength=63 value="${NEW_YORK}"`);
  });
  it("a place sets its rule, and wins over the code that came with the form", () => {
    const out = ask("POST", "/settings", `zone=${option("London")}`, `tz=${NEW_YORK}`);
    expect(out).toContain("time zone GMT0BST,M3.5.0/1,M10.5.0");
    expect(out).toContain("now Clocky|GMT0BST,M3.5.0/1,M10.5.0|5|70-110/0 saves 1");
  });
  it("a code that the clock can't use changes nothing about the time, and the rest is saved", () => {
    expect(ask("POST", "/settings", "name=Rosie", "tz=New York", "zone=999")).toContain(`now Rosie|${NEW_YORK}|5|70-110/0 saves 1`);
  });
  it.each(["UTC0", "IST-5:30", "<+0330>-3:30", "NST3:30NDT,M3.2.0,M11.1.0", "IST-1GMT0,M10.5.0,M3.5.0/1", "<-04>4<-03>,M9.1.6/24,M4.1.6/24", "IST-2IDT,M3.4.4/26,M10.5.0", "EST5EDT", "AAA3BBB,J60,300/-1:30"])("takes %s", (tz) => {
    expect(bot.run("tz", tz).stdout).toBe("yes");
  });
  it.each(["", "UTC", "New York", "America/New_York", "EST5EDT,M3.2.0", "EST5EDT,M13.2.0,M11.1.0", "EST5EDT,M3.2.0,M11.1.0,", "EST99", "<+03-3", `UTC0${" ".repeat(70)}`])("does not take %j", (tz) => {
    expect(bot.run("tz", tz).stdout).toBe("no");
  });
  it("takes every rule the app itself uses", () => {
    expect(zoneRows().filter((r) => bot.run("tz", r.rule).stdout !== "yes")).toEqual([]);
  });
});

describeHost(bot, "who may use the bot's page", () => {
  const form = ["name=Mine"];
  it.each(["poiara-e4f5.local", "POIARA-E4F5.local:80", "poiara-e4f5", "poiara-e4f5.lan", "192.168.1.20"])("opens at %s", (host) => {
    expect(ask("GET", "/", `header:Host=${host}`)).toContain("<h1>Clocky</h1>");
    expect(ask("POST", "/settings", `header:Host=${host}`, `header:Origin=http://${host}`, ...form)).toContain("now Mine|");
  });
  it.each(["evil.example", "poiara-e4f5.evil.example", "poiara-e4f5.local.evil.example", "192.168.1.2", ""])("does not answer to the name %j, which a page elsewhere can point at the bot", (host) => {
    for (const out of [ask("GET", "/", `header:Host=${host}`), ask("POST", "/settings", `header:Host=${host}`, ...form)]) {
      expect(out).toContain("status 403");
      expect(out).not.toContain("<h1>");
      expect(out).toContain("saves 0");
    }
  });
  it.each(["http://evil.example", "null", "https://poiara-e4f5.local", "http://poiara-e4f5.local.evil.example"])("a form sent from %s changes nothing", (origin) => {
    for (const path of ["/settings", "/look", "/picture"]) expect(ask("POST", path, `header:Origin=${origin}`, ...form)).toMatch(/status 403[\s\S]*saves 0/);
  });
  it("nothing changes by opening a link", () => {
    for (const path of ["/settings", "/look", "/picture"]) expect(ask("GET", path)).toContain("status 404");
  });
});

describeHost(bot, "the screen, on the bot's page", () => {
  it("offers the test picture and four corrections", () => {
    const html = page();
    expect(html).toContain("Show the test picture");
    expect(html.match(/type=checkbox/g)).toHaveLength(4);
  });
  it("a correction shows at once, with the test picture, and is saved", () => {
    expect(ask("POST", "/look", "look0=1", "look2=1")).toMatch(/look 5\ntest picture\n[\s\S]*saves 1/);
    expect(ask("POST", "/look")).toMatch(/look 0\ntest picture/);
    expect(ask("POST", "/picture")).toMatch(/^test picture\n[\s\S]*saves 0/);
  });
});
