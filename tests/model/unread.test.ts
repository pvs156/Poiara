/** Projects this release can't read (made by a newer or an older one) are kept, whatever is done here. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { readList } from "@/model/designs";
import { newProject } from "@/model/project";
import { fakeBrowser, type FakeBrowser } from "../v1/_kit/browser";

const KEY = "poiara.designs.v1";
const at = "2026-12-21T10:00:00.000Z";
const good = (id: string, prompt = id) => ({ id, name: null, doc: { ...newProject(prompt), region: "US", layout: "zones" }, updatedAt: at, baseUpdatedAt: null, dirty: false });
/** Made with a part this release has never heard of. */
const newer = (id: string) => ({ ...good(id), name: "From a newer Poiara", doc: { ...good(id).doc, parts: [{ partId: "part-from-2031", qty: 1, role: "" }] } });
const list = (designs: unknown[], openId: string, more: object = {}) => JSON.stringify({ state: { designs, openId, ...more }, version: 0 });

let browser: FakeBrowser | null = null;
afterEach(() => {
  browser?.restore();
  browser = null;
});
async function load(raw: string, more: Record<string, string> = {}) {
  vi.resetModules();
  browser = fakeBrowser({ [KEY]: raw, ...more });
  const { useProject } = await import("@/model/store");
  const { useKept } = await import("@/stores/keep");
  const stored = () => JSON.parse(browser!.values.get(KEY)!).state as { designs: { id: string }[]; openId: string; unread?: { id: string }[] };
  return { s: () => useProject.getState(), kept: () => useKept.getState().text, stored };
}

describe("one project that can't be read", () => {
  it("leaves the others open, and is still there, unchanged, after an edit", async () => {
    const { s, kept, stored } = await load(list([good("a"), newer("b"), good("c")], "c"));
    expect(s().designs.map((d) => d.id)).toEqual(["a", "c"]);
    expect(s().openId).toBe("c");
    expect(kept()).toBe("One of your projects can't be opened here. It is kept in this browser.");
    s().set({ prompt: "changed" });
    s().newDesign("one more");
    s().remove("a");
    expect(stored().designs).toHaveLength(2);
    expect(stored().unread).toEqual([newer("b")]);
  });
  it("being the open one opens the newest of the others", async () => {
    const { s } = await load(list([good("a"), { ...good("late"), updatedAt: "2026-12-22T10:00:00.000Z" }, newer("b")], "b"));
    expect(s().openId).toBe("late");
  });
  it("is kept when there is no other, beside a new one", async () => {
    const { s, stored } = await load(list([newer("b")], "b"));
    expect(s().designs).toHaveLength(1);
    s().set({ prompt: "a clock" });
    expect(stored().designs.map((d) => d.id)).toEqual([s().openId]);
    expect(stored().unread).toEqual([newer("b")]);
  });
  it("comes back by itself in a release that can read it", async () => {
    const { s, kept, stored } = await load(list([good("a")], "a", { unread: [good("b", "back again")] }));
    expect(s().designs.map((d) => d.doc.prompt)).toEqual(["a", "back again"]);
    expect(kept()).toBeNull();
    s().set({ prompt: "changed" });
    expect(stored().unread).toBeUndefined();
  });
  it("coming back beside another copy with its id keeps both; the same one twice is one", () => {
    let n = 0;
    const read = (unread: unknown[]) => readList(list([good("a", "from the account")], "a", { unread }), () => `new-${++n}`);
    expect(read([good("a", "from here")]).state!.designs.map((d) => [d.id, d.doc.prompt, d.dirty])).toEqual([["a", "from the account", false], ["new-1", "from here", true]]);
    expect(read([good("a", "from the account")]).state!.designs).toHaveLength(1);
  });
});

describe("another tab", () => {
  it("with a newer release: what it saved is kept through this tab's next edit", async () => {
    const { s, kept, stored } = await load(list([good("a"), good("b")], "a"));
    browser!.otherTabWrote(KEY, list([good("a"), newer("b")], "a"));
    expect(kept()).toMatch(/^One of your projects/);
    s().set({ prompt: "changed" });
    expect(stored().designs.map((d) => d.id)).toEqual(["a"]);
    expect(stored().unread).toEqual([newer("b")]);
  });
  it("that made the only project unreadable doesn't get it written over", async () => {
    const { s, stored } = await load(list([good("a")], "a"));
    browser!.otherTabWrote(KEY, list([newer("a")], "a"));
    s().set({ prompt: "typed here" });
    expect(stored().unread).toEqual([newer("a")]);
    expect(stored().designs.map((d) => d.id)).not.toContain("a");
  });
});

describe("a list that can't be read at all", () => {
  const copies = () => [...browser!.values].filter(([k]) => k.startsWith(`${KEY}.unread`)).map(([, v]) => v);
  it("is copied before the first save, and not again", async () => {
    const { s, kept, stored } = await load("{half a li");
    expect(kept()).toBe("Your saved projects couldn't be read. A copy is kept in this browser.");
    expect(browser!.values.get(KEY)).toBe("{half a li");
    s().set({ prompt: "a clock" });
    s().set({ prompt: "a blue clock" });
    expect(copies()).toEqual(["{half a li"]);
    expect(stored().designs).toHaveLength(1);
  });
  it("never replaces an earlier copy, and stops at three", async () => {
    const earlier = { [`${KEY}.unread`]: "first", [`${KEY}.unread.2`]: "second" };
    const { s } = await load("{third", earlier);
    s().set({ prompt: "x" });
    expect(copies()).toEqual(["first", "second", "{third"]);
    browser!.otherTabWrote(KEY, "{fourth");
    s().set({ prompt: "y" });
    expect(copies()).toEqual(["first", "second", "{third"]);
  });
  it("is not written over when no copy can be made", async () => {
    const { s } = await load("{half a li");
    browser!.failWrites(true);
    s().set({ prompt: "a clock" });
    expect(browser!.values.get(KEY)).toBe("{half a li");
  });
});
