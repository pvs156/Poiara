/** The last step asks one question about each thing this robot does, in words that fit it, and says what nobody checked. */
import { describe, expect, it } from "vitest";
import { answerCheck, checksFor, guideTicks, notChecked, recordFindings, stateOf, testPassed } from "@/commission/checks";
import { hydrationReminder } from "@/behavior/preset";
import { hash, tick } from "@/guide/progress";
import { buildGuide } from "@/guide/steps";
import { testsFor } from "@/guide/troubleshoot";
import type { ProjectDoc } from "@/model/project";
import type { Rule } from "@/model/v1/behavior";
import { designWith } from "../v1/_kit/docs";

const AT = "2026-12-23T10:00:00.000Z";
const ids = (d: ProjectDoc) => testsFor(d).map((t) => t.id);
const ask = (d: ProjectDoc, id: string) => testsFor(d).find((t) => t.id === id)!.question;
const ruled = (d: ProjectDoc, ...rules: Rule[]): ProjectDoc => ({ ...d, behavior: { rules } }) as ProjectDoc;
const answerAll = (d: ProjectDoc, but: (id: string) => boolean = () => false): ProjectDoc =>
  checksFor(d).reduce((doc, c) => (c.source === "person" && !but(c.id) ? { ...doc, ...answerCheck(doc, c, "yes", AT) } : doc), d);
const finish = (d: ProjectDoc): ProjectDoc => ({ ...d, ...tick(d, buildGuide(d).find((s) => s.action === "test")!, true) });

describe("one question for each thing it does", () => {
  it("time, face, sound and nod, without a button to press", () => {
    const d = designWith(["clock", "face", "nod", "alarm-sound"]);
    expect(ids(d)).toEqual(["time", "face", "sound", "nod"]);
    expect(ask(d, "sound")).toMatch(/two short beeps when it started/);
    expect(ask(d, "nod")).toBe("Does the head nod when the bot starts?");
    expect(JSON.stringify(testsFor(d).map((t) => [t.question, t.onNo]))).not.toMatch(/press the button/i);
  });
  it("with a button, the button is part of the question", () => {
    const d = designWith(["clock", "nod", "dismiss-button", "alarm-sound"]);
    expect(ids(d)).toEqual(["time", "beep", "nod"]);
    expect(ask(d, "nod")).toBe("Does the head nod when the bot starts, and when you press the button?");
  });
  it("a button on a silent robot is asked about too", () => {
    expect(ids(designWith(["face", "dismiss-button"]))).toEqual(["face", "press"]);
  });
  it("each rule that runs is asked about, by what it does and when", () => {
    const d = ruled(designWith(["clock", "alarm-sound"]), hydrationReminder("water"), { ...hydrationReminder("off"), on: false });
    const rule = testsFor(d).filter((t) => t.id.startsWith("rule-"));
    expect(rule).toHaveLength(1);
    expect(rule[0]).toMatchObject({ id: "rule-water", later: true });
    expect(rule[0].question).toMatch(/^Every hour from 9 AM to 5 PM, .*: does it show “Time to drink some water” and sound its alarm\?$/);
  });
  it("what a rule replaces is not asked for: a start-up rule takes the place of the two beeps", () => {
    const d = ruled(designWith(["clock", "alarm-sound"]), { id: "hi", on: true, when: { kind: "startup" }, do: [{ kind: "happy" }] });
    expect(ids(d)).toEqual(["time", "rule-hi"]);
    expect(ask(d, "rule-hi")).toBe("Does it smile when it starts?");
  });
});

describe("answers from before", () => {
  it("a Yes to the nod question as it was worded still counts, in both places it is kept", () => {
    const d = designWith(["clock", "nod"]);
    const t = testsFor(d).find((x) => x.id === "nod")!;
    const old = t.was!.find((w) => w.question === "Does the head nod when the bot starts or when you press the button?")!;
    const inGuide = { ...d, guide: { ...d.guide, tests: { nod: { answer: "yes" as const, fp: hash(JSON.stringify(["nod", old.question, old.onNo])) } } } };
    const c = checksFor(d).find((x) => x.id === "person.nod")!;
    expect(stateOf(inGuide, c).state).toBe("pass");
    expect(c.wasFps.length).toBeGreaterThan(0);
    for (const fp of c.wasFps) expect(stateOf({ ...d, commission: { checks: { "person.nod": { status: "pass", source: "person", fp, at: AT } } } }, c).state).toBe("pass");
  });
});

describe("what was not checked", () => {
  const d = ruled(designWith(["clock", "alarm-sound"]), hydrationReminder("water"));
  it("a rule at a set time can wait, and is named; so are the robot's own checks", () => {
    const done = answerAll(d, (id) => id === "person.rule-water");
    expect(testPassed(done)).toBe(true);
    const left = notChecked(done);
    expect(left).toHaveLength(2);
    expect(left[0]).toMatch(/^“Time to drink some water” every hour from 9 AM to 5 PM/);
    expect(left[1]).toBe("what the robot can check itself over USB");
  });
  it("any other question can't wait", () => {
    expect(testPassed(answerAll(d, (id) => id === "person.sound"))).toBe(false);
  });
  it("a No to a rule stops it all the same", () => {
    const c = checksFor(d).find((x) => x.id === "person.rule-water")!;
    const done = answerAll(d, (id) => id === c.id);
    expect(testPassed({ ...done, ...answerCheck(done, c, "no", AT) })).toBe(false);
  });
  it("nothing is left once all of it has passed", () => {
    const done = answerAll(d);
    const found = Object.fromEntries(checksFor(d).flatMap((c) => (c.source === "device" ? [[c.id, { status: "pass" as const }]] : [])));
    expect(notChecked({ ...done, ...recordFindings(done, found, AT) })).toEqual([]);
  });
  it("a robot finished before there were more questions keeps its tick, and the new one is named", () => {
    const done = finish(answerAll(d, (id) => id === "person.sound" || id === "person.rule-water"));
    expect(guideTicks(done).has("test")).toBe(true);
    expect(notChecked(done)).toContain("the start-up beeps");
  });
});
