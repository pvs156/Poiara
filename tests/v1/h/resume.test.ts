/** Where the guide picks up, and what it says when the design changed in between. */
import { describe, it, expect } from "vitest";
import { buildGuide } from "@/guide/steps";
import { tick } from "@/guide/progress";
import { importProjectJson, exportProjectJson } from "@/model/store";
import { buildRevisionOf } from "@/model/v1/revision";
import { deriveFor } from "@/derive/design";
import type { ProjectDoc } from "@/model/project";
import type { FeatureId } from "@/model/ids";
import { acceptRevision, resumeIndex, revisionNote, savePosition, settlePosition } from "@/commission/resume";
import { olderWith as designWith } from "../_kit/docs";

const doc = designWith(["clock", "face"], "rounded-cube");
const index = (d: ProjectDoc, id: string) => buildGuide(d).findIndex((s) => s.id === id);
const at = (d: ProjectDoc, id: string, op = 0): ProjectDoc => ({ ...d, ...savePosition(d, index(d, id), op) });
const add = (d: ProjectDoc, features: FeatureId[]): ProjectDoc => ({ ...d, ...deriveFor(d, features, d.shell.styleId).patch });
const here = (d: ProjectDoc) => buildGuide(d)[resumeIndex(d)].id;
const SCREEN = "wire-ips-2.4-st7789";

describe("resuming", () => {
  it("saves the step by id, the operation and the build revision", () => {
    const d = at(doc, SCREEN, 3);
    expect(d.commission).toMatchObject({ currentId: SCREEN, op: 3, revision: buildRevisionOf(doc) });
    expect(d.guide.current).toBe(index(doc, SCREEN));
  });
  it("adding a part while on Wire the screen resumes on Wire the screen, and the note lists the new steps", () => {
    const d = add(at(doc, SCREEN), ["clock", "face", "nod", "dismiss-button"]);
    expect(index(d, "servo")).toBeGreaterThan(-1);
    expect(here(d)).toBe(SCREEN);
    const note = revisionNote(d)!;
    expect(note.steps.filter((s) => s.reason === "new").map((s) => s.id)).toEqual(expect.arrayContaining(["wire-button-tact-12mm", "servo", "head"]));
    expect(note.steps.map((s) => s.id)).not.toContain(SCREEN);
  });
  it("a part added before the current step does not move it", () => {
    const d = add(at(doc, "wifi"), ["clock", "face", "speech"]);
    expect(index(d, "wifi")).not.toBe(index(doc, "wifi"));
    expect(here(d)).toBe("wifi");
  });
  it("lists a ticked step whose text changed", () => {
    const flash = buildGuide(doc).find((s) => s.id === "flash")!;
    const d = add({ ...at(doc, "wifi"), ...{ guide: { ...tick(at(doc, "wifi"), flash, true).guide! } } }, ["clock", "face", "speech"]);
    expect(revisionNote(d)!.steps).toContainEqual(expect.objectContaining({ id: "flash", reason: "changed" }));
  });
  it("when the step itself is gone, goes to the next step that is still there", () => {
    const nod = add(doc, ["clock", "face", "nod"]);
    const d = add(at(nod, "servo"), ["clock", "face"]);
    expect(here(d)).toBe("flash");
  });
  it("a design from before this record resumes by its number, however old", () => {
    expect(resumeIndex({ ...doc, guide: { completed: [], current: 4 } })).toBe(4);
    expect(resumeIndex({ ...doc, guide: { completed: [], current: 99 } })).toBe(buildGuide(doc).length - 1);
  });
  it("on an unchanged design the plain number wins: an older copy of the app may have moved it", () => {
    const d = at(doc, SCREEN);
    expect(here({ ...d, guide: { ...d.guide, current: 1 } })).toBe("prep");
  });
  it("survives a save and a load", () => {
    const d = importProjectJson(exportProjectJson(add(at(doc, SCREEN, 2), ["clock", "face", "nod"])));
    expect(here(d)).toBe(SCREEN);
    expect(d.commission!.op).toBe(2);
    expect(revisionNote(d)).not.toBeNull();
  });
});

describe("the changed-design note", () => {
  it("is not there on a new design, an unchanged one, or after a change of colour", () => {
    expect(revisionNote(doc)).toBeNull();
    const d = at(doc, SCREEN);
    expect(revisionNote(d)).toBeNull();
    expect(revisionNote({ ...d, shell: { ...d.shell, params: { ...d.shell.params, color: "#123456" } } })).toBeNull();
  });
  it("stays while the builder moves about, drops a step once it is done, and goes when accepted", () => {
    let d = add(at(doc, SCREEN), ["clock", "face", "dismiss-button"]);
    d = at(d, "kit");
    expect(revisionNote(d)!.steps.map((s) => s.id)).toContain("wire-button-tact-12mm");
    const step = buildGuide(d).find((s) => s.id === "wire-button-tact-12mm")!;
    const done = { ...d, ...tick(d, step, true) };
    expect(revisionNote(done)!.steps.map((s) => s.id)).not.toContain("wire-button-tact-12mm");
    const accepted = { ...d, ...acceptRevision(d) };
    expect(revisionNote(accepted)).toBeNull();
    expect(accepted.commission!.currentId).toBe("kit");
  });
  it("a size change with no step affected says so with an empty list", () => {
    const d = at(doc, SCREEN);
    expect(revisionNote({ ...d, shell: { ...d.shell, params: { ...d.shell.params, width: d.shell.params.width + 4 } } })).toEqual({ steps: [] });
  });
});

describe("settlePosition", () => {
  it("writes nothing for an untouched guide, records one that was already under way, and then has nothing more to write", () => {
    expect(settlePosition(doc)).toEqual({});
    const old = { ...doc, guide: { completed: ["kit"], current: 2 } };
    const d = { ...old, ...settlePosition(old) };
    expect(d.commission).toMatchObject({ currentId: "board", revision: buildRevisionOf(doc) });
    expect(settlePosition(d)).toEqual({});
    const moved = { ...d, guide: { ...d.guide, current: 1 } };
    expect({ ...moved, ...settlePosition(moved) }.commission!.currentId).toBe("prep");
  });
});
