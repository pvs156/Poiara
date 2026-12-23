// @vitest-environment jsdom
/** The library's cards, in the empty state and in the dialog, and what Customize and Build do to the open design. */
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";

vi.mock("@/ui/Viewer", () => ({ Viewer: () => null }));
vi.mock("@/geometry/client", () => ({ buildInWorker: () => new Promise(() => {}), openInWorker: () => new Promise(() => {}) }));

import { ext } from "@/ui/ext/streams/a";
import { EmptyState } from "@/ui/workspace/EmptyState";
import { openTemplate } from "@/ui/library/openTemplate";
import { TEMPLATES, getTemplate } from "@/catalog/templates";
import { partsCost } from "@/templates/cost";
import { templateStatus } from "@/templates/status";
import { useProject } from "@/model/store";
import { useChat } from "@/chat/store";
import { useModel, useUi } from "@/ui/state";
import { designWith } from "../_kit/docs";
import { mount, click, type Mounted } from "../_kit/render";
import { openDesign, openNothing } from "../_kit/screens";

const clock = getTemplate("desk-clock")!;
const store = () => useProject.getState();
/** One design, empty, whatever an earlier test left. */
function onlyOneEmpty() {
  openNothing();
  for (const d of store().designs) if (d.id !== store().openId) store().remove(d.id);
}
let m: Mounted | null = null;
beforeEach(onlyOneEmpty);
afterEach(async () => {
  await m?.unmount();
  m = null;
  document.body.innerHTML = "";
});
const cards = () => [...document.querySelectorAll<HTMLElement>("article.lib-card")];
const button = (root: ParentNode, name: string) => [...root.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") ?? b.textContent) === name);

/** What a card must say, word for word where the spec gives the words. */
function expectCards() {
  expect(cards().map((c) => c.querySelector("h3")!.textContent)).toEqual(["Desk clock", "Reminder bot"]);
  for (const [i, c] of cards().entries()) {
    const t = TEMPLATES[i];
    const text = c.textContent!;
    for (const s of ["Preview", t.summary, ...t.equipment, partsCost(t), t.connectivity, "No physical build recorded yet"]) expect(text).toContain(s);
    expect(text).toContain(`${t.printHours.min}–${t.printHours.max} hours`);
    expect(text).toContain(`${t.filamentGrams.min}–${t.filamentGrams.max} g of filament`);
    expect(text).toContain(`${t.assemblyMinutes.min}–${t.assemblyMinutes.max} minutes`);
    expect(text.match(/estimate, not measured/g)).toHaveLength(2);
    expect(text).toContain(t.difficulty === "beginner" ? "Beginner" : "Some experience");
    expect(text).not.toMatch(/tested|verified|qualified/i);
    expect(button(c, `Customize ${t.name}`)).toBeDefined();
    expect(button(c, `Build ${t.name}`)).toBeDefined();
  }
}

describe("library cards", () => {
  it("fill the empty state, under the describe-your-bot card, with everything a card must say", async () => {
    m = await mount(<EmptyState styleId="rounded-cube" />);
    expect(m.host.textContent).toContain("Describe your bot on the left to start");
    expectCards();
  });
  it("are in the Library dialog too, and choosing one closes it", async () => {
    const Item = ext.topbar!.find((x) => x.id === "library")!.Item;
    m = await mount(<Item />);
    expect(document.querySelector("dialog")).toBeNull();
    await click(button(m.host, "Library"));
    expect(document.querySelector("dialog h2")!.textContent).toBe("Robot library");
    expectCards();
    await click(button(document.querySelector("dialog")!, "Customize Desk clock"));
    expect(document.querySelector("dialog")).toBeNull();
    expect(templateStatus(store().project).kind).toBe("matches");
  });
});

describe("opening a template", () => {
  it("Customize reuses the empty open design and shows it on the Bot tab", async () => {
    const id = store().openId;
    store().set({ region: "GB" });
    useUi.getState().setTab("parts");
    useUi.getState().setNarrowView("chat");
    m = await mount(<EmptyState styleId="rounded-cube" />);
    await click(button(m.host, "Customize Desk clock"));
    expect(store().designs).toHaveLength(1);
    expect(store().openId).toBe(id);
    expect(store().project.template).toEqual({ id: "desk-clock", version: 1 });
    expect(templateStatus(store().project)).toEqual({ kind: "matches", diffs: [] });
    expect(store().project.region).toBe("GB");
    expect([useUi.getState().tab, useUi.getState().mode, useUi.getState().narrowView]).toEqual(["bot", "design", "bot"]);
  });
  it("Build opens it on the Export tab", async () => {
    m = await mount(<EmptyState styleId="rounded-cube" />);
    await click(button(m.host, "Build Reminder bot"));
    expect(store().project.template).toEqual({ id: "reminder-bot", version: 1 });
    expect(useUi.getState().tab).toBe("export");
  });
  it("never overwrites a design that has parts: it adds a second one and drops the old model", () => {
    openDesign(designWith(["clock", "nod"]));
    const first = store().designs[0];
    const before = JSON.stringify(first.doc);
    openTemplate(clock, "bot");
    expect(store().designs).toHaveLength(2);
    expect(JSON.stringify(store().designs.find((d) => d.id === first.id)!.doc)).toBe(before);
    expect(store().openId).not.toBe(first.id);
    expect(store().project.template?.id).toBe("desk-clock");
    expect([useModel.getState().pieces, useModel.getState().status]).toEqual([null, "idle"]);
  });
  it("leaves a design alone that has no parts yet but a conversation, or a bot behind it", () => {
    const talked = store().openId;
    useChat.getState().push(talked, { id: "m1", role: "user", text: "help me focus" });
    openTemplate(clock, "bot");
    expect(store().openId).not.toBe(talked);
    onlyOneEmpty();
    store().set({ installedAt: "2026-12-21T10:00:00.000Z" });
    const installed = store().openId;
    openTemplate(clock, "bot");
    expect(store().openId).not.toBe(installed);
    expect(store().project.installedAt).toBeUndefined();
  });
  it("leaves nothing of an emptied design behind", () => {
    store().set({ substitutes: [{ from: "ips-2.4-st7789", to: "ips-1.69-st7789", at: "2026-12-21T10:00:00.000Z" }], behavior: { rules: [] }, unsupported: ["plays music"] });
    openTemplate(clock, "bot");
    expect(templateStatus(store().project).kind).toBe("matches");
    expect(store().project.substitutes).toBeUndefined();
    expect(store().project.behavior).toBeUndefined();
    expect(store().project.unsupported).toEqual([]);
  });
});
