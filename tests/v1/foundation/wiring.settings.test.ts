/** settingsFor's new options and its merge with behaviorSettings, proven with an injected fake (not stream G's code). */
import { describe, it, expect, vi, beforeEach } from "vitest";

const fake = vi.hoisted(() => ({ settings: vi.fn() }));
vi.mock("@/behavior/settings", () => ({ behaviorSettings: fake.settings, designTimeZone: (_d: unknown, fallback: string) => fallback }));

import { settingsFor, encodeSettings, decodeSettings, SERVO_SAFE } from "@/firmware/settings";
import { designWith } from "../_kit/docs";

const doc = designWith(["clock", "face", "nod"], "rounded-cube", "the prompt, not the name");

beforeEach(() => {
  fake.settings.mockReset();
  fake.settings.mockReturnValue({});
});

describe("settingsFor options", () => {
  it("name: the given name wins over the prompt, trimmed to 24 characters", () => {
    expect(settingsFor(doc).name).toBe("the prompt, not the name");
    expect(settingsFor(doc, { name: "  Clocky  " }).name).toBe("Clocky");
    expect(settingsFor(doc, { name: "x".repeat(40) }).name).toBe("x".repeat(24));
    expect(settingsFor(doc, { name: "   " }).name).toBe("Poiara");
  });
  it("tz: a POSIX string wins over timeZone", () => {
    expect(settingsFor(doc, { timeZone: "Europe/London" }).tz).toBe("GMT0BST,M3.5.0/1,M10.5.0");
    expect(settingsFor(doc, { timeZone: "Europe/London", tz: "JST-9" }).tz).toBe("JST-9");
    expect(settingsFor(doc, { tz: "JST-9" }).tz).toBe("JST-9");
  });
  it("blink and nod: taken as given, with nod clamped to the safe servo range", () => {
    const s = settingsFor(doc, { blink: 9, nod: { min: 0, max: 180, every: 30 } });
    expect(s.blink).toBe(9);
    expect(s.nod).toEqual({ min: SERVO_SAFE.min, max: SERVO_SAFE.max, every: 30 });
    expect(settingsFor(doc, { nod: { min: 80, max: 100, every: 0 } }).nod).toEqual({ min: 80, max: 100, every: 0 });
  });
  it("the key order does not change with the options, so images stay comparable", () => {
    expect(Object.keys(settingsFor(doc, { name: "a", tz: "UTC0", blink: 1, nod: { min: 80, max: 100, every: 0 } }))).toEqual(Object.keys(settingsFor(doc)));
  });
});

describe("settingsFor merges behaviorSettings(project)", () => {
  it("is called with the project, and its keys land in the image", () => {
    fake.settings.mockReturnValue({ beh: { r: [1, 2] } });
    const s = settingsFor(doc) as unknown as Record<string, unknown>;
    expect(fake.settings).toHaveBeenCalledWith(doc);
    expect(s.beh).toEqual({ r: [1, 2] });
    expect((decodeSettings(encodeSettings(s as never)) as unknown as Record<string, unknown>).beh).toEqual({ r: [1, 2] });
  });
  it("can never set the device key or the server: only the install options do", () => {
    fake.settings.mockReturnValue({ device: "stolen", server: "https://elsewhere.example" });
    const plain = settingsFor(doc);
    expect("device" in plain || "server" in plain).toBe(false);
    const s = settingsFor(doc, { device: "k".repeat(43), server: "https://poiara.example" });
    expect(s.device).toBe("k".repeat(43));
    expect(s.server).toBe("https://poiara.example");
  });
});
