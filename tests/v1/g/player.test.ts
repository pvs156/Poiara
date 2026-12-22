/** Playing a timeline: virtual time moves with real time, and a nod or a smile lasts as long as on a real bot at any speed. */
import { describe, it, expect, vi } from "vitest";
import { settingsFor } from "@/firmware/settings";
import type { Behavior } from "@/model/v1/behavior";
import { simulate } from "@/sim/engine";
import { FRESH, headAt, MAX_RUN_MS, moveTo, nextAt, sayingAt, screenAt, tick, visibleEntries } from "@/sim/player";
import { chimeNotes, createSounds, type AudioLike } from "@/ui/sim/sounds";
import type { FeatureId, StyleId } from "@/model/ids";
import { designWith } from "../_kit/docs";

const every: Behavior = { rules: [{ id: "a", on: true, when: { kind: "at", time: "09:00", days: [1] }, do: [{ kind: "message", text: "Hi" }, { kind: "nod" }] }] };
const line = (features: FeatureId[], style: StyleId, behavior: Behavior = every) => simulate(settingsFor({ ...designWith(features, style), behavior }, { timeZone: "UTC" }), behavior, [{ at: 0, type: "power-on" }], { until: 3600_000 });
const cube = line(["clock", "reminders", "alarm-sound", "dismiss-button", "face", "nod"], "rounded-cube");
const pod = line(["clock", "reminders", "alarm-sound", "dismiss-button"], "pod", { rules: [{ ...every.rules[0], do: [{ kind: "happy" }] }] });

describe("playing", () => {
  it("one real second is one virtual second at 1x and one minute at 60x", () => {
    expect(tick(cube, { ...FRESH, playing: true, real: 500 }, 1500).run.pos).toBe(1000);
    expect(tick(cube, { ...FRESH, playing: true, speed: 60, real: 500 }, 1500).run.pos).toBe(60_000);
    expect(tick(cube, { ...FRESH, real: 500 }, 1500).run.pos).toBe(0);
  });
  it("hands over what happened on the way, once each", () => {
    const a = moveTo(cube, FRESH, 60_000, 0);
    expect(a.passed.some((e) => e.kind === "power")).toBe(true);
    const b = moveTo(cube, a.run, 5 * 60_000, 0);
    expect(b.passed.map((e) => e.trace?.name).filter(Boolean)).toEqual(["beh.fire", "alert.start"]);
    expect(moveTo(cube, b.run, 5 * 60_000, 0).passed).toEqual([]);
  });
  it("hands over the greeting at the very start", () => {
    expect(tick(cube, { ...FRESH, playing: true }, 50).passed.map((e) => e.fx)).toContain("beeps");
  });
  it("shows a whole nod even when a jump or 60x goes past it", () => {
    const { run } = moveTo(cube, { ...FRESH, speed: 60 }, 6 * 60_000, 10_000);
    const degrees = [0, 300, 600, 900, 1500].map((d) => headAt(cube, { ...run, real: 10_000 + d }));
    expect(degrees[1]).toBe(-20);
    expect(degrees[2]).toBe(20);
    expect(degrees[4]).toBe(0);
  });
  it("shows the smile of a bot that can't nod just as long", () => {
    const { run } = moveTo(pod, FRESH, 6 * 60_000, 10_000);
    expect(screenAt(pod, { ...run, real: 10_500 }).kind).toBe("smile");
    expect(screenAt(pod, { ...run, real: 12_000 }).kind).toBe("home");
    expect(headAt(pod, run)).toBe(0);
  });
  it("finds the next event, and stops after 14 days", () => {
    expect(nextAt(cube, 60_000)).toBe(5 * 60_000);
    expect(nextAt(cube, 3600_000)).toBeNull();
    const end = tick(cube, { ...FRESH, playing: true, speed: 60, real: 0, pos: MAX_RUN_MS - 1000 }, 60_000).run;
    expect(end).toMatchObject({ pos: MAX_RUN_MS, playing: false });
  });
  it("the log holds what has happened so far", () => {
    expect(visibleEntries(cube, 0).every((e) => e.ms === 0)).toBe(true);
    expect(visibleEntries(cube, 5 * 60_000).length).toBeGreaterThan(visibleEntries(cube, 60_000).length);
  });
  it("a spoken line stays up for a few real seconds", () => {
    const t = line(["clock", "reminders", "alarm-sound", "dismiss-button", "speech"], "pod", { rules: [] });
    const said = simulate(settingsFor(designWith(["clock", "reminders", "alarm-sound", "dismiss-button", "speech"], "pod"), { timeZone: "UTC" }), undefined, [{ at: 0, type: "power-on" }, { at: 60, type: "reminder-add", time: "09:00", text: "Call home" }], { until: 3600_000 });
    expect(sayingAt(moveTo(t, FRESH, 3600_000, 0).run)).toBeNull();
    const { run } = moveTo(said, FRESH, 6 * 60_000, 1000);
    expect(sayingAt(run)).toContain("Call home");
    expect(sayingAt({ ...run, real: 20_000 })).toBeNull();
  });
});

/** An AudioContext that writes down its tones. */
function fakeAudio() {
  const tones: { hz: number; at: number; for: number; type: string }[] = [];
  const ctx = {
    currentTime: 0,
    destination: {},
    resume: async () => {},
    close: vi.fn(async () => {}),
    createGain: () => ({ gain: { value: 1, setValueAtTime() {}, linearRampToValueAtTime() {} }, connect() {}, disconnect() {} }),
    createOscillator: () => {
      const o = { type: "sine", frequency: { value: 0 }, connect() {}, disconnect() {}, onended: null, from: 0, start(t: number) { o.from = t; }, stop(t: number) { tones.push({ hz: o.frequency.value, at: Math.round(o.from * 1000), for: Math.round((t - o.from) * 1000), type: o.type }); } };
      return o;
    },
  };
  return { ctx: ctx as unknown as AudioLike & { close: () => Promise<void> }, tones, close: ctx.close };
}

describe("sound previews", () => {
  it("play the firmware's tones", () => {
    const { ctx, tones } = fakeAudio();
    const s = createSounds(ctx);
    s.play("chime");
    expect(tones.map((t) => [t.hz, t.for])).toEqual(chimeNotes.chime.map((n) => [n.hz, n.ms]));
    tones.length = 0;
    s.play("beep");
    s.play("nod");
    expect(tones).toHaveLength(1);
  });
  it("the alarm repeats every second until it is stopped", () => {
    vi.useFakeTimers();
    try {
      const { ctx, tones } = fakeAudio();
      const s = createSounds(ctx);
      s.alarm(true);
      s.alarm(true);
      expect(tones).toHaveLength(2);
      vi.advanceTimersByTime(2000);
      expect(tones).toHaveLength(6);
      s.alarm(false);
      vi.advanceTimersByTime(5000);
      expect(tones).toHaveLength(6);
    } finally {
      vi.useRealTimers();
    }
  });
  it("closing stops everything", () => {
    const { ctx, tones, close } = fakeAudio();
    const s = createSounds(ctx);
    s.close();
    s.play("chime");
    s.alarm(true);
    expect(tones).toHaveLength(0);
    expect(close).toHaveBeenCalledOnce();
  });
});
