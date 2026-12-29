// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act } from "react";

vi.mock("@/firmware/useFirmware", () => ({ useFirmware: () => ({ firmware: null, state: "ready" }), loadFirmware: async () => null }));

import { ext } from "@/ui/ext/streams/b";
import { emitTo, type AppEvents } from "@/ui/ext/events";
import { HistoryButton, HistoryDialog } from "@/ui/history/HistoryDialog";
import { Compare } from "@/ui/history/Compare";
import { UndoRedo } from "@/ui/history/UndoRedo";
import { PinnedNote } from "@/ui/history/PinnedNote";
import { MyBots } from "@/ui/MyBots";
import { useProject } from "@/model/store";
import { useUi } from "@/ui/state";
import { NOTICES, saveNamed, useHistory, useStorageNotice, versionsOf } from "@/stores/history";
import { isBuilt } from "@/model/built";
import { openSource as sourceIn } from "@/model/designs";
import { WRITE_ERROR } from "@/stores/kit";
import { deriveFor } from "@/derive/design";
import { designSnapshot, revisionOf } from "@/model/v1/revision";
import type { FeatureId } from "@/model/ids";
import type { ProjectDoc } from "@/model/project";
import { designWith } from "../_kit/docs";
import { change, click, mount, type Mounted } from "../_kit/render";
import { GOOD } from "../_kit/fields";

const at = "2026-12-21T10:00:00.000Z";
const clock: ProjectDoc = { ...designWith(["clock", "face"], "rounded-cube", "a clock"), region: "US" };
const s = () => useProject.getState();
const openSource = () => sourceIn(s());
const versions = () => versionsOf(s().openId);
const features = (ids: FeatureId[]) => s().set(deriveFor(s().project, ids, s().project.shell.styleId).patch);
const pick = (o: Partial<ProjectDoc>, ...skip: string[]) => Object.fromEntries(Object.entries(o).filter(([k]) => !skip.includes(k))) as Partial<ProjectDoc>;

let m: Mounted | null = null;
let asked: string[] = [];
let answer = true;
beforeEach(() => {
  localStorage.clear();
  useHistory.setState({ data: { byDesign: {} }, writeError: null });
  s().apply({ designs: [{ id: "d-1", name: null, doc: clock, updatedAt: at, baseUpdatedAt: null, dirty: false }], openId: "d-1" });
  useHistory.setState({ data: { byDesign: {} }, writeError: null });
  useProject.setState({ past: {}, future: {} });
  useStorageNotice.setState({ kind: null, text: null });
  useUi.getState().setMode("design");
  asked = [];
  answer = true;
  vi.stubGlobal("confirm", (text: string) => (asked.push(text), answer));
});
afterEach(async () => {
  await m?.unmount();
  m = null;
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const button = (name: string, root: ParentNode = document) =>
  [...root.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") ?? b.textContent ?? "").trim() === name) ?? null;
const rows = () => [...document.querySelectorAll<HTMLElement>(".hist-row")];
const row = (label: string) => rows().find((r) => r.querySelector(".hist-label")?.textContent === label)!;
async function type(el: HTMLInputElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
const openHistory = async () => void (m = await mount(<HistoryDialog onClose={() => {}} />));
async function saveAs(name: string) {
  await type(document.querySelector<HTMLInputElement>(".hist-save input")!, name);
  await click(button("Save version"));
}

describe("the History dialog", () => {
  it("empty: says how versions come about; an empty design can't be saved and says why", async () => {
    await openHistory();
    expect(document.body.textContent).toContain("No versions yet");
    expect(document.body.textContent).toContain("Saved in this browser only");
    await change(() => void s().newDesign());
    expect(button("Save version")!.disabled).toBe(true);
    expect(document.body.textContent).toContain("Describe your bot first");
  });
  it("saves a version with a name, and lists kind, time, part count and price, newest first", async () => {
    await openHistory();
    await saveAs("Clock");
    expect(document.querySelector('[role="status"]')!.textContent).toBe('Saved "Clock".');
    await change(() => features(["clock", "face", "nod"]));
    await saveAs("Servo");
    expect(rows().map((r) => r.querySelector(".hist-label")!.textContent)).toEqual(["Servo", "Clock"]);
    const v = versions().find((x) => x.label === "Clock")!;
    expect(row("Clock").textContent).toContain("Saved by you");
    expect(row("Clock").textContent).toContain(`${clock.parts.length} different parts`);
    expect(row("Clock").textContent).toContain(`$${(v.partsCents / 100).toFixed(2)}`);
    expect(row("Clock").querySelector("time")!.getAttribute("datetime")).toBe(v.createdAt);
  });
  it("the version that is already open can't be restored, and says so", async () => {
    await openHistory();
    await saveAs("Clock");
    expect(row("Clock").textContent).toContain("Same as the open design");
    expect(button("Restore", row("Clock"))!.disabled).toBe(true);
  });
  it("a refused write shows the error and never says saved", async () => {
    await openHistory();
    const spy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    await saveAs("Clock");
    await click(button("Save version"));
    expect(document.querySelector('[role="alert"]')!.textContent).toMatch(/Couldn't save this version/);
    expect(document.querySelector('[role="status"]')?.textContent ?? "").not.toMatch(/saved/i);
    expect(rows()).toHaveLength(0); // no row says "Saved by you"
    expect(document.querySelector<HTMLInputElement>(".hist-save input")!.value).toBe("Clock"); // ready to try again
    spy.mockRestore();
    await click(button("Save version"));
    expect(rows()).toHaveLength(1);
    expect(document.querySelector('[role="alert"]')).toBeNull();
  });
  it("says when automatic versions were removed to save the design, and when the design itself isn't saved", async () => {
    await openHistory();
    await change(() => useStorageNotice.setState(NOTICES.removed));
    expect(document.querySelector('[role="alert"]')!.textContent).toMatch(/removed older automatic versions/);
    await change(() => useStorageNotice.setState(NOTICES.unsaved));
    expect(document.querySelector('[role="alert"]')!.textContent).toMatch(/Couldn't save your design/);
    await m!.rerender(<HistoryButton />);
    expect(document.querySelector(".hist-unsaved")!.textContent).toBe("Design not saved");
  });
  it("restores without asking on an unbuilt design, and keeps what was there", async () => {
    await openHistory();
    await saveAs("Clock");
    await change(() => features(["clock", "face", "nod"]));
    await click(button("Restore", row("Clock")));
    expect(asked).toEqual([]);
    expect(s().project.parts).toEqual(clock.parts);
    expect(rows()[0].querySelector(".hist-label")!.textContent).toBe("Before restoring Clock");
    expect(document.querySelector('[role="status"]')!.textContent).toContain('What you had is saved as "Before restoring Clock"');
  });
  it("asks on a built design and says the physical bot is unchanged; no leaves it alone; nothing outside the design moves", async () => {
    saveNamed(openSource(), "Clock");
    features(["clock", "face", "nod"]);
    const own: Partial<ProjectDoc> = { ...pick(GOOD, "template", "substitutes", "behavior", "brief"), guide: { completed: ["flash"], current: 3 }, installedAt: at };
    s().set(own);
    const layout = s().project.layout;
    await openHistory();
    answer = false;
    await click(button("Restore", row("Clock")));
    expect(asked[0]).toMatch(/already built/);
    expect(asked[0]).toMatch(/on your desk/);
    expect(s().project.features.map((f) => f.id)).toContain("nod");
    answer = true;
    await click(button("Restore", row("Clock")));
    expect(s().project.features.map((f) => f.id)).not.toContain("nod");
    expect(s().project).toMatchObject(own);
    expect(s().project.layout).toBe(layout);
  });
  it("renames, and deletes: an automatic one at once, a pinned one after asking", async () => {
    features(["clock"]);
    emitTo([{ id: "b", ext }], "pack:downloaded", { designId: "d-1", revision: revisionOf(s().project), snapshot: designSnapshot(s().project), at });
    await openHistory();
    await click(button("Delete", rows().find((r) => r.textContent!.includes("Automatic"))!));
    expect(asked).toEqual([]);
    expect(rows()).toHaveLength(1);
    await click(button("Rename", rows()[0]));
    await type(document.querySelector<HTMLInputElement>(".hist-row input")!, "First print");
    await click(button("Save name", rows()[0]));
    expect(rows()[0].querySelector(".hist-label")!.textContent).toBe("First print");
    answer = false;
    await click(button("Delete", rows()[0]));
    expect(asked).toHaveLength(1);
    expect(rows()).toHaveLength(1);
    answer = true;
    await click(button("Delete", rows()[0]));
    expect(rows()).toHaveLength(0);
  });
  it("duplicates a version as a new bot and opens it", async () => {
    saveNamed(openSource(), "Clock");
    features(["clock", "face", "nod"]);
    let closed = 0;
    m = await mount(<HistoryDialog onClose={() => closed++} />);
    await click(button("Duplicate as new bot", row("Clock")));
    expect(closed).toBe(1);
    expect(s().openId).not.toBe("d-1");
    expect(s().project.parts).toEqual(clock.parts);
    expect(s().designs.find((d) => d.id === s().openId)!.name).toBe("a clock copy");
  });
});

describe("Compare", () => {
  it("says which reminder moved, from when to when, and leaves the others out", async () => {
    const at = (id: string, text: string, time: string, days: number[]) => ({ id, on: true, when: { kind: "at" as const, time, days }, do: [{ kind: "message" as const, text }] });
    const water = at("w", "Water plants", "08:00", [6]);
    s().set({ behavior: { rules: [at("s", "Stretch", "16:30", [2, 4]), water] } });
    const id = saveNamed(openSource(), "two reminders")!;
    s().set({ behavior: { rules: [at("s", "Stretch", "17:00", [2, 4]), water] } });
    m = await mount(<Compare versionId={id} />);
    expect(m.host.textContent).toContain("“Stretch”: at 4:30 PM, on Tuesday and Thursday → at 5 PM, on Tuesday and Thursday");
    expect(m.host.textContent).not.toContain("Water plants");
    expect(m.host.textContent).not.toContain("1 rule");
  });
  it("shows the servo added with its price, both totals, the difference and what they are", async () => {
    const id = saveNamed(openSource(), "Clock")!;
    features(["clock", "face", "nod"]);
    m = await mount(<Compare versionId={id} />);
    const text = document.body.textContent!;
    expect(text).toMatch(/Added.*servo/i);
    expect(text).toContain("US catalogue estimate");
    expect(document.querySelector(".hist-delta")!.textContent).toMatch(/^\+\$\d+\.\d\d$/);
    expect(text).toContain("Nodding head");
    expect(document.querySelectorAll(".hist-wires li").length).toBeGreaterThan(0);
  });
  it("nothing differs, or the version is gone", async () => {
    const id = saveNamed(openSource(), "Clock")!;
    m = await mount(<Compare versionId={id} />);
    expect(document.body.textContent).toContain("Nothing differs");
    await m.rerender(<Compare versionId="gone" />);
    expect(document.body.textContent).toContain("isn't there any more");
  });
});

describe("undo and redo in the top bar", () => {
  it("the buttons follow the steps", async () => {
    m = await mount(<UndoRedo />);
    expect([button("Undo")!.disabled, button("Redo")!.disabled]).toEqual([true, true]);
    await change(() => features(["clock"]));
    await click(button("Undo"));
    expect(s().project.features.map((f) => f.id)).toEqual(["clock", "face"]);
    expect([button("Undo")!.disabled, button("Redo")!.disabled]).toEqual([true, false]);
    await click(button("Redo"));
    expect(s().project.features.map((f) => f.id)).toEqual(["clock"]);
  });
  it("asks on a built design when parts, pins or shell would change, not for anything else", async () => {
    s().set({ prompt: "another name" });
    features(["clock", "face", "nod"]);
    s().set({ installedAt: at });
    m = await mount(<UndoRedo />);
    answer = false;
    await click(button("Undo"));
    expect(asked).toHaveLength(1);
    expect(s().project.features).toHaveLength(3);
    answer = true;
    await click(button("Undo"));
    await click(button("Undo"));
    expect(asked).toHaveLength(2);
    expect(s().project.prompt).toBe("a clock");
  });
  it("undoing an opened project file says what doesn't come back, not that your own bot is built; no leaves it alone", async () => {
    s().set({ guide: { completed: ["kit"], current: 1 } });
    s().replace({ ...designWith(["reminders"], "pod", "theirs"), region: "US", guide: { completed: ["kit", "flash"], current: 2 }, installedAt: at });
    m = await mount(<UndoRedo />);
    answer = false;
    await click(button("Undo"));
    expect(asked[0]).not.toMatch(/already built/);
    expect(asked[0]).toMatch(/ticked steps and install date/);
    expect(asked[0]).toContain('"Before opening a project file"');
    expect(s().project.prompt).toBe("theirs");
    answer = true;
    await click(button("Undo"));
    expect(s().project.prompt).toBe("a clock");
    // the way the question names: a bot nobody has built
    const v = versions().find((x) => x.label === "Before opening a project file")!;
    const id = s().duplicate("d-1", v);
    const copy = s().designs.find((d) => d.id === id)!;
    expect(isBuilt(copy.doc)).toBe(false);
    expect(copy.doc.parts).toEqual(clock.parts);
  });
  const press = (el: EventTarget, init: KeyboardEventInit) => {
    const e = new KeyboardEvent("keydown", { key: "z", bubbles: true, cancelable: true, ...init });
    act(() => void el.dispatchEvent(e));
    return e;
  };
  it("Cmd or Ctrl+Z undoes and with Shift redoes; not in a text or number field, a dialog or the guide", async () => {
    const Keys = ext.mount!;
    m = await mount(
      <>
        <Keys />
        <input id="n" type="number" />
        <textarea id="t" />
        <input id="r" type="range" />
      </>,
    );
    await change(() => features(["clock"]));
    const count = () => s().project.features.length;
    for (const id of ["n", "t"]) expect(press(document.getElementById(id)!, { ctrlKey: true }).defaultPrevented).toBe(false);
    expect(count()).toBe(1);
    expect(press(document.getElementById("r")!, { ctrlKey: true }).defaultPrevented).toBe(true);
    expect(count()).toBe(2);
    press(document.body, { metaKey: true, shiftKey: true, key: "Z" });
    expect(count()).toBe(1);
    const dialog = document.createElement("dialog");
    dialog.setAttribute("open", "");
    document.body.append(dialog);
    press(document.body, { metaKey: true });
    dialog.remove();
    useUi.getState().setMode("guide");
    press(document.body, { metaKey: true });
    useUi.getState().setMode("design");
    press(document.body, {});
    expect(count()).toBe(1);
    press(document.body, { metaKey: true });
    expect(count()).toBe(2);
  });
});

describe("pinned versions from events", () => {
  const payload = (doc: ProjectDoc) => ({ designId: "d-1", revision: revisionOf(doc), snapshot: designSnapshot(doc), at });
  const send: Record<string, (doc: ProjectDoc) => void> = {
    printed: (doc) => emitTo([{ id: "b", ext }], "pack:downloaded", payload(doc)),
    installed: (doc) => emitTo([{ id: "b", ext }], "install:succeeded", { ...payload(doc), firmwareVersion: "abc", mac: null, timeZone: "UTC" } satisfies AppEvents["install:succeeded"]),
    bought: (doc) => emitTo([{ id: "b", ext }], "parts:bought", payload(doc)),
  };
  it.each(["printed", "installed", "bought"])("%s: exactly one per revision, from the event's design and not the open one", (kind) => {
    const before = s().project;
    features(["clock", "face", "nod"]);
    send[kind](before);
    send[kind](before);
    const pinned = () => versions().filter((v) => v.kind === kind);
    expect(pinned()).toHaveLength(1);
    expect(pinned()[0].snapshot.parts).toEqual(clock.parts);
    expect(pinned()[0].createdAt).toBe(at);
    send[kind](s().project);
    expect(pinned()).toHaveLength(2);
  });
  it("a download is called an export, not a print", () => {
    send.printed(s().project);
    expect(versions()[0].label).toBe("Exported for printing");
  });
  it("an event for a design that is gone is ignored", () => {
    emitTo([{ id: "b", ext }], "pack:downloaded", { ...payload(s().project), designId: "gone" });
    expect(Object.keys(useHistory.getState().data.byDesign)).toEqual([]);
  });
});

describe("the note on the Parts and Export tabs and in the guide", () => {
  it("fills the three slots", () => {
    for (const slot of ["parts.top", "export.top", "guide.top"] as const) expect(ext.slots![slot], slot).toBeTruthy();
  });
  it("shows once the design differs from the latest pinned version, with a Compare that opens, and goes when it matches again", async () => {
    emitTo([{ id: "b", ext }], "pack:downloaded", { designId: "d-1", revision: revisionOf(s().project), snapshot: designSnapshot(s().project), at });
    m = await mount(<PinnedNote />);
    expect(m.host.textContent).toBe("");
    await change(() => features(["clock", "face", "nod"]));
    expect(m.host.textContent).toContain("changed since you exported it for printing");
    await click(button("Compare with the version you exported", m.host));
    expect(document.querySelector("dialog[open]")!.textContent).toContain("Nodding head");
    await click(button("Close"));
    await change(() => void s().undo());
    expect(m.host.textContent).toBe("");
  });
  const ALL = ["pack:downloaded", "install:succeeded", "parts:bought"] as const;
  const record = (type: (typeof ALL)[number]) => emitTo([{ id: "b", ext }], type, { designId: "d-1", revision: revisionOf(s().project), snapshot: designSnapshot(s().project), at, firmwareVersion: "abc", mac: null, timeZone: "UTC" });
  it("is one line when the same design was ordered, exported and installed, and one each when they differ", async () => {
    ALL.forEach(record);
    features(["clock", "face", "nod"]);
    m = await mount(<PinnedNote />);
    const lines = () => [...m!.host.querySelectorAll("li")].map((li) => li.querySelector("span")!.textContent);
    expect(lines()).toEqual(["This design has changed since you marked parts as ordered, exported it for printing and installed it on a bot."]);
    await click(button("Compare with the version you ordered parts for, exported and installed", m.host));
    expect(document.querySelector("dialog[open]")!.textContent).toContain("Nodding head");
    await click(button("Close"));
    await change(() => record("pack:downloaded"));
    await change(() => features(["clock"]));
    expect(lines()).toHaveLength(2);
  });
  it("says when only what the bot does has changed", async () => {
    emitTo([{ id: "b", ext }], "parts:bought", { designId: "d-1", revision: revisionOf(s().project), snapshot: designSnapshot(s().project), at });
    s().set({ behavior: GOOD.behavior });
    m = await mount(<PinnedNote />);
    expect(m.host.textContent).toContain("Same parts, wiring and body");
  });
  it("shows that history could not be saved", async () => {
    useHistory.setState({ writeError: WRITE_ERROR });
    m = await mount(<PinnedNote />);
    expect(m.host.querySelector('[role="alert"]')!.textContent).toContain(WRITE_ERROR);
  });
});

describe("Projects", () => {
  it("Duplicate adds a copy to the list and stays on it", async () => {
    m = await mount(<MyBots onClose={() => {}} />);
    await click(button("Duplicate"));
    expect([...document.querySelectorAll("span.bot-name")].map((e) => e.textContent).sort()).toEqual(["a clock", "a clock copy"]);
    expect(s().openId).toBe("d-1");
  });
  it("the delete question says the saved versions go too", async () => {
    saveNamed(openSource(), "Clock");
    answer = false;
    m = await mount(<MyBots onClose={() => {}} />);
    await click(button("Delete"));
    expect(asked[0]).toMatch(/saved versions/);
    expect(versions()).toHaveLength(1);
    answer = true;
    await click(button("Delete"));
    expect(versionsOf("d-1")).toEqual([]);
  });
});
