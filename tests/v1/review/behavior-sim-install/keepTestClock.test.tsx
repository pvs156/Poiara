// @vitest-environment jsdom
/** "Compare with my bot": the page tells the bot that it is still there, so that a bot whose page is gone can drop the test clock. */
import { act } from "react";
import { afterEach, beforeEach, it, expect, vi } from "vitest";
import { hydrationReminder } from "@/behavior/preset";
import { fakeLink } from "@/flash/fakeDevice";
import { simulateScript } from "@/sim/script";
import { eventsOf } from "@/sim/trace";
import { CompareWithBot } from "@/ui/sim/CompareWithBot";
import { designWith } from "../../_kit/docs";
import { click, mount, type Mounted } from "../../_kit/render";

const device = vi.hoisted(() => ({ state: { supported: true, link: null as unknown, connect: async (): Promise<unknown> => null, release: async () => {} } }));
vi.mock("@/ui/ext/useDeviceLink", () => ({ useDeviceLink: () => device.state }));

const t = simulateScript({ ...designWith(["clock", "reminders", "alarm-sound", "dismiss-button"], "pod"), behavior: { rules: [hydrationReminder("water")] }, sim: { script: [{ at: 0, type: "power-on" }, { at: 600, type: "button" }] } });
const [boot] = eventsOf(t).map((e) => e.event);

let m: Mounted;
let keep: number;
let reply: object;
beforeEach(async () => {
  vi.useFakeTimers();
  keep = 0;
  reply = { test: true };
  const link = fakeLink({ "sim.time": (a) => ((a as { keep?: boolean }).keep ? (keep++, reply) : {}) });
  device.state = { ...device.state, link, connect: async () => link };
  m = await mount(<CompareWithBot timeline={t} />);
  await click(button("Connect my bot"));
  await wait(10);
  await act(async () => link.emit("boot", { ...(boot as object) }));
  await click(button("Set the bot's test clock"));
  await wait(10);
  expect(m.host.textContent).toContain("The bot runs on its test clock");
});
afterEach(async () => {
  await m.unmount();
  vi.useRealTimers();
});
const button = (name: string) => [...m.host.querySelectorAll("button")].find((b) => b.textContent?.startsWith(name));
const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

it("tells the bot at least once a minute that the page is still there", async () => {
  await wait(120_000);
  expect(keep).toBeGreaterThanOrEqual(2);
  expect(m.host.textContent).toContain("The bot runs on its test clock");
  await click(button("Stop comparing"));
  await wait(10);
  const then = keep;
  await wait(120_000);
  expect(keep).toBe(then);
});
it("says so when the bot went back to its own time meanwhile", async () => {
  reply = { test: false };
  await wait(60_000);
  expect(m.host.textContent).not.toContain("The bot runs on its test clock");
  expect(m.host.querySelector('[role="alert"]')!.textContent).toContain("went back to its own time");
  await click(button("Start over"));
  expect(m.host.querySelector('[role="alert"]')).toBeNull();
});
it("firmware that doesn't know the question is left alone", async () => {
  reply = {};
  await wait(60_000);
  expect(m.host.textContent).toContain("The bot runs on its test clock");
});
