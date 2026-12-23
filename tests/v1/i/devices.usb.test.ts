/** Talking to a robot over the link: who answers, what is read, and when nothing may be sent. */
import { describe, it, expect } from "vitest";
import { checkRobot, sendSettings, SILENT } from "@/devices/usb";
import { fakeLink } from "@/flash/fakeDevice";
import { KEY, MAC_A, MAC_B, POD, settingsOf } from "./fixtures";

const fast = { tryMs: 10, totalMs: 20 };
const err = (code: string) => () => { throw Object.assign(new Error("no"), { code }); };
/** A robot with settings it really changes; `sent` is every settings.set that reached it. */
function bot(mac = MAC_A, over: Record<string, (a: unknown) => unknown> = {}, hello: object = {}) {
  const sent: unknown[] = [];
  const state: Record<string, unknown> = { ...settingsOf(POD), server: "https://poiara.example", device: KEY };
  const link = fakeLink({ "settings.get": () => state, "settings.set": (a) => (sent.push(a), Object.assign(state, a), { name: state.name, tz: state.tz, blink: state.blink, nod: state.nod }), ...over }, { hello: { mac, fw: "abc1234", ...hello } });
  return { link, sent, state };
}

describe("checkRobot", () => {
  it("reads hello, then the settings, without the key and the server", async () => {
    const r = await checkRobot(bot().link, MAC_A, fast);
    expect(r).toMatchObject({ kind: "ok", mac: MAC_A, fw: "abc1234", settings: settingsOf(POD), note: null });
    expect(JSON.stringify(r)).not.toContain(KEY);
  });
  it("another robot is named as another robot, and its settings are not read", async () => {
    let read = 0;
    const r = await checkRobot(bot(MAC_B, { "settings.get": () => (read++, {}) }).link, MAC_A, fast);
    expect(r).toEqual({ kind: "other", mac: MAC_B, fw: "abc1234" });
    expect(read).toBe(0);
  });
  it("no answer is not a failure of the robot: the words name the other USB port, not Wi-Fi", async () => {
    const r = await checkRobot(bot(MAC_A, { hello: () => new Promise(() => {}) }).link, MAC_A, fast);
    expect(r).toEqual({ kind: "failed", message: SILENT });
    expect(SILENT).toMatch(/then try again\..*other USB socket.*UART or COM/);
    expect(SILENT).not.toMatch(/Wi-Fi/);
  });
  it("firmware without settings.get, and settings that make no sense, count as a contact with a note", async () => {
    expect(await checkRobot(bot(MAC_A, { "settings.get": err("unknown-command") }).link, MAC_A, fast)).toMatchObject({ kind: "ok", settings: null, note: expect.stringMatching(/older firmware.*Install again/) });
    expect(await checkRobot(bot(MAC_A, { "settings.get": () => ({ name: 3 }) }).link, MAC_A, fast)).toMatchObject({ kind: "ok", settings: null, note: expect.stringMatching(/couldn't be read/) });
  });
  it("a robot that was never set up says so", async () => {
    expect(await checkRobot(bot(MAC_A, {}, { unset: true }).link, MAC_A, fast)).toMatchObject({ kind: "ok", settings: null, note: expect.stringMatching(/isn't set up yet/) });
  });
  it("a closed link is a plain message", async () => {
    const { link } = bot();
    await link.close();
    expect(await checkRobot(link, MAC_A, fast)).toEqual({ kind: "failed", message: "The robot was unplugged. Plug it in and try again." });
  });
});

describe("sendSettings", () => {
  it("sends only the four fields, inside the robot's limits, and gives back what the robot now holds", async () => {
    const b = bot();
    const r = await sendSettings(b.link, MAC_A, { name: "  Rosie  ", nod: { min: 0, max: 180, every: 5 }, ...({ features: ["clock"], device: "x", pins: {} } as object) }, fast);
    expect(b.sent).toEqual([{ name: "Rosie", nod: { min: 70, max: 110, every: 5 } }]);
    expect(r).toMatchObject({ kind: "ok", values: { name: "Rosie", nod: { min: 70, max: 110, every: 5 } } });
    expect(b.state.device).toBe(KEY);
  });
  it("a MAC mismatch refuses, and nothing reaches the other robot", async () => {
    const b = bot(MAC_B);
    expect(await sendSettings(b.link, MAC_A, { name: "Rosie" }, fast)).toEqual({ kind: "other", mac: MAC_B, fw: "abc1234" });
    expect(b.sent).toEqual([]);
    expect(b.state.name).toBe("Clocky");
  });
  it("a refusal or a failed save is a plain message, and counts as not changed", async () => {
    for (const [code, text] of [["save-failed", /couldn't save/], ["bad-value", /refused/], ["not-set-up", /isn't set up yet/], ["unknown-command", /older firmware/]] as const) {
      expect(await sendSettings(bot(MAC_A, { "settings.set": err(code) }).link, MAC_A, { blink: 9 }, fast), code).toEqual({ kind: "failed", message: expect.stringMatching(text) });
    }
  });
  it("a failed save does not claim that nothing happened: the robot erases its settings before it writes them", async () => {
    const r = await sendSettings(bot(MAC_A, { "settings.set": err("save-failed") }).link, MAC_A, { blink: 9 }, fast);
    expect(r).toEqual({ kind: "failed", message: "The robot couldn't save the change. Leave it plugged in and press Apply over USB again. If it restarts before a save works, its settings may be gone: install it again from the build guide." });
  });
  it("no reply to the change is reported as unknown, not as done and not as refused", async () => {
    const r = await sendSettings(bot(MAC_A, { "settings.set": () => new Promise(() => {}) }).link, MAC_A, { blink: 9 }, { ...fast, setMs: 20 });
    expect(r).toEqual({ kind: "failed", message: "The robot didn't confirm the change, so it may or may not have it. Press Check over USB to see." });
  });
  it("nothing to change sends nothing", async () => {
    const b = bot();
    expect(await sendSettings(b.link, MAC_A, { name: "   " }, fast)).toMatchObject({ kind: "failed" });
    expect(b.sent).toEqual([]);
  });
});
