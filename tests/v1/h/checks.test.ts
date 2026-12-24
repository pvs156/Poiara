/** The design's one list of checks: their states, what a change does to them, and what the bot itself answers. */
import { describe, it, expect } from "vitest";
import { buildGuide } from "@/guide/steps";
import { setAnswer, shownDone, tick } from "@/guide/progress";
import { testsFor } from "@/guide/troubleshoot";
import { isBuilt } from "@/model/built";
import { importProjectJson, exportProjectJson } from "@/model/store";
import { CommissionSchema } from "@/model/v1/commission";
import type { ProjectDoc } from "@/model/project";
import type { PartId } from "@/model/ids";
import { answerCheck, checksFor, guideTicks, orphanFails, recordFindings, settleChecks, stateOf, testBlocked, type CheckState } from "@/commission/checks";
import { invalidateAfterInstall } from "@/commission/afterInstall";
import { invalidateFor } from "@/commission/invalidate";
import { judge, linkProblem, NOT_ANSWERING, parseRun, type Findings } from "@/commission/device";
import { replaceableParts, wiredPins } from "@/commission/operations";
import { revisionNote, savePosition } from "@/commission/resume";
import { olderWith as designWith, saved, LEGACY_DOC } from "../_kit/docs";

const AT = "2026-12-21T10:00:00.000Z";
const cube = designWith(["clock", "face", "nod", "reminders", "alarm-sound", "dismiss-button"], "rounded-cube");
const SCREEN: PartId = "ips-2.4-st7789";
const with_ = (doc: ProjectDoc, patch: Partial<ProjectDoc>): ProjectDoc => ({ ...doc, ...patch });
const check = (doc: ProjectDoc, id: string) => {
  const c = checksFor(doc).find((x) => x.id === id);
  if (!c) throw new Error(`no check ${id}`);
  return c;
};
const state = (doc: ProjectDoc, id: string): CheckState => stateOf(doc, check(doc, id)).state;
const answer = (doc: ProjectDoc, id: string, a: "yes" | "no") => with_(doc, answerCheck(doc, check(doc, id), a, AT));
const ticked = (doc: ProjectDoc, ...ids: string[]) => buildGuide(doc).filter((s) => ids.includes(s.id)).reduce((d, s) => with_(d, tick(d, s, true)), doc);
/** A display change by hand: the same wires on the older colour screen, as the substitution does it. */
const swapScreen = (doc: ProjectDoc): ProjectDoc => ({
  ...doc,
  parts: doc.parts.map((l) => (l.partId === SCREEN ? { ...l, partId: "ips-1.69-st7789" as const } : l)),
  pins: doc.pins.map((x) => (x.partId === SCREEN ? { ...x, partId: "ips-1.69-st7789" as const } : x)),
});
const allPass: Findings = { "device.board": { status: "pass" }, "device.firmware": { status: "pass" }, "device.wifi": { status: "pass" }, "device.clock": { status: "pass" }, "device.button": { status: "pass" } };

describe("one list of checks", () => {
  it("holds the person's questions, then what the bot can answer, each with its source and a fingerprint", () => {
    const list = checksFor(cube);
    expect(list.map((c) => [c.id, c.source])).toEqual([
      ["person.time", "person"], ["person.face", "person"], ["person.beep", "person"], ["person.nod", "person"], ["person.reminder", "person"],
      ["device.board", "device"], ["device.firmware", "device"], ["device.wifi", "device"], ["device.clock", "device"], ["device.button", "device"],
    ]);
    for (const c of list) expect(c.fp).toMatch(/^[0-9a-f]{8}$/);
    for (const c of list) expect(state(cube, c.id)).toBe("unchecked");
  });
  it("asks the bot only about what the design has", () => {
    const ids = checksFor(designWith(["speech"], "pod")).map((c) => c.id);
    expect(ids).not.toContain("device.button");
    expect(ids).not.toContain("device.clock");
  });
  it("names a step by its title, not by a number: the phone's list and the desktop's rail count differently", () => {
    for (const d of [cube, designWith(["clock", "speech", "voice"], "pod")]) for (const c of checksFor(d)) for (const line of c.fixes) expect(line).not.toMatch(/\bstep \d/i);
    expect(check(cube, "device.wifi").fixes[0]).toBe("Redo “Connect to Wi-Fi”.");
    expect(check(cube, "person.time").fixes.join(" ")).toContain("redo “Connect to Wi-Fi”");
  });
  it("reads an answer saved before this list existed, and leaves it in place", () => {
    const t = testsFor(cube).find((x) => x.id === "nod")!;
    const old = with_(cube, setAnswer(cube, t, "no"));
    expect(state(old, "person.nod")).toBe("fail");
    expect(state(with_(cube, setAnswer(cube, t, "yes")), "person.nod")).toBe("pass");
    const settled = with_(old, settleChecks(old, AT));
    expect(settled.guide.tests).toEqual(old.guide.tests);
    expect(state(settled, "person.nod")).toBe("fail");
    expect(settleChecks(settled, AT)).toEqual({});
  });
  it("an old answer whose question has changed needs a recheck; it does not vanish", () => {
    const doc = importProjectJson(JSON.stringify({ ...LEGACY_DOC, guide: { ...LEGACY_DOC.guide, tests: { time: { answer: "no", fp: "deadbeef" } } } }));
    expect(stateOf(doc, check(doc, "person.time"))).toMatchObject({ state: "recheck", was: "fail" });
  });
});

describe("a failed check never disappears", () => {
  it.each([["person.time"], ["device.wifi"]])("%s still reads fail after a save and a load", (id) => {
    const doc = id.startsWith("person") ? answer(cube, id, "no") : with_(cube, recordFindings(cube, { "device.wifi": { status: "fail" } }, AT));
    expect(state(importProjectJson(exportProjectJson(doc)), id)).toBe("fail");
  });
  it.each([["person.time"], ["device.wifi"]])("%s: changing what it depends on turns it into needs recheck, not into nothing", (id) => {
    const failed = id.startsWith("person") ? answer(cube, id, "no") : with_(cube, recordFindings(cube, { "device.wifi": { status: "fail" } }, AT));
    const changed = id === "person.time" ? swapScreen(failed) : with_(failed, { parts: failed.parts.map((l) => (l.partId === "power-hub" ? { ...l, qty: 2 } : l)) });
    expect(stateOf(changed, check(changed, id))).toMatchObject({ state: "recheck", was: "fail" });
  });
  it("a screen swapped with the same wires changes the check even though its words may not", () => {
    const ok = answer(cube, "person.nod", "yes");
    expect(state(swapScreen(ok), "person.nod")).toBe("pass"); // the screen is nothing to the servo
    expect(state(swapScreen(answer(cube, "person.time", "yes")), "person.time")).toBe("recheck");
  });
  it("a failed check the design no longer has is still listed, until the builder lets it go", () => {
    const failed = answer(cube, "person.nod", "no");
    const noNod = with_(failed, { features: failed.features.map((f) => (f.id === "nod" ? { ...f, enabled: false } : f)) });
    expect(checksFor(noNod).some((c) => c.id === "person.nod")).toBe(false);
    expect(orphanFails(noNod)).toEqual([{ id: "person.nod", label: "The head nods" }]);
    expect(orphanFails(failed)).toEqual([]);
  });
  it("a settled mismatch stays needs recheck, takes the Test tick with it once, and lets it be ticked again", () => {
    const done = ticked(answer(cube, "person.time", "yes"), "kit", "test");
    const swapped = swapScreen(done);
    const settled = with_(swapped, settleChecks(swapped, AT));
    expect(state(settled, "person.time")).toBe("recheck");
    expect(guideTicks(settled).has("test")).toBe(false);
    expect(settleChecks(settled, AT)).toEqual({});
    expect(guideTicks(ticked(settled, "test")).has("test")).toBe(true);
  });
});

describe("the Test step", () => {
  it("is closed by a No or a failed check, not by an unanswered one or a recheck", () => {
    expect(testBlocked(cube)).toBe(false);
    expect(testBlocked(answer(cube, "person.time", "no"))).toBe(true);
    expect(testBlocked(with_(cube, recordFindings(cube, { "device.wifi": { status: "fail" } }, AT)))).toBe(true);
    const swapped = swapScreen(answer(cube, "person.time", "no"));
    expect(testBlocked(swapped)).toBe(false);
  });
  it("its tick is hidden while a check fails, and back when it passes", () => {
    const done = ticked(cube, "test");
    const failed = answer(done, "person.time", "no");
    expect(guideTicks(failed).has("test")).toBe(false);
    expect(guideTicks(answer(failed, "person.time", "yes")).has("test")).toBe(true);
  });
});

describe("invalidateFor", () => {
  const wire = `wire-${SCREEN}`;
  const full = () => {
    let d = ticked(cube, "kit", "board", wire, "servo", "test");
    for (const id of ["person.time", "person.nod"]) d = answer(d, id, id === "person.time" ? "no" : "yes");
    return with_(d, recordFindings(d, allPass, AT));
  };
  it("replacing the screen clears its wire step, its checks and the Test tick, and nothing unrelated", () => {
    const doc = full();
    const before = saved(doc);
    const next = with_(doc, invalidateFor(doc, [SCREEN]));
    expect(doc).toEqual(before);
    const done = guideTicks(next);
    expect(done.has(wire)).toBe(false);
    expect(done.has("test")).toBe(false);
    for (const id of ["kit", "board", "servo"]) expect(done.has(id), id).toBe(true);
    expect(stateOf(next, check(next, "person.time"))).toMatchObject({ state: "recheck", was: "fail" });
    expect(state(next, "person.nod")).toBe("pass");
    expect(state(next, "person.beep")).toBe("unchecked");
    for (const id of Object.keys(allPass)) expect(stateOf(next, check(next, id)), id).toMatchObject({ state: "recheck", was: "pass" });
    expect(next.guide.tests).toEqual(doc.guide.tests);
  });
  it("works for a substitution: called with both screens before the swap, applied with it", () => {
    const doc = full();
    const next = swapScreen(with_(doc, invalidateFor(doc, [SCREEN, "ips-1.69-st7789"])));
    expect(state(next, "person.time")).toBe("recheck");
    expect(guideTicks(next).has("wire-ips-1.69-st7789")).toBe(false);
    expect(guideTicks(next).has("test")).toBe(false);
    expect(guideTicks(next).has("servo")).toBe(true);
  });
  it("a new board clears every wire step that ends on it, and the install and Wi-Fi steps", () => {
    const doc = ticked(cube, "kit", wire, "servo", "flash", "wifi", "close");
    const done = guideTicks(with_(doc, invalidateFor(doc, ["esp32s3-devkitc1"])));
    expect([...done].sort()).toEqual(["close", "kit"]);
  });
  it("a new power hub clears its own step and every step wired to it", () => {
    const doc = ticked(cube, "kit", "power", wire, "servo");
    expect([...guideTicks(with_(doc, invalidateFor(doc, ["power-hub"])))]).toEqual(["kit"]);
  });
  it.each([["a nodding design", cube], ["a Pod", designWith(["clock", "speech", "voice"], "pod")], ["a design from before the power hub", LEGACY_DOC as unknown as ProjectDoc]] as const)(
    "%s: every part the guide offers to replace has all its wiring undone, and the Test step with it",
    (_n, doc) => {
      const steps = buildGuide(doc);
      const all = ticked(doc, ...steps.map((s) => s.id));
      const offered = new Set(steps.flatMap(replaceableParts));
      expect(offered.size).toBeGreaterThan(1);
      for (const part of offered) {
        const ends = (x: (typeof doc.pins)[number]) => [x.partId, x.boardPin.startsWith("HUB-") ? "power-hub" : "esp32s3-devkitc1"];
        const wiring = steps.filter((s) => wiredPins(doc, s).some((x) => ends(x).includes(part))).map((s) => s.id);
        expect(wiring.length, part).toBeGreaterThan(0);
        const done = guideTicks(with_(all, invalidateFor(all, [part])));
        for (const id of [...wiring, "test"]) expect(done.has(id), `${part}: ${id}`).toBe(false);
        expect(done.has("kit"), part).toBe(true);
      }
    },
  );
  it("a different part needs its settings installed: the install step is undone and the changed-design note lists it", () => {
    const doc = ticked(cube, "kit", "display", wire, "servo", "flash", "wifi", "head", "close", "test");
    const left = with_(doc, savePosition(doc, 0));
    for (const next of [
      swapScreen(with_(left, invalidateFor(left, [SCREEN, "ips-1.69-st7789"]))),
      with_(swapScreen(left), invalidateFor(swapScreen(left), [SCREEN, "ips-1.69-st7789"])),
    ]) {
      const done = guideTicks(next);
      expect([...done].sort()).toEqual(["close", "head", "servo"]); // the others name or show the screen itself
      expect(revisionNote(next)!.steps.map((s) => s.id)).toEqual(expect.arrayContaining(["wire-ips-1.69-st7789", "flash", "test"]));
      expect(guideTicks(ticked(next, "flash")).has("flash")).toBe(true);
    }
    // the same part again needs no new settings
    expect(guideTicks(with_(left, invalidateFor(left, [SCREEN]))).has("flash")).toBe(true);
  });
  it("an install that succeeds ticks an install step the design's change had undone, and no other", () => {
    const doc = ticked(cube, "kit", "flash");
    const swapped = swapScreen(with_(doc, invalidateFor(doc, [SCREEN, "ips-1.69-st7789"])));
    expect(guideTicks(swapped).has("flash")).toBe(false);
    expect(guideTicks(with_(swapped, invalidateAfterInstall(swapped))).has("flash")).toBe(true);
    const never = ticked(cube, "kit");
    expect(guideTicks(with_(never, invalidateAfterInstall(never))).has("flash")).toBe(false);
  });
  it("never makes a built design look unbuilt: an upgrade on load would then change its parts", () => {
    const doc = ticked(cube, "test");
    expect(isBuilt(doc)).toBe(true);
    const next = with_(doc, invalidateFor(doc, [SCREEN]));
    expect(guideTicks(next).has("test")).toBe(false);
    expect(shownDone(next, buildGuide(next)).has("test")).toBe(false);
    expect(isBuilt(next)).toBe(true);
    expect(isBuilt(importProjectJson(exportProjectJson(next)))).toBe(true);
  });
  it("returns nothing for no parts, and for a design with nothing done", () => {
    expect(invalidateFor(full(), [])).toEqual({});
    expect(invalidateFor(cube, [SCREEN])).toEqual({});
  });
  it("after an install, the device results and the Test tick need rechecking; the answers and wire ticks stay", () => {
    const doc = full();
    const next = with_(doc, invalidateAfterInstall(doc));
    expect(state(next, "device.wifi")).toBe("recheck");
    expect(state(next, "person.nod")).toBe("pass");
    expect(state(next, "person.time")).toBe("fail");
    expect(shownDone(next, buildGuide(next)).has("test")).toBe(false);
    expect(guideTicks(next).has(wire)).toBe(true);
    expect(invalidateAfterInstall(cube)).toEqual({});
  });
  it("what it writes passes the schema unchanged", () => {
    const next = with_(full(), invalidateFor(full(), [SCREEN]));
    expect(CommissionSchema.parse(saved(next.commission))).toEqual(saved(next.commission));
  });
});

describe("what the bot answers", () => {
  const hello = { proto: 1, fw: "v7", chip: "ESP32-S3", mac: "A0B1C2D3E4F5", settingsFormat: 1, unset: false };
  const run = { wifi: true, ip: "192.168.1.20", clockSynced: true, time: "2026-12-21 14:05:09", buttonPresses: 0, uptimeMs: 60_000 };
  const ask = (over: Partial<Parameters<typeof judge>[0]> = {}) => judge({ hello, run, installVersion: "v7", knownMac: hello.mac, settingsOld: false, ...over });
  it("fills board, software, Wi-Fi and clock; the button waits for a press", () => {
    const f = ask();
    expect(Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.status]))).toEqual({ "device.board": "pass", "device.firmware": "pass", "device.wifi": "pass", "device.clock": "pass", "device.button": "unchecked" });
    expect(f["device.clock"]!.seen).toContain("14:05");
    expect(f["device.board"]!.seen).toContain("A0B1C2D3E4F5");
  });
  it("flags a different board, and records nothing else about it", () => {
    const f = ask({ knownMac: "FFFFFFFFFFFF" });
    expect(f["device.board"]!.status).toBe("fail");
    for (const id of ["device.firmware", "device.wifi", "device.clock", "device.button"] as const) expect(f[id]!.status, id).toBe("unchecked");
  });
  it("with no record of the board there is nothing to compare: not checked, with the reason", () => {
    const f = ask({ knownMac: null });
    expect(f["device.board"]).toMatchObject({ status: "unchecked" });
    expect(f["device.board"]!.seen).toMatch(/no record/);
    expect(f["device.wifi"]!.status).toBe("pass");
  });
  it("other software, or a bot without its settings, fails; an unknown version is not checked", () => {
    expect(ask({ installVersion: "v8" })["device.firmware"]!.status).toBe("fail");
    expect(ask({ hello: { ...hello, unset: true } })["device.firmware"]!.status).toBe("fail");
    expect(ask({ installVersion: null })["device.firmware"]!.status).toBe("unchecked");
  });
  it("the right version with an older design's settings is not a pass", () => {
    const f = ask({ settingsOld: true })["device.firmware"]!;
    expect(f.status).toBe("unchecked");
    expect(f.seen).toMatch(/Redo “Install the software”/);
    expect(ask({ settingsOld: true, installVersion: "v8" })["device.firmware"]!.status).toBe("fail");
  });
  it("while this app's version is still loading, the software waits and the rest is answered", () => {
    const f = ask({ installVersion: undefined });
    expect(f["device.firmware"]).toMatchObject({ status: "unchecked", seen: expect.stringMatching(/Comparing/) });
    expect(f["device.wifi"]!.status).toBe("pass");
  });
  it("no press takes back an earlier pass; it never makes a pass or a fail out of nothing", () => {
    const none: Findings = { "device.button": { status: "recheck", seen: "No press reached the bot." } };
    const after = (before: "pass" | "fail" | null) => {
      const doc = before ? with_(cube, recordFindings(cube, { "device.button": { status: before } }, AT)) : cube;
      return with_(doc, recordFindings(doc, none, "2026-12-22T10:00:00.000Z"));
    };
    expect(stateOf(after("pass"), check(cube, "device.button"))).toEqual({ state: "recheck", was: "pass", at: "2026-12-22T10:00:00.000Z", detail: "No press reached the bot." });
    expect(CommissionSchema.parse(saved(after("pass").commission))).toEqual(saved(after("pass").commission));
    expect(state(after("fail"), "device.button")).toBe("fail");
    expect(state(after(null), "device.button")).toBe("unchecked");
  });
  it("no Wi-Fi fails Wi-Fi and the clock; a clock still syncing just after a start is not checked", () => {
    const off = ask({ run: { ...run, wifi: false, ip: "", clockSynced: false, time: "" } });
    expect([off["device.wifi"]!.status, off["device.clock"]!.status]).toEqual(["fail", "fail"]);
    expect(ask({ run: { ...run, clockSynced: false, time: "", uptimeMs: 8000 } })["device.clock"]!.status).toBe("unchecked");
    expect(ask({ run: { ...run, clockSynced: false, time: "", uptimeMs: 80_000 } })["device.clock"]!.status).toBe("fail");
  });
  it("software that does not know check.run leaves the rest not checked, and says to install again", () => {
    const f = ask({ run: null });
    expect(f["device.board"]!.status).toBe("pass");
    for (const id of ["device.wifi", "device.clock", "device.button"] as const) {
      expect(f[id]!.status).toBe("unchecked");
      expect(f[id]!.seen).toMatch(/install/i);
    }
  });
  it("reads a reply with missing or wrong fields as not sensed", () => {
    expect(parseRun({ wifi: true, buttonPresses: 2 })).toEqual({ wifi: true, buttonPresses: 2 });
    expect(parseRun({ wifi: "yes", buttonPresses: -1, time: 4 })).toEqual({});
    expect(parseRun("x")).toBeNull();
    expect(judge({ hello, run: parseRun({ wifi: true }), installVersion: "v7", knownMac: null, settingsOld: false })["device.clock"]!.status).toBe("unchecked");
  });
  it("a bot that does not answer is never a failed check: the words name the other USB port, not Wi-Fi", () => {
    expect(NOT_ANSWERING).toMatch(/then run the checks again\..*other USB socket.*UART or COM/);
    expect(NOT_ANSWERING).not.toMatch(/Wi-Fi/);
    expect(linkProblem("timeout")).toContain(NOT_ANSWERING);
    expect(linkProblem("no-write")).toMatch(/only/);
    expect(linkProblem("closed")).toMatch(/disconnected/);
  });
  it("records only what was sensed, and never the board's MAC or its address: the design is shared and synced", () => {
    const failedBefore = with_(cube, recordFindings(cube, { "device.button": { status: "fail" } }, AT));
    const doc = with_(failedBefore, recordFindings(failedBefore, ask(), AT));
    expect(Object.keys(doc.commission!.checks!).sort()).toEqual(["device.board", "device.button", "device.clock", "device.firmware", "device.wifi"]);
    expect(state(doc, "device.button")).toBe("fail"); // not sensed this time: the earlier result stands
    expect(JSON.stringify(doc.commission)).not.toMatch(/A0B1C2D3E4F5|192\.168/);
    expect(recordFindings(cube, ask({ knownMac: null, installVersion: null, run: null }), AT)).toEqual({});
  });
});
