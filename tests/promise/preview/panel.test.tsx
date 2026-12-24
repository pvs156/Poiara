// @vitest-environment jsdom
/** The Summary beside the robot: what will it do, what do I need, can I build it. */
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useProject } from "@/model/store";
import { newProject } from "@/model/project";
import { setView } from "@/ui/make/view";
import { BotTabs } from "@/ui/workspace/BotTabs";
import { nextRule, shortWhen } from "@/ui/workspace/promise";
import { useWork } from "@/ui/workspace/work";
import { useModel, useUi } from "@/ui/state";
import { change, click, mount, type Mounted } from "../../v1/_kit/render";
import { openDesign } from "../../v1/_kit/screens";
import { make, ruleId, silentTv, stretch, WORK } from "./_doc";

vi.mock("@/ui/Viewer", () => ({ Viewer: () => null }));
let m: Mounted | null = null;
beforeEach(() => useWork.setState({ work: null }));
afterEach(async () => {
  await m?.unmount();
  m = null;
  useUi.getState().setJump(null);
});
const doc = () => useProject.getState().project;
const panel = () => m!.host.querySelector<HTMLElement>(".promise")!;
const button = (name: string | RegExp) => [...panel().querySelectorAll("button")].find((b) => (typeof name === "string" ? b.textContent === name : name.test(b.textContent!)));
const primaries = () => panel().querySelectorAll(".primary").length;
const open = async (d = silentTv()) => {
  openDesign(d);
  setView({ drawer: "summary" });
  m = await mount(<BotTabs onStartGuide={() => {}} />);
};
const type = (value: string) =>
  act(async () => {
    const el = panel().querySelector<HTMLInputElement>('input[aria-label="What the screen says"]')!;
    el.focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
const leave = () => act(async () => (document.activeElement as HTMLElement).blur());

describe("the promise panel", () => {
  it("answers the three questions for the reference bot, with one primary action", async () => {
    await open({ ...silentTv(), intake: { budgetUsd: 45 } });
    const t = panel().textContent!;
    for (const q of ["What will it do?", "What do I need?", "Can I build it?"]) expect(t).toContain(q);
    expect(t).toContain("Mon–Fri 3 PM");
    expect(t).toContain("Silent");
    expect(t).toMatch(/can't confirm the full budget yet/);
    expect(panel().querySelector('[role="img"]')!.getAttribute("aria-label")).toContain("Stretch");
    expect(primaries()).toBe(1);
    await click(button("Preview Monday at 3 PM"));
    expect(m!.host.querySelector('[data-testid="sim-clock"]')!.textContent).toMatch(/^Mon 14:59:5/);
  });
  it("is there while the model is still building", async () => {
    await open();
    await change(() => useModel.getState().set({ status: "building", pieces: null }));
    expect(panel().textContent).toContain("What will it do?");
    expect(button("Preview Monday at 3 PM")).toBeTruthy();
  });
  it("the message is edited in place: the screen follows, the rule keeps its id, an empty one goes back", async () => {
    const d = silentTv();
    await open(d);
    await type("Stand up");
    expect(panel().querySelector('[role="img"]')!.getAttribute("aria-label")).toContain("Stand up");
    await leave();
    expect(doc().behavior!.rules).toEqual([{ ...d.behavior!.rules[0], do: [{ kind: "message", text: "Stand up" }] }]);
    await type("  ");
    await leave();
    expect(doc().behavior!.rules[0].do).toEqual([{ kind: "message", text: "Stand up" }]);
  });
  it("a bot with only a clock says what it does and offers a message", async () => {
    await open(make([]));
    expect(panel().textContent).toMatch(/shows the time/i);
    expect(primaries()).toBe(1);
    await click(button("Add a message"));
    expect(doc().behavior!.rules).toHaveLength(1);
    expect(panel().querySelector('input[aria-label="What the screen says"]')).toBeTruthy();
  });
  it("a draft asks for its time", async () => {
    await open(make([stretch({ on: false })]));
    expect(primaries()).toBe(1);
    await click(button("Set the time"));
    expect(document.activeElement!.getAttribute("aria-label")).toBe("Rule 1, time");
  });
  it("counts the blockers and gives each its fix", async () => {
    const d = silentTv();
    await open({ ...d, shell: { ...d.shell, params: { ...d.shell.params, width: 60 } } });
    expect(panel().textContent).toMatch(/\d+ things? to fix/);
    expect(button("Grow to fit")).toBeTruthy();
    expect(panel().textContent).not.toMatch(/tested|verified|qualified/i);
  });
  it("makes way for Adjust and comes back", async () => {
    await open();
    await change(() => setView({ drawer: "adjust" }));
    expect(panel()).toBeNull();
    expect(m!.host.querySelector("#adjust-drawer")).toBeTruthy();
    await change(() => setView({ drawer: "summary" }));
    expect(panel()).toBeTruthy();
    await click(m!.host.querySelector('[aria-label="Close Summary"]'));
    expect(panel()).toBeNull();
  });
  it("without parts it shows the work in progress, not an empty bot", async () => {
    await open(newProject("a tv"));
    expect(primaries()).toBe(1);
    await change(() => useWork.setState({ work: { designId: useProject.getState().openId, phase: "asking", since: 0, hadParts: false, rev: useProject.getState().rev } }));
    expect(m!.host.querySelector(".pr-working")!.textContent).toContain("Reading your request");
    expect(m!.host.querySelectorAll(".primary")).toHaveLength(0);
  });
});

describe("the words and the pick", () => {
  it("short schedules", () => {
    expect(shortWhen({ kind: "at", time: "15:00", days: WORK })).toBe("Mon–Fri 3 PM");
    expect(shortWhen({ kind: "at", time: "08:30", days: [0, 1, 2, 3, 4, 5, 6] })).toBe("Every day 8:30 AM");
    expect(shortWhen({ kind: "at", time: "10:00", days: [0, 1, 6] })).toBe("Mon, Sat, Sun 10 AM");
    expect(shortWhen({ kind: "every", everyMin: 60, from: "09:00", to: "17:00", days: WORK })).toBe("Mon–Fri every hour, 9 AM to 5 PM");
  });
  it("the next event is the one that comes first from now", () => {
    const d = make([stretch({ when: { kind: "at", time: "10:00", days: WORK } }), stretch({ do: [{ kind: "message", text: "Home" }], when: { kind: "at", time: "17:00", days: WORK } })]);
    expect(nextRule(d, new Date(2026, 11, 21, 9, 0))!.id).toBe(ruleId(d, 0)); // a Monday
    expect(nextRule(d, new Date(2026, 11, 21, 12, 0))!.id).toBe(ruleId(d, 1));
  });
});
