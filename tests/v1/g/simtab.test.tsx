// @vitest-environment jsdom
/** The Simulate tab: transport, events, log, labels, the saved script, and comparing with a bot. */
import { act } from "react";
import { readdirSync, readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { hydrationReminder } from "@/behavior/preset";
import { fakeLink } from "@/flash/fakeDevice";
import type { FeatureId, StyleId } from "@/model/ids";
import { ProjectDocSchema, type ProjectDoc } from "@/model/project";
import { useProject } from "@/model/store";
import type { Behavior } from "@/model/v1/behavior";
import { MAX_SIM_EVENTS, type Sim } from "@/model/v1/sim";
import { eventsOf, formatTrace } from "@/sim/trace";
import { simulateScript } from "@/sim/script";
import { ext } from "@/ui/ext/streams/g";
import { SimulateTab } from "@/ui/sim/SimulateTab";
import { useModel, useUi } from "@/ui/state";
import { designWith } from "../_kit/docs";
import { change, click, mount, type Mounted } from "../_kit/render";
import { openDesign } from "../_kit/screens";

const shown = vi.hoisted(() => ({ nod: [] as (number | undefined)[] }));
vi.mock("@/ui/Viewer", () => ({
  Viewer: (p: { nodDeg?: number }) => {
    shown.nod.push(p.nodDeg);
    return null;
  },
}));
const device = vi.hoisted(() => ({ state: { supported: true, link: null as unknown, connect: async (): Promise<unknown> => null, release: async () => {} } }));
vi.mock("@/ui/ext/useDeviceLink", () => ({ useDeviceLink: () => device.state }));

const POD: FeatureId[] = ["clock", "reminders", "alarm-sound", "dismiss-button"];
const water: Behavior = { quietHours: { from: "10:30", to: "11:30" }, rules: [hydrationReminder("water")] };
let m: Mounted | null = null;
beforeEach(() => {
  shown.nod.length = 0;
  device.state = { supported: true, link: null, connect: async () => null, release: async () => {} };
});
afterEach(async () => {
  vi.useRealTimers();
  await m?.unmount();
  m = null;
});

const sim = () => useProject.getState().project.sim;
const show = async (o: { sim?: Sim; behavior?: Behavior; features?: FeatureId[]; style?: StyleId } = {}) => {
  openDesign({ ...designWith(o.features ?? POD, o.style ?? "pod"), behavior: "behavior" in o ? o.behavior : water, ...(o.sim ? { sim: o.sim } : {}) } as ProjectDoc, "simulate");
  m = await mount(<SimulateTab onGo={(t) => useUi.getState().setTab(t)} />);
  return m.host;
};
const button = (host: Element, name: string) => [...host.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") ?? b.textContent) === name)!;
const field = <T extends HTMLElement = HTMLInputElement>(host: Element, label: string) => host.querySelector<T>(`[aria-label="${label}"]`)!;
const enter = (el: HTMLElement, value: string) =>
  act(async () => {
    const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, value);
    el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
  });
const clock = (host: Element) => host.querySelector('[data-testid="sim-clock"]')!.textContent;
const log = (host: Element) => host.querySelector('[role="log"]')!.textContent!;
const screenSays = (host: Element) => host.querySelector('[role="img"]')!.getAttribute("aria-label");

describe("the Simulate tab", () => {
  it("is registered, and shows its three labels at once, whatever the bot has", async () => {
    expect(ext.tabs?.simulate).toBe(SimulateTab);
    for (const features of [["clock"], POD, [...POD, "speech", "voice"]] as FeatureId[][]) {
      const host = await show({ features });
      for (const label of ["Simulation, not a test of your bot", "Simulated online reply", "Untested on hardware"]) expect(host.textContent).toContain(label);
      await m!.unmount();
    }
    m = null;
  });
  it("starts at the beginning, with nothing saved", async () => {
    const host = await show();
    expect(clock(host)).toBe("Mon 08:55:00");
    expect(sim()).toBeUndefined();
  });
  it("+1 min and +1 h move the clock, list what happened, and are kept in the script", async () => {
    const host = await show();
    await click(button(host, "+1 min"));
    expect(clock(host)).toBe("Mon 08:56:00");
    await click(button(host, "+1 h"));
    expect(clock(host)).toBe("Mon 09:56:00");
    expect(log(host)).toContain('Mon 09:00:00Rule 1 runs: show "Time to drink some water"');
    expect(screenSays(host)).toContain("Time to drink some water");
    expect(sim()!.script.at(-1)).toMatchObject({ type: "advance", time: "09:56" });
    expect(ProjectDocSchema.parse(JSON.parse(JSON.stringify(useProject.getState().project))).sim).toEqual(sim());
  });
  it("Skip to next event stops where something happens", async () => {
    const host = await show();
    for (let i = 0; i < 12 && !log(host).includes("Rule 1 runs"); i++) await click(button(host, "Skip to next event"));
    expect(clock(host)).toBe("Mon 09:00:00");
  });
  it("goes to a time, today or tomorrow", async () => {
    const host = await show();
    await enter(field(host, "Go to time"), "12:05");
    await click(button(host, "Go"));
    expect(clock(host)).toBe("Mon 12:05:00");
    expect(log(host)).toContain("Rule 1 is skipped: quiet hours.");
    await enter(field(host, "Go to time"), "08:00");
    await click(button(host, "Go"));
    expect(clock(host)).toBe("Tue 08:00:00");
  });
  it("plays at 1x and 60x, pauses, and Reset goes back but keeps the script", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "performance"] });
    const host = await show();
    await click(button(host, "Play"));
    await act(async () => void vi.advanceTimersByTime(3000));
    expect(clock(host)).toBe("Mon 08:55:03");
    await click(button(host, "60×"));
    await act(async () => void vi.advanceTimersByTime(6000));
    expect(clock(host)).toBe("Mon 09:01:03");
    await click(button(host, "Pause"));
    await act(async () => void vi.advanceTimersByTime(6000));
    expect(clock(host)).toBe("Mon 09:01:03");
    const kept = sim();
    expect(kept!.script).toHaveLength(2);
    await click(button(host, "Reset"));
    expect(clock(host)).toBe("Mon 08:55:00");
    expect(button(host, "Play")).toBeTruthy();
    expect(sim()).toEqual(kept);
  });
  it("the things to do to the bot come before the log, next to the clock and the screen", async () => {
    const host = await show();
    const after = (a: Element, b: Element) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    const press = button(host, "Press the button");
    expect(after(press, host.querySelector('[role="log"]')!)).toBe(true);
    expect(after(host.querySelector('[role="img"]')!, press)).toBe(true);
    for (const name of ["Press the button", "Hold and talk", "Turn Wi-Fi off", "Switch off", "Add", "+1 min", "+1 h", "Skip to next event", "Go"]) expect(button(host, name).className, name).toContain("sim-btn");
  });
  it("the button dismisses an alert", async () => {
    const host = await show();
    await click(button(host, "+1 h"));
    await click(button(host, "Press the button"));
    expect(log(host)).toContain("Button pressed: the alert is dismissed.");
    expect(sim()!.script.at(-1)).toMatchObject({ type: "button" });
  });
  it("events this bot can't do are off, with the reason", async () => {
    const host = await show({ features: ["clock"], behavior: undefined });
    for (const name of ["Press the button", "Hold and talk", "Add"]) expect(button(host, name).disabled, name).toBe(true);
    expect(host.textContent).toContain("This bot has no button.");
    expect(host.textContent).toContain("This bot has no voice commands.");
    expect(host.textContent).toContain("This bot doesn't have reminders.");
  });
  it("hold and talk shows what the bot would say", async () => {
    const host = await show({ features: [...POD, "speech", "voice"] });
    await click(button(host, "+1 min"));
    await click(button(host, "Hold and talk"));
    expect(host.querySelector(".sim-caption")!.textContent).toMatch(/^Would say: "It's 8:56 AM/);
  });
  it("Wi-Fi off at the start: the time never comes and no timed rule runs", async () => {
    const host = await show();
    await click(button(host, "Turn Wi-Fi off"));
    await click(button(host, "+1 h"));
    expect(log(host)).not.toContain("Rule 1 runs");
    expect(log(host)).toContain("Rule 1 did not run at 09:00: the clock wasn't set.");
    expect(screenSays(host)).toMatch(/^The screen shows "syncing time..." and "(No Wi-Fi, retrying|time not set)"\.$/);
  });
  it("adds a reminder for the simulation only", async () => {
    const host = await show({ behavior: undefined });
    await click(button(host, "+1 min"));
    await enter(field(host, "Reminder time"), "09:10");
    await enter(field(host, "Reminder text"), "Call home");
    await click(button(host, "Add"));
    await click(button(host, "+1 h"));
    expect(screenSays(host)).toContain("Reminder: Call home");
    expect(host.textContent).toContain("Only in the simulation");
  });
  it("the head turns on a bot that nods, and one that can't says so", async () => {
    const host = await show({ features: [...POD, "face", "nod"], style: "rounded-cube", behavior: { rules: [{ id: "n", on: true, when: { kind: "at", time: "09:00", days: [1] }, do: [{ kind: "nod" }] }] } });
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "performance"] });
    await click(button(host, "+1 h"));
    for (let i = 0; i < 20; i++) await act(async () => void vi.advanceTimersByTime(100));
    expect(shown.nod).toContain(-20);
    expect(shown.nod).toContain(20);
    expect(shown.nod.at(-1)).toBe(0);
    await m!.unmount();
    const pod = await show();
    expect(pod.textContent).toContain("doesn't nod");
  });
  it("says when the 3D model is still being built, or can't be", async () => {
    const host = await show({ features: [...POD, "face", "nod"], style: "rounded-cube" });
    const head = () => host.querySelector(".sim-head")!.textContent;
    expect(head()).toBe("");
    await change(() => useModel.getState().set({ pieces: null, status: "building" }));
    expect(head()).toBe("Building the 3D model…");
    await change(() => useModel.getState().set({ pieces: null, status: "error", error: "x" }));
    expect(head()).toContain("couldn't be built");
  });
  it("lists the script: remove one event, change the start, clear it all", async () => {
    const host = await show({ sim: { start: { day: 3, time: "08:55" }, script: [{ at: 0, type: "power-on" }, { at: 60, type: "button" }] } });
    expect(clock(host)).toBe("Wed 08:55:00");
    expect(host.querySelector(".sim-script")!.textContent).toContain("Wed 08:56:00Press the button");
    await click(button(host, "Remove event 2: Press the button"));
    expect(sim()!.script).toEqual([{ at: 0, type: "power-on" }]);
    await enter(field<HTMLSelectElement>(host, "Start day"), "5");
    await enter(field(host, "Start time"), "07:30");
    expect(clock(host)).toBe("Fri 07:30:00");
    expect(sim()!.start).toEqual({ day: 5, time: "07:30" });
    await click(button(host, "Clear the script"));
    expect(sim()).toBeUndefined();
  });
  it("a full script says so", async () => {
    const host = await show({ sim: { script: Array.from({ length: MAX_SIM_EVENTS }, (_, i) => ({ at: i, type: i ? ("button" as const) : ("power-on" as const) })) } });
    expect(host.textContent).toContain(`${MAX_SIM_EVENTS} events is the most a script holds`);
    expect(button(host, "Press the button").disabled).toBe(true);
  });
  it("sound is off until it is switched on, and says when the browser has none", async () => {
    const host = await show();
    const toggle = field(host, "Sound");
    expect(toggle.checked).toBe(false);
    expect(toggle.disabled).toBe(true); // jsdom has no Web Audio
    expect(host.textContent).toContain("This browser can't play the sounds.");
  });
  it("rules that can't run, no rules, and no parts each say what to do", async () => {
    let host = await show({ behavior: { rules: [{ id: "n", on: true, when: { kind: "button" }, do: [{ kind: "nod" }] }] } });
    expect(host.textContent).toContain("Rule 1 can't run on this bot");
    await click(button(host, "Open Behavior"));
    expect(useUi.getState().tab).toBe("behavior");
    await m!.unmount();
    host = await show({ behavior: undefined });
    expect(host.textContent).toContain("no rules yet");
    await m!.unmount();
    openDesign({ ...designWith([], "pod"), parts: [] }, "simulate");
    m = await mount(<SimulateTab onGo={(t) => useUi.getState().setTab(t)} />);
    expect(m.host.textContent).toContain("no parts yet");
  });
  it("only ever changes the script: not the revision, the guide, or the commissioning", async () => {
    const host = await show();
    const { rev, project: before } = useProject.getState();
    for (const b of ["+1 min", "Press the button", "+1 h", "Turn Wi-Fi off", "Reset"]) await click(button(host, b));
    const { rev: after, project } = useProject.getState();
    expect(after).toBe(rev);
    expect({ ...project, sim: undefined }).toEqual({ ...before, sim: undefined });
    // and no file of the simulator writes anything else
    for (const dir of ["src/ui/sim", "src/sim"])
      for (const f of readdirSync(dir)) {
        const src = readFileSync(`${dir}/${f}`, "utf8");
        for (const call of src.match(/getState\(\)\.\w+\([^)]{0,20}/g) ?? []) expect(call, f).toMatch(/^getState\(\)\.set\(\{ sim\b/);
        expect(src, f).not.toMatch(/readiness|commission|model\/v1\/history|setGuide|toggleGuide/i);
      }
  });
});

describe("compare with my bot", () => {
  const script: Sim = { start: { day: 1, time: "08:55" }, script: [{ at: 0, type: "power-on" }, { at: 600, type: "button" }] };
  const trace = () => eventsOf(simulateScript(useProject.getState().project)).map((e) => e.event);
  const paste = async (host: Element, text: string) => {
    await enter(field(host, "Your bot's log"), text);
    await click(button(host, "Compare the log"));
    return host.querySelector(".sim-result")!.textContent!;
  };
  it("a pasted log that matches, one that doesn't, and one with nothing in it", async () => {
    const host = await show({ sim: script });
    expect(await paste(host, trace().map(formatTrace).join("\n"))).toContain("matches the simulation");
    expect(host.textContent).toContain("A match doesn't change this design's status.");
    expect(await paste(host, trace().map(formatTrace).join("\n").replace("Time to drink some water", "Drink"))).toContain('your bot shows "Drink"');
    expect(await paste(host, "hello")).toContain("no behavior lines");
  });
  it("listens live, moves the bot's test clock, and gets to a match", async () => {
    const sent: unknown[] = [];
    const link = fakeLink({ "sim.time": (a) => (sent.push(a), { test: !(a as { off?: boolean }).off }) });
    device.state = { ...device.state, link, connect: async () => link };
    const host = await show({ sim: script });
    await click(button(host, "Connect my bot"));
    expect(host.textContent).toContain("Press the RST button on the bot's board.");
    const [boot, ...rest] = trace();
    const emit = (e: (typeof rest)[number]) => act(async () => link.emit(e.name, Object.fromEntries(Object.entries(e).filter(([k]) => k !== "name"))));
    await emit(boot);
    await click(button(host, "Set the bot's test clock to Mon 08:59:55"));
    expect(sent).toEqual([{ d: 1, t: "08:59:55" }]);
    for (const e of rest) await emit(e);
    expect(host.querySelector(".sim-result")!.textContent).toContain("matches the simulation");
    await click(button(host, "Stop comparing"));
    expect(sent.at(-1)).toEqual({ off: true });
  });
  const live = async (o: Parameters<typeof show>[0], handlers: Record<string, (a: unknown) => unknown> = {}) => {
    const sent: unknown[] = [];
    const link = fakeLink({ "sim.time": (a) => (sent.push(a), {}), ...handlers });
    device.state = { ...device.state, link, connect: async () => link };
    const host = await show(o);
    await click(button(host, "Connect my bot"));
    const events = trace();
    const emit = (...list: typeof events) => act(async () => list.forEach((e) => link.emit(e.name, Object.fromEntries(Object.entries(e).filter(([k]) => k !== "name")))));
    return { host, link, sent, events, emit, result: () => host.querySelector(".sim-result")!.textContent!, next: () => host.querySelector(".sim-next")?.textContent ?? "" };
  };
  const QUIET: Sim = { start: { day: 1, time: "08:55" }, script: [{ at: 0, type: "power-on" }, { at: 600, type: "button" }, { at: 600, type: "advance", time: "11:10" }] };

  it("a minute that quiet hours hold back is watched for ten seconds before it counts, and only then is it a match", async () => {
    let pings = 0;
    const b = await live({ sim: QUIET }, { ping: () => (pings++, {}) });
    await b.emit(...b.events);
    expect(b.result()).toContain("6 of 6 events match so far.");
    expect(b.result()).toContain("Quiet hours: 0 of 1 time checked.");
    expect(b.next()).toContain("Nothing should happen at 11:00: quiet hours hold rule 1 back.");
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    await click(button(b.host, "Set the bot's test clock to Mon 10:59:55"));
    expect(b.next()).toContain("Watching");
    await act(async () => void (await vi.advanceTimersByTimeAsync(9000)));
    expect(b.result()).toContain("so far");
    await act(async () => void (await vi.advanceTimersByTimeAsync(1500)));
    expect(pings).toBe(1); // silence from a bot that no longer answers would prove nothing
    expect(b.result()).toContain("Your bot matches the simulation");
    expect(b.result()).toContain("Quiet hours held its rules back at the 1 time the script has.");
    expect(b.result()).toContain("only the times above were played");
  });
  it("a bot that runs a rule in quiet hours is a difference, and one that stops answering is not counted", async () => {
    const b = await live({ sim: QUIET }, { ping: () => new Promise(() => {}) });
    await b.emit(...b.events);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    await click(button(b.host, "Set the bot's test clock to Mon 10:59:55"));
    await act(async () => void (await vi.advanceTimersByTimeAsync(30_000)));
    expect(b.result()).toContain("0 of 1 time checked");
    expect(b.host.querySelector(".sim-compare [role=alert]")!.textContent).toContain("didn't answer");
    await b.emit({ name: "beh.fire", d: 1, t: "11:00", rule: "water" });
    expect(b.result()).toContain("Your bot ran rule 1 at 11:00 on Mon. The simulation skips it: quiet hours.");
  });
  it("quiet-hour checks can be left out, and the result then says it doesn't cover them", async () => {
    const b = await live({ sim: QUIET });
    await b.emit(...b.events);
    await click(button(b.host, "Leave out the quiet-hour checks"));
    expect(b.result()).toContain("All 6 events match the simulation, in the same order.");
    expect(b.result()).toContain("Quiet hours were checked at 0 of 1 time, so this doesn't show that your bot keeps them.");
    expect(b.result()).not.toContain("✓");
  });
  it("a pasted log can't show that quiet hours were kept, and says so", async () => {
    const host = await show({ sim: QUIET });
    const text = await paste(host, trace().map(formatTrace).join("\n"));
    expect(text).toContain("All 6 events match the simulation");
    expect(text).toContain("a log can't show whether your bot was on then");
    expect(text).not.toContain("✓");
  });
  it("a step the bot doesn't report has a Done button, and then the clock goes to just before the next event", async () => {
    const b = await live({ behavior: undefined, sim: { start: { day: 1, time: "08:55" }, script: [{ at: 0, type: "power-on" }, { at: 60, type: "reminder-add", time: "11:30", text: "Call home" }, { at: 60, type: "advance", time: "11:31" }] } });
    await b.emit(b.events[0]);
    expect(b.next()).toContain('Add a reminder on the bot\'s page for 11:30: "Call home".');
    await click(button(b.host, "Done, go on"));
    await click(button(b.host, "Set the bot's test clock to Mon 11:29:55"));
    expect(b.sent).toEqual([{ d: 1, t: "11:29:55" }]);
    await b.emit(b.events[1]);
    expect(b.result()).toContain("Your bot matches the simulation");
    // it is still on the bot, and would go off on a real day
    expect(b.host.textContent).toContain("Delete the reminder you added on the bot's page");
    await click(button(b.host, "Stop comparing"));
    expect(b.host.textContent).toContain("Delete the reminder you added on the bot's page");
  });
  it("the start can be left out, so nobody gets stuck on it", async () => {
    const b = await live({ sim: script }, { "beh.rules": () => ({ rules: 1, hash: simulateScript(useProject.getState().project).rulesHash }) });
    await click(button(b.host, "Leave out the start"));
    await click(button(b.host, "Set the bot's test clock to Mon 08:59:55"));
    await b.emit(...b.events.slice(1));
    expect(b.result()).toContain("all 3 events");
    expect(b.result()).toContain("its start was not compared");
  });
  it("a bot that goes away while it restarts keeps its place in the script; at any other time it starts over", async () => {
    let gone = () => {};
    const fresh = () => {
      const link = fakeLink({ "sim.time": () => ({}) });
      return Object.assign(link, { onClose: (fn: () => void) => ((gone = fn), () => {}) });
    };
    let link = fresh();
    device.state = { ...device.state, link, connect: async () => link };
    const host = await show({ sim: { ...script, script: [{ at: 0, type: "power-on" }, { at: 400, type: "power-off" }, { at: 410, type: "power-on" }, { at: 410, type: "advance", time: "10:01" }] } });
    const say = (l: typeof link, list: ReturnType<typeof trace>) => act(async () => list.forEach((e) => l.emit(e.name, Object.fromEntries(Object.entries(e).filter(([k]) => k !== "name")))));
    const events = trace();
    await click(button(host, "Connect my bot"));
    await say(link, events.slice(0, 3));
    expect(host.querySelector(".sim-result")!.textContent).toContain("3 of 6 events match so far.");
    await act(async () => gone());
    expect(host.querySelector(".sim-compare [role=alert]")!.textContent).toContain("go on where you were");
    link = fresh();
    device.state = { ...device.state, link };
    await click(button(host, "Connect my bot"));
    expect(host.querySelector(".sim-result")!.textContent).toContain("3 of 6 events match so far.");
    await say(link, events.slice(3, 5));
    await act(async () => gone());
    link = fresh();
    device.state = { ...device.state, link };
    await click(button(host, "Connect my bot"));
    expect(host.querySelector(".sim-result")!.textContent).toContain("0 of 6 events match so far.");
  });
  it("Stop always gives the bot its own time back, also when this visit never set the clock", async () => {
    const b = await live({ sim: script });
    await click(button(b.host, "Stop comparing"));
    expect(b.sent).toEqual([{ off: true }]);
  });
  it("a port that something else takes: says so and lets you connect again", async () => {
    const link = fakeLink({});
    device.state = { ...device.state, link, connect: async () => link };
    const host = await show({ sim: script });
    await click(button(host, "Connect my bot"));
    device.state = { ...device.state, link: null };
    await m!.rerender(<SimulateTab onGo={() => {}} />);
    expect(host.querySelector(".sim-compare [role=alert]")!.textContent).toContain("Connect again");
    expect(button(host, "Connect my bot")).toBeTruthy();
  });
  it("explains older firmware", async () => {
    const old = fakeLink({});
    device.state = { ...device.state, link: old, connect: async () => old };
    const host = await show({ sim: script });
    await click(button(host, "Connect my bot"));
    await act(async () => old.emit("boot", { rules: 1 }));
    await click(button(host, "Set the bot's test clock to Mon 08:59:55"));
    expect(host.querySelector(".sim-compare [role=alert]")!.textContent).toContain("Install the design again");
  });
  it("a browser without Web Serial can still compare a pasted log", async () => {
    device.state = { ...device.state, supported: false };
    const host = await show({ sim: script });
    expect(button(host, "Connect my bot")).toBeUndefined();
    expect(field(host, "Your bot's log")).toBeTruthy();
  });
});
