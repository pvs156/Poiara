// @vitest-environment jsdom
/** "Compare with my bot", row by row: a connected bot with other rules, and a log without rules or times. */
import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { fakeLink } from "@/flash/fakeDevice";
import { planRuleRun, runTimeline, type RuleRun } from "@/sim/ruleRun";
import { eventsOf } from "@/sim/trace";
import { CompareWithBot } from "@/ui/sim/CompareWithBot";
import { click, mount, type Mounted } from "../../v1/_kit/render";
import { ruleId, silentTv } from "../preview/_doc";

const device = vi.hoisted(() => ({ state: {} as Record<string, unknown> }));
vi.mock("@/ui/ext/useDeviceLink", () => ({ useDeviceLink: () => device.state }));

const d = silentTv();
const t = runTimeline(d, planRuleRun(d, ruleId(d)) as RuleRun);
let m: Mounted;
afterEach(() => m.unmount());
const button = (name: string) => [...m.host.querySelectorAll("button")].find((b) => b.textContent === name)!;
const rows = () => [...m.host.querySelectorAll('[aria-label="Event by event"] li')].map((x) => x.textContent!);

it("a connected bot with other rules: no row says Matches", async () => {
  const link = fakeLink({ "sim.time": () => ({}), "beh.rules": () => ({ rules: 1, hash: "00000000" }) });
  device.state = { supported: true, link, connect: async () => link, release: async () => {} };
  m = await mount(<CompareWithBot timeline={t} />);
  await click(button("Connect my bot"));
  await act(async () => void (await new Promise((r) => setTimeout(r, 0))));
  await act(async () => eventsOf(t).slice(1).forEach(({ event: { name, ...data } }) => link.emit(name, data)));
  expect(m.host.textContent).toContain("Your bot has other rules or quiet hours than this design.");
  expect(rows()).toHaveLength(3); // its start was not seen
  for (const r of rows()) expect(r).toMatch(/^Not compared/);
});

it("a log without rules or times says what was not compared", async () => {
  device.state = { supported: true, link: null, connect: async () => null, release: async () => {} };
  m = await mount(<CompareWithBot timeline={t} />);
  const log = `@evt boot {"rules":1}\n@evt beh.fire {"rule":"${ruleId(d)}"}`;
  const box = m.host.querySelector("textarea")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(box, log);
    box.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await click(button("Compare the log"));
  expect(rows()[0]).toMatch(/^Not compared.*doesn't say which rules it has/);
  expect(rows()[1]).toBe("MatchesRule 1 runs (Mon 15:00 in the simulation, time not compared)");
});
