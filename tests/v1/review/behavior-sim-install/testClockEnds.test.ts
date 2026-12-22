/** The bot's test clock ends by itself when the page that set it is gone. The firmware's own files, in the host program: no board. */
import { it, expect } from "vitest";
import { hydrationReminder } from "@/behavior/preset";
import { describeHost } from "../../_kit/hostCpp";
import { bot, mod } from "../../g/moduleHost";

const water = { rules: [hydrationReminder("water")] };
const SET = 'cmd:sim.time {"d":1,"t":"12:10"}';
const KEEP = 'cmd:sim.time {"keep":true}';
const MIN = 60_000;

describeHost(mod, "a test clock nobody holds any more", () => {
  it("goes back to the real time after five minutes without a word from the page", () => {
    const out = bot(water).run("clock:3:12:30", "boot", SET, `wait:${4 * MIN}`, "look", `wait:${MIN + 1000}`, "look", KEEP);
    expect(out[4]).toContain('status "TEST CLOCK"');
    expect(out[6]).toContain('status ""');
    expect(out[7]).toBe('@poi 1 ok {"test":false}');
  });
  it("a page that is still there keeps it, without moving it", () => {
    const out = bot(water).run("clock:3:12:30", "boot", SET, `wait:${4 * MIN}`, KEEP, `wait:${4 * MIN}`, KEEP, "press", "look");
    expect(out[4]).toBe('@poi 1 ok {"test":true}');
    expect(out[7]).toContain('"d":1,"t":"12:18"');
    expect(out[8]).toContain('status "TEST CLOCK"');
  });
  it("what really ran before it is known again, so the same real minute does not run twice", () => {
    const out = bot(water).run("clock:3:9:0", "boot", "loop", SET, `wait:${5 * MIN + 1000}`, "loop");
    expect(out[2]).toContain("beh.fire");
    expect(out[4] + out[5]).not.toContain("beh.fire");
  });
  it("asking to keep a clock that is off does not start one", () => {
    const out = bot(water).run("clock:3:12:30", "boot", KEEP, "look");
    expect(out[2]).toBe('@poi 1 ok {"test":false}');
    expect(out[3]).toContain('status ""');
  });
});
