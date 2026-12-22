/** Undo after opening a library template: the empty design it leaves has no name either. */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { load } from "../../c/_load";

beforeEach(() => vi.unstubAllGlobals());
afterEach(() => vi.unstubAllGlobals());

async function opened(...ids: string[]) {
  const t = await load();
  const { openTemplate } = await import("@/ui/library/openTemplate");
  const { getTemplate } = await import("@/catalog/templates");
  const { displayName } = await import("@/model/designs");
  for (const id of ids) openTemplate(getTemplate(id)!, "bot");
  const name = () => displayName(t.s().designs.find((d) => d.id === t.s().openId)!);
  return { ...t, name };
}

describe("undoing a library template", () => {
  it.each([
    [["desk-clock"], "Desk clock"],
    [["reminder-bot", "desk-clock"], "Desk clock"],
    [["desk-clock", "desk-clock"], "Desk clock 2"],
  ])("opened %j: the next bot described is named after its own sentence", async (ids, called) => {
    const t = await opened(...ids);
    expect(t.name()).toBe(called);
    expect(t.s().undo()).toBe(true);
    expect(t.s().project).toMatchObject({ prompt: "", parts: [] });
    expect(t.name()).toBe("Untitled bot");
    await t.send("a retro tv face");
    expect(t.s().project.shell.styleId).toBe("retro-tv");
    expect(t.name()).toBe("a retro tv face");
  });
  it("redo brings the template back with its name", async () => {
    const t = await opened("desk-clock", "desk-clock");
    t.s().undo();
    expect(t.s().redo()).toBe(true);
    expect(t.name()).toBe("Desk clock 2");
  });
});
