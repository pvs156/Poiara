// @vitest-environment jsdom
/** "Compare with my bot": a difference that the bot's own reminders or an open message make names that cause. */
import { describe, it, expect, vi } from "vitest";
import { hydrationReminder } from "@/behavior/preset";
import { simulateScript } from "@/sim/script";
import { compareTrace, eventsOf } from "@/sim/trace";
import type { TraceEvent } from "@/sim/types";
import { CompareWithBot } from "@/ui/sim/CompareWithBot";
import { designWith } from "../../_kit/docs";
import { mount } from "../../_kit/render";

vi.mock("@/ui/ext/useDeviceLink", () => ({ useDeviceLink: () => ({ supported: true, link: null, connect: async () => null, release: async () => {} }) }));

const t = simulateScript({ ...designWith(["clock", "reminders", "alarm-sound", "dismiss-button"], "pod"), behavior: { rules: [hydrationReminder("water")] }, sim: { script: [{ at: 0, type: "power-on" }, { at: 60, type: "button" }, { at: 600, type: "button" }] } });
const sent = eventsOf(t).map((e) => e.event);
const at = (name: TraceEvent["name"]) => sent.findIndex((e) => e.name === name);
const message = (events: TraceEvent[]) => {
  const r = compareTrace(t, events, { live: true });
  return r.kind === "differs" ? r.message : r.kind;
};

describe("a difference that the bot's own reminders or an open message make", () => {
  it("a reminder that isn't in the script: says it may be one saved on the bot, and what to do", () => {
    const own: TraceEvent = { name: "alert.start", d: 1, t: "09:00", from: "reminder", text: "Take pills", sound: true };
    const text = message([...sent.slice(0, at("beh.fire")), own]);
    expect(text).toContain('On your bot, a reminder shows: "Take pills" (Mon 09:00) instead.');
    expect(text).toContain("reminder saved on the bot");
    expect(text).toContain("delete it on the bot's page and start over");
  });
  it("a press that dismissed a message: says it may have been showing before", () => {
    const text = message([...sent.slice(0, at("button")), { name: "alert.stop" }]);
    expect(text).toContain("the alert is dismissed");
    expect(text).toContain("already showing");
    expect(text).toContain("start over");
  });
  it("any other difference has no such words", () => {
    const text = message([...sent.slice(0, at("button")), sent[at("beh.fire")]]);
    expect(text).toContain("instead.");
    expect(text).not.toContain("start over");
  });
});

it("before connecting, the tab says what to do about a message on the bot, and that its own reminders count", async () => {
  const m = await mount(<CompareWithBot timeline={t} />);
  expect(m.host.textContent).toContain("If a message is showing on the bot, dismiss it first. Reminders saved on the bot go off during the comparison too, and count as a difference.");
  await m.unmount();
});
