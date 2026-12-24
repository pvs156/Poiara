/** The facts the chat tells people, held against the simulator, the catalogue and the privacy page. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { factAnswer, factLines, privacyFact, USUAL_COST } from "@/chat/facts";
import { asksUndo, isPraise } from "@/chat/talk";
import { bomRows } from "@/derive/selectParts";
import { settingsFor } from "@/firmware/settings";
import type { FeatureId } from "@/model/ids";
import type { Behavior } from "@/model/v1/behavior";
import { simulate, stateAt, viewAt } from "@/sim/engine";
import { designWith } from "../_kit/docs";

const facts = factLines(["clock"]).join(" ");
const privacy = readFileSync("src/app/privacy/page.tsx", "utf8");
const water: Behavior = { rules: [{ id: "w", on: true, when: { kind: "at", time: "09:00", days: [0, 1, 2, 3, 4, 5, 6] }, do: [{ kind: "message", text: "Water" }] }] };
const run = (script: Parameters<typeof simulate>[2]) => simulate(settingsFor({ ...designWith(["clock", "face"], "retro-tv"), behavior: water }, { timeZone: "UTC" }), water, script, { start: { day: 3, time: "08:50" }, until: 2 * 3_600_000 });
const ran = (t: ReturnType<typeof run>) => t.entries.filter((e) => e.text.startsWith("Rule 1 runs")).length;

describe("the facts", () => {
  it("without Wi-Fi no time and no timed message, but a face", () => {
    const t = run([{ at: 0, type: "wifi-off" }, { at: 1, type: "power-on" }]);
    expect(ran(t)).toBe(0);
    expect(stateAt(t, 3_600_000).clockSet).toBe(false);
    expect(viewAt(t, 3_600_000)).toMatchObject({ face: true });
    expect(facts).toContain("needs Wi-Fi to set its clock");
  });
  it("a clock that is set carries on without Wi-Fi", () => {
    expect(ran(run([{ at: 0, type: "power-on" }, { at: 60, type: "wifi-off" }]))).toBe(1);
  });
  it("after a power cut the rules are still there, and a missed one is not made up for", () => {
    const cut = (off: number, on: number) => ran(run([{ at: 0, type: "power-on" }, { at: off, type: "power-off" }, { at: on, type: "power-on" }]));
    expect(cut(60, 120)).toBe(1);
    expect(cut(300, 1200)).toBe(0);
  });
  it("one USB-C cable and no battery on any parts list", () => {
    const all = designWith(["clock", "face", "reminders", "speech", "voice", "nod"], "retro-tv").parts.map((p) => p.partId);
    expect(all).toContain("esp32s3-waveshare");
    expect(all).toContain("charger-usbc-5v");
    expect(all).not.toContain("usbc-power-in");
    expect(all.join()).not.toMatch(/batter|lipo/);
  });
  it("the usual cost covers the plainest and the fullest robot", () => {
    const cost = (f: FeatureId[]) => bomRows(designWith(f, "retro-tv").parts, "US").reduce((a, r) => a + r.total, 0);
    for (const f of [["face"], ["clock"], ["clock", "face", "reminders"], ["clock", "face", "reminders", "speech", "voice"]] as FeatureId[][]) {
      expect(cost(f)).toBeGreaterThanOrEqual(USUAL_COST.from - 5);
      expect(cost(f)).toBeLessThanOrEqual(USUAL_COST.to + 5);
    }
  });
  it("names the same services as the privacy page", () => {
    for (const name of ["Cloudflare", "OpenRouter"]) {
      expect(privacyFact(["voice", "speech"])).toContain(name);
      expect(privacy).toContain(name);
    }
    expect(privacyFact(["speech"])).toContain("no microphone");
    expect(privacyFact(["clock"])).not.toContain("Cloudflare");
    expect(privacy).toMatch(/Amazon/);
    expect(privacy).toMatch(/AliExpress/);
  });
  it("claims nothing nobody has tried", () => {
    expect(facts).not.toMatch(/\b(?:easy|safe|solder-free)\b/i);
    expect(facts).toContain("nothing about building it is tested");
  });
  it.each([
    ["can it run on a battery?", /no battery/],
    ["how often do I need to charge it?", /USB-C/],
    ["does it work without wifi?", /needs Wi-Fi/],
    ["we get power cuts a lot. will it forget everything?", /saved on the robot/],
    ["does it record me or send my voice anywhere?", /no microphone/],
    ["who can hear what I say to it?", /no microphone/],
    ["where do I buy the parts?", /Amazon/],
    ["how much will it cost me?", /about \$\d+/],
    ["do I need to solder anything?", /solder/],
    ["can I wear it on my wrist?", /desk/],
    ["I don't have a 3D printer", /print service.*build pack/],
    ["how do I print it without a printer?", /print service/],
    ["how long does it take to build?", /60–150 minutes.*Nobody has timed.*\d h/],
    ["how long will the printing take?", /\d h/],
    ["how big is it?", /about \d+ cm wide, \d+ cm deep and \d+ cm tall/],
    ["what can you do?", /design.*parts.*wiring.*guide/i],
    ["is it safe to leave plugged in overnight?", /can't promise.*Unplug/],
    ["is it safe?", /can't promise/],
    ["How long does it take to charge?", /no battery/],
    ["Is my data safe?", /no microphone/],
    ["Is my wifi password safe?", /Wi-Fi/],
    ["add a camera so it can see who is at the door", /no camera/],
  ])("%s", (q, answer) => expect(factAnswer(q, designWith(["clock"]))).toMatch(answer));
  it.each(["How big is the screen?", "What size screws do I need?", "how wide is the cable?"])("doesn't give the body's size for: %s", (q) => expect(factAnswer(q, designWith(["clock"])) ?? "").not.toMatch(/cm wide/));
  it("doesn't give the building time for a delivery", () => expect(factAnswer("How long do the parts take to arrive?", designWith(["clock"])) ?? "").not.toMatch(/60–150/));
  it("says nothing about what it doesn't know", () => expect(factAnswer("who won the match?", designWith(["clock"]))).toBeNull());
});

describe("undo and thanks", () => {
  it.each(["undo that", "undo", "Undo it please", "actually no, go back to how it was", "no, change it back", "revert that", "go back", "put it back the way it was", "oops, undo the last change"])("undo: %s", (s) => expect(asksUndo(s)).toBe(true));
  it.each(["undo the red and make it blue", "make it lean back", "go back to the retro TV", "bring back the sound", "a clock"])("not undo: %s", (s) => expect(asksUndo(s)).toBe(false));
  it.each(["thanks, that's perfect!", "love it", "Thank you so much", "looks great", "wow, awesome"])("thanks: %s", (s) => expect(isPraise(s)).toBe(true));
  it.each(["a cute robot", "make it cute", "thanks, now make it red", "is it good?", "cute robot"])("not thanks: %s", (s) => expect(isPraise(s)).toBe(false));
});
