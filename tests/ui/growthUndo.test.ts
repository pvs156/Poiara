// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import { useProject } from "@/model/store";
import { applyFeatures, growToFit } from "@/ui/steps/apply";
import { canUndoGrowth, useGrowthNote } from "@/ui/state";

beforeEach(() => useProject.getState().reset("desk bot"));

const small = () => {
  applyFeatures(["clock", "face"]);
  const { project, set } = useProject.getState();
  set({ shell: { ...project.shell, params: { ...project.shell.params, width: 104, depth: 74, height: 54.5, headHeight: 48 } } });
};

/** As the Adjust panel does: the change, then the note with the shell from before it. */
function tick(enabled: Parameters<typeof applyFeatures>[0]) {
  const before = useProject.getState().project.shell;
  const r = applyFeatures(enabled);
  if (r.note) useGrowthNote.getState().show(r.note, before);
  return before;
}

describe("canUndoGrowth", () => {
  const entry = { shell: useProject.getState().project.shell, rev: 3, designId: "a" };
  it("holds only while the same design is open and its rev hasn't moved", () => {
    expect(canUndoGrowth(entry, { rev: 3, openId: "a" })).toBe(true);
    expect(canUndoGrowth(entry, { rev: 4, openId: "a" })).toBe(false);
    expect(canUndoGrowth(entry, { rev: 3, openId: "b" })).toBe(false);
    expect(canUndoGrowth(null, { rev: 3, openId: "a" })).toBe(false);
  });
});

describe("the growth note's Undo", () => {
  it("puts the shell from before the growth back, and goes away", () => {
    small();
    const before = tick(["clock", "face", "voice"]);
    expect(useProject.getState().project.shell.params.width).toBeGreaterThan(before.params.width);
    expect(useGrowthNote.getState().canUndo()).toBe(true);
    useGrowthNote.getState().undo();
    expect(useProject.getState().project.shell).toEqual(before);
    expect(useGrowthNote.getState().canUndo()).toBe(false);
    expect(useGrowthNote.getState().note).toBeNull();
  });

  it("is gone once the design changes again", () => {
    small();
    tick(["clock", "face", "voice"]);
    const grown = useProject.getState().project.shell;
    useProject.getState().set({ prompt: "changed" });
    expect(useGrowthNote.getState().canUndo()).toBe(false);
    useGrowthNote.getState().undo();
    expect(useProject.getState().project.shell).toEqual(grown);
  });

  it("works for Grow to fit too", () => {
    small();
    applyFeatures(["clock", "face", "voice"]);
    const { project, set } = useProject.getState();
    const tight = { ...project.shell, params: { ...project.shell.params, width: 104, depth: 74, height: 54.5, headHeight: 48 } };
    set({ shell: tight });
    const r = growToFit();
    expect(r.note).toMatch(/^Body grew/);
    useGrowthNote.getState().show(r.note!, tight);
    useGrowthNote.getState().undo();
    expect(useProject.getState().project.shell).toEqual(tight);
  });
});
