/** `sim.time`: the test clock a bot can be given over USB, to replay a simulated script without waiting for the hours to pass. */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { hydrationReminder } from "@/behavior/preset";
import { formatRequest } from "@/flash/deviceLink";
import { describeHost, FIRMWARE_DIR } from "../_kit/hostCpp";
import { bot, mod } from "./moduleHost";

const src = (f: string) => readFileSync(`${FIRMWARE_DIR}/${f}`, "utf8");
const water = { rules: [hydrationReminder("water")] };
const at = (d: number, t: string) => `cmd:sim.time ${JSON.stringify({ d, t })}`;
const OFF = 'cmd:sim.time {"off":true}';

describeHost(mod, "sim.time", () => {
  it("moves the behavior clock, runs on from there, and says TEST CLOCK on the screen", () => {
    const out = bot(water).run("noclock", "boot", at(3, "08:59:58"), "look", "loop", "loop", "loop", "look");
    expect(out[2]).toBe('@poi 1 ok {"test":true,"d":3,"t":"08:59:58"}');
    expect(out[3]).toContain('status "TEST CLOCK"');
    expect(out[4]).toBe("");
    expect(out[5] + out[6]).toContain('@evt beh.fire {"d":3,"t":"09:00","rule":"water"}');
    expect(out[7]).toContain("/Time to drink some water/;");
  });
  it("a restart clears it: nothing of it is stored", () => {
    const b = bot(water);
    const before = b.run("clock:3:12:30", "boot", at(3, "09:00"), "loop", "look");
    expect(before[3]).toContain("beh.fire");
    expect(before[4]).toContain("writes 0");
    const after = b.run("clock:3:12:30", "boot", "loop", "look");
    expect(after[2]).toBe("");
    expect(after[3]).toContain('status ""');
  });
  it("can be set to the same time again, and turned off", () => {
    const out = bot(water).run("clock:3:12:30", "boot", at(3, "09:00"), "loop", at(3, "09:00"), "loop", OFF, "look", "loop");
    expect(out[3]).toContain("beh.fire");
    expect(out[5]).toContain("beh.fire");
    expect(out[6]).toBe('@poi 1 ok {"test":false}');
    expect(out[7]).toContain('status ""');
    expect(out[8]).not.toContain("beh.fire");
  });
  it("moved forward inside the minute a rule just ran in, it does not run the rule again; moved back, it does", () => {
    const out = bot(water).run("noclock", "boot", at(3, "08:59:58"), "loop", "loop", "loop", at(3, "09:00:40"), "loop", "loop", at(3, "09:00:00"), "loop");
    expect(out[3] + out[4] + out[5]).toContain("beh.fire");
    expect(out[7] + out[8]).not.toContain("beh.fire");
    expect(out[10]).toContain("beh.fire");
  });
  it("a one-time reminder goes off once on it, also when the clock moves on to the next day", () => {
    const out = bot({ rules: [] }).run("clock:3:12:0", "boot", "add:09:10:Call home", at(3, "09:10"), "loop", "press", at(3, "09:10:30"), "loop", at(4, "09:10"), "loop", "reminders", at(3, "09:09:59"), "loop", "loop");
    expect(out[4]).toContain("Reminder: Call home");
    expect(out[7]).not.toContain("Reminder:");
    expect(out[9]).not.toContain("Reminder:");
    expect(out[10]).toBe("Call home; stored 1");
    expect(out[12] + out[13]).toContain("Reminder: Call home"); // back to before it: a new try
  });
  it("turning it off brings back what really ran: the same real minute does not run twice", () => {
    const out = bot(water).run("clock:3:9:0", "boot", "loop", at(3, "11:30"), OFF, "loop");
    expect(out[2]).toContain("beh.fire");
    expect(out[5]).not.toContain("beh.fire");
  });
  it("quiet hours follow it", () => {
    const out = bot({ quietHours: { from: "22:00", to: "07:00" }, rules: [] }).run("clock:3:12:0", "boot", at(3, "23:00"), "remind:Shh");
    expect(out[3]).toContain('"t":"23:00","from":"reminder","text":"Shh","sound":false');
  });
  it("reminders on the bot follow it, and are not used up by it", () => {
    const b = bot({ rules: [] });
    const out = b.run("clock:3:12:0", "boot", "add:09:10:Call home", at(3, "09:10"), "loop", "loop", "reminders", "press", at(3, "09:10"), "loop", OFF, "loop", "clock:3:9:10", "loop", "reminders", "page");
    expect(out[4]).toContain('log "Reminder: Call home"');
    expect(out[5]).not.toContain("Reminder: Call home");
    expect(out[6]).toBe("Call home; stored 1");
    expect(out[9]).toContain("Reminder: Call home");
    expect(out[11]).not.toContain("Reminder:");
    expect(out[13]).toContain("Reminder: Call home"); // the real one, which uses it up
    expect(out[14]).toBe("stored 0");
    expect(out[15]).toBe("drawn");
  });
  it("refuses anything that is not a day and a time", () => {
    for (const args of ["", " {}", ' {"d":7,"t":"09:00"}', ' {"d":3}', ' {"t":"09:00"}', ' {"d":3,"t":"24:00"}', ' {"d":3,"t":"9:00"}', ' {"d":3,"t":"09:00:60"}', ' {"d":3,"t":"09:00x"}', ' {"d":"3","t":"09:00"}'])
      expect(bot(water).run("noclock", "boot", `cmd:sim.time${args}`, "look").slice(2).join(), args).toMatch(/^@poi 1 err bad-request .*status "time not set"/);
  });
});

/** What is drawn is checked in display.test.ts. */
describe("the test clock on the screen", () => {
  it("fits a request line, and the screen draws the test time with the words TEST CLOCK whatever else is showing", () => {
    expect(formatRequest(1, "sim.time", { d: 3, t: "08:59:58" }).length).toBeLessThan(100);
    const display = src("mod_display.h");
    expect(display).toContain("behavior_test_clock(");
    expect(display.match(/draw_note\(/g)!.length).toBeGreaterThanOrEqual(3);
  });
  it("while the clock is not set the screen says both: syncing, and that rules wait for the time", () => {
    const display = src("mod_display.h");
    expect(src("mod_clock.h")).toContain('"syncing time..."');
    expect(display).toMatch(/draw_time\(y0\)/);
    expect(display).not.toMatch(/if \(status\[0\]\)/);
  });
});
