/** The firmware side of the device checks: check_core.h run on the host, and read back by the browser's own parser. */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { parseLinkLine } from "@/flash/deviceLink";
import { parseRun } from "@/commission/device";
import { describeHost, hostCpp, FIRMWARE_DIR } from "../_kit/hostCpp";

const host = hostCpp("tests/v1/h/host/check_host.cpp");
const reply = (mode: string, presses: number) => {
  const line = parseLinkLine(host.run(mode, String(presses)).stdout);
  if (line.kind !== "reply" || !line.reply.ok) throw new Error(`not a reply: ${JSON.stringify(line)}`);
  expect(line.id).toBe(7);
  return line.reply.data;
};

describeHost(host, "check_core.h", () => {
  it("the reply has every field, and the browser reads all of them", () => {
    const data = reply("online", 0);
    expect(data).toEqual({ wifi: true, ip: "192.168.1.20", clockSynced: true, time: "2026-12-21 14:05:09", buttonPresses: 0, uptimeMs: 61000 });
    expect(parseRun(data)).toEqual(data);
  });
  it("offline: every field is still there, the address and time empty", () => {
    expect(reply("offline", 0)).toEqual({ wifi: false, ip: "", clockSynced: false, time: "", buttonPresses: 0, uptimeMs: 61000 });
  });
  it("the press counter counts", () => {
    for (const n of [1, 2, 25]) expect(reply("online", n)).toMatchObject({ buttonPresses: n });
  });
  it("the longest values fit, unclipped", () => {
    expect(reply("worst", 0)).toMatchObject({ ip: "255.255.255.255", buttonPresses: 4294967295, uptimeMs: 4294967295 });
  });
});

describe("mod_check.h", () => {
  const src = readFileSync(`${FIRMWARE_DIR}/mod_check.h`, "utf8");
  it("counts each press in its hook and answers check.run", () => {
    expect(src).toMatch(/void check_note_button\(\)\s*\{\s*checkNotePress\(\w+\);\s*\}/);
    expect(src).toMatch(/\{"check\.run", \w+\}/);
  });
  it("never waits: no delay, and no network request", () => {
    expect(src).not.toMatch(/delay\(|HTTPClient|WiFiClient|\.connect\(/);
  });
});
