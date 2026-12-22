// @vitest-environment jsdom
/** The Behavior tab, the Code step's time zone and the note on the guide's install step. */
import { act } from "react";
import { afterEach, describe, it, expect } from "vitest";
import { BehaviorTab } from "@/ui/behavior/BehaviorTab";
import { ext } from "@/ui/ext/streams/g";
import { CodeStep } from "@/ui/steps/Code";
import { useProject } from "@/model/store";
import { useUi } from "@/ui/state";
import { INSTALL_COPY } from "@/behavior/describe";
import { hydrationReminder } from "@/behavior/preset";
import { posixTz } from "@/firmware/settings";
import { ProjectDocSchema } from "@/model/project";
import type { Behavior, Rule } from "@/model/v1/behavior";
import type { FeatureId } from "@/model/ids";
import { designWith } from "../_kit/docs";
import { click, mount, type Mounted } from "../_kit/render";
import { openDesign } from "../_kit/screens";

const POD: FeatureId[] = ["clock", "reminders", "alarm-sound", "dismiss-button"];
const nod: Rule = { id: "n", on: true, when: { kind: "button" }, do: [{ kind: "nod" }] };
let m: Mounted | null = null;
afterEach(async () => {
  await m?.unmount();
  m = null;
});

const behavior = () => useProject.getState().project.behavior;
const show = async (b?: Behavior, features = POD, style: "pod" | "rounded-cube" = "pod") => {
  openDesign({ ...designWith(features, style), ...(b ? { behavior: b } : {}) }, "behavior");
  m = await mount(<BehaviorTab onGo={(t) => useUi.getState().setTab(t)} />);
  return m.host;
};
const button = (host: Element, name: string | RegExp) =>
  [...host.querySelectorAll("button")].find((b) => { const n = b.getAttribute("aria-label") ?? b.textContent ?? ""; return typeof name === "string" ? n === name : name.test(n); });
const field = <T extends HTMLElement = HTMLInputElement>(host: Element, label: string) => {
  const el = host.querySelector(`[aria-label="${label}"]`) ?? [...host.querySelectorAll("label")].find((l) => l.textContent?.startsWith(label))?.querySelector("input,select");
  if (!el) throw new Error(`no field "${label}"`);
  return el as T;
};
const enter = (el: HTMLElement, value: string) =>
  act(async () => {
    const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, value);
    el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
  });
const options = (el: Element) => [...el.querySelectorAll("option")];

describe("the Behavior tab", () => {
  it("is registered, and says when rules reach the bot", async () => {
    expect(ext.tabs?.behavior).toBe(BehaviorTab);
    const host = await show();
    expect(host.textContent).toContain("Rules reach the bot when you install. A built bot keeps its old rules until then.");
    expect(INSTALL_COPY).toBe("Rules reach the bot when you install. A built bot keeps its old rules until then.");
    expect(host.textContent).toContain("No rules yet");
  });
  it("the preset adds the weekday hydration reminder, once", async () => {
    const host = await show();
    await click(button(host, /Weekday hydration reminder/));
    const { id, ...rule } = behavior()!.rules[0];
    expect(id).toMatch(/^r[0-9a-z]{6}$/);
    expect({ ...rule, id: "x" }).toEqual(hydrationReminder("x"));
    expect(host.querySelector(".issue")).toBeNull();
    expect(button(host, /Weekday hydration reminder/)!.disabled).toBe(true);
    expect(host.textContent).toContain('Every 60 minutes from 09:00 to 17:00, Monday to Friday: show "Time to drink some water" and sound the alarm.');
  });
  it("the preset is off, with the reason, on a bot that can't run it", async () => {
    const host = await show(undefined, ["clock"]);
    expect(button(host, /Weekday hydration reminder/)!.disabled).toBe(true);
    expect(host.textContent).toContain("This bot has nothing to make a sound with.");
  });
  it("on a Pod the nod option is disabled and says why; on a bot with a servo it is there, marked Experimental", async () => {
    const host = await show({ rules: [hydrationReminder("a")] });
    const opt = options(field(host, "Rule 1, action 1")).find((o) => o.value === "nod")!;
    expect(opt.disabled).toBe(true);
    expect(opt.textContent).toContain("The Pod doesn't have a neck");
    await m!.unmount();
    const cube = await show({ rules: [nod] }, [...POD, "nod"], "rounded-cube");
    const ok = options(field(cube, "Rule 1, action 1")).find((o) => o.value === "nod")!;
    expect(ok.disabled).toBe(false);
    expect(cube.textContent).toContain("Experimental");
  });
  it("triggers this bot can't have are disabled with the reason", async () => {
    const host = await show({ rules: [{ ...nod, when: { kind: "startup" }, do: [{ kind: "happy" }] }] }, ["face"]);
    const byValue = Object.fromEntries(options(field(host, "Rule 1, when")).map((o) => [o.value, o]));
    expect(byValue.startup.disabled).toBe(false);
    expect(byValue.at.textContent).toContain("doesn't keep the time");
    for (const k of ["at", "every", "button", "reminder"]) expect(byValue[k].disabled, k).toBe(true);
  });
  it("a rule that can't run on this bot is kept, marked, and says why", async () => {
    const host = await show({ rules: [nod] });
    expect(behavior()!.rules).toHaveLength(1);
    const card = host.querySelector(".beh-rule")!;
    expect(card.textContent).toContain("Can't run");
    expect(card.querySelector(".issue")!.textContent).toContain("The Pod doesn't have a neck");
    // its own impossible option stays selected, so nothing changes by looking at it
    expect(field<HTMLSelectElement>(host, "Rule 1, action 1").value).toBe("nod");
  });
  it("edits every part of a rule, and what it saves survives a reload", async () => {
    const host = await show();
    await click(button(host, "Add a rule"));
    await enter(field(host, "Rule 1, when"), "every");
    await enter(field(host, "Rule 1, minutes between"), "90");
    await enter(field(host, "Rule 1, from"), "10:15");
    await enter(field(host, "Rule 1, to"), "18:00");
    await click(button(host, "Saturday"));
    await click(button(host, "Monday"));
    await enter(field(host, "Rule 1, message 1"), "Don\u2019t slouch \u2014 sit up\u2026");
    await click(button(host, "Add an action"));
    await enter(field(host, "Rule 1, action 2"), "alarm");
    const r = behavior()!.rules[0];
    expect(r).toMatchObject({ on: true, when: { kind: "every", everyMin: 90, from: "10:15", to: "18:00", days: [2, 3, 4, 5, 6] }, do: [{ kind: "message", text: "Don't slouch - sit up..." }, { kind: "sound", sound: "alarm" }] });
    expect(ProjectDocSchema.parse(JSON.parse(JSON.stringify(useProject.getState().project))).behavior).toEqual(behavior());
  });
  it("a cleared time is ignored, a cleared message is kept and reported, and the last action can't be removed", async () => {
    const host = await show({ rules: [{ ...nod, when: { kind: "at", time: "09:00", days: [1] }, do: [{ kind: "message", text: "Hi" }] }] });
    await enter(field(host, "Rule 1, time"), "");
    expect(behavior()!.rules[0].when).toMatchObject({ time: "09:00" });
    await enter(field(host, "Rule 1, message 1"), "");
    expect(behavior()!.rules[0].do).toEqual([{ kind: "message", text: "" }]);
    expect(host.querySelector(".beh-rule .issue")!.textContent).toContain("Type the message");
    expect(button(host, "Remove action 1")).toBeUndefined();
    expect(field(host, "Rule 1, message 1").maxLength).toBe(47);
  });
  it("turns a rule off, deletes it and brings it back where it was", async () => {
    const host = await show({ rules: [hydrationReminder("a"), nod] });
    await click(field(host, "Rule 1 is on"));
    expect(behavior()!.rules[0].on).toBe(false);
    await click(button(host, "Delete rule 1"));
    expect(behavior()!.rules.map((r) => r.id)).toEqual(["n"]);
    await click(button(host, "Undo"));
    expect(behavior()!.rules.map((r) => r.id)).toEqual(["a", "n"]);
    expect(button(host, "Undo")).toBeUndefined();
  });
  it("stops at eight rules and says so", async () => {
    const host = await show({ rules: Array.from({ length: 8 }, (_, i): Rule => ({ ...nod, id: `r${i}`, do: [{ kind: "happy" }] })) });
    expect(button(host, "Add a rule")!.disabled).toBe(true);
    expect(host.textContent).toContain("8 rules is the most a bot holds");
  });
  it("quiet hours switched off and on again keep the times that were set", async () => {
    const host = await show({ rules: [], quietHours: { from: "21:15", to: "06:45" } });
    await click(field(host, "Use quiet hours"));
    expect(behavior()).toBeUndefined();
    await click(field(host, "Use quiet hours"));
    expect(behavior()!.quietHours).toEqual({ from: "21:15", to: "06:45" });
  });
  it("quiet hours: off until ticked, 22:00 to 07:00 to start with, gone when unticked", async () => {
    const host = await show();
    await click(field(host, "Use quiet hours"));
    expect(behavior()).toEqual({ quietHours: { from: "22:00", to: "07:00" }, rules: [] });
    await enter(field(host, "Quiet from"), "23:30");
    expect(behavior()!.quietHours).toEqual({ from: "23:30", to: "07:00" });
    expect(host.textContent).toContain("rules that run at a time are skipped");
    await click(field(host, "Use quiet hours"));
    expect(behavior()).toBeUndefined();
  });
  it("the time zone: the browser's until one is picked, and a saved zone that isn't listed is kept with a warning", async () => {
    const host = await show();
    const select = field<HTMLSelectElement>(host, "Time zone");
    expect(options(select)[0].textContent).toContain(Intl.DateTimeFormat().resolvedOptions().timeZone);
    await enter(select, "Europe/London");
    expect(behavior()).toEqual({ timeZone: "Europe/London", rules: [] });
    await enter(select, "");
    expect(behavior()).toBeUndefined();
    await m!.unmount();
    const odd = await show({ timeZone: "Pacific/Chatham", rules: [] });
    expect(field<HTMLSelectElement>(odd, "Time zone").value).toBe("Pacific/Chatham");
    expect(odd.textContent).toContain("no daylight-saving rule for Pacific/Chatham");
  });
  it("says when the rules don't fit the bot's memory", async () => {
    const long = Array.from({ length: 8 }, (_, i): Rule => ({ id: `r${i}`, on: true, when: { kind: "at", time: `0${i}:00`, days: [1] }, do: Array.from({ length: 4 }, () => ({ kind: "message" as const, text: "\u4e2d".repeat(47) })) }));
    expect((await show({ rules: long })).textContent).toContain("Too many rules for the bot's memory");
  });
  it("a bot with no parts yet is sent to the Bot tab", async () => {
    openDesign({ ...designWith([], "pod"), parts: [] }, "behavior");
    m = await mount(<BehaviorTab onGo={(t) => useUi.getState().setTab(t)} />);
    const { host } = m;
    expect(host.textContent).toContain("no parts yet");
    await click(button(host, "Go to the Bot tab"));
    expect(useUi.getState().tab).toBe("bot");
  });
});

describe("the Code step", () => {
  const code = async (b?: Behavior) => {
    openDesign({ ...designWith(POD, "pod"), ...(b ? { behavior: b } : {}) }, "code");
    return (m = await mount(<CodeStep />)).host;
  };
  it("shows which time zone will be installed and where it comes from", async () => {
    const browser = Intl.DateTimeFormat().resolvedOptions().timeZone;
    expect((await code()).querySelector('[data-testid="install-zone"]')!.textContent).toBe(`Time zone to install: ${browser}, from this browser.`);
    await m!.unmount();
    const host = await code({ timeZone: "Asia/Tokyo", rules: [] });
    expect(host.querySelector('[data-testid="install-zone"]')!.textContent).toBe("Time zone to install: Asia/Tokyo, set on the Behavior tab.");
    expect(host.querySelector("pre")!.textContent).toContain(posixTz("Asia/Tokyo"));
  });
  it("does not claim the firmware was tested", async () => {
    expect((await code()).textContent).not.toMatch(/tested/i);
  });
});

describe("the guide's install step", () => {
  const Top = ext.slots!["guide.top"]!;
  const at = async (id: string, b?: Behavior) => {
    openDesign({ ...designWith(POD, "pod"), ...(b ? { behavior: b } : {}) }, "bot");
    useUi.getState().setMode("guide");
    return (m = await mount(<Top step={{ id } as never} />)).host;
  };
  it("warns that a rule can't run, and opens the Behavior tab", async () => {
    const host = await at("flash", { rules: [nod] });
    expect(host.textContent).toContain("The Pod doesn't have a neck");
    await click(button(host, "Open Behavior"));
    expect(useUi.getState()).toMatchObject({ mode: "design", tab: "behavior" });
  });
  it("says nothing on other steps, or when every rule can run", async () => {
    expect((await at("kit", { rules: [nod] })).textContent).toBe("");
    await m!.unmount();
    expect((await at("flash", { rules: [hydrationReminder("a")] })).textContent).toBe("");
  });
});
