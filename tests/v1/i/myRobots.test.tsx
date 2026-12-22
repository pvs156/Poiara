// @vitest-environment jsdom
/** "My robots": the cards, what they may claim, and changing one robot over USB without touching another. */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act } from "react";
import { readFileSync, readdirSync } from "node:fs";
import { MyRobots } from "@/ui/robots/MyRobots";
import { ext } from "@/ui/ext/streams/i";
import { useDevices } from "@/stores/devices";
import { WRITE_ERROR } from "@/stores/kit";
import { EMPTY_DEVICES, type DeviceRecord } from "@/devices/types";
import { backupText } from "@/devices/backup";
import { SILENT } from "@/devices/usb";
import { useProject } from "@/model/store";
import { fakeSerialPort } from "@/flash/fakeDevice";
import { releaseLink } from "@/flash/linkSession";
import { mount, click, change, type Mounted } from "../_kit/render";
import { openDesign } from "../_kit/screens";
import { KEY, LATER, LONDON, MAC_A, MAC_B, NODDER, POD, robot, settingsOf } from "./fixtures";

const g = globalThis as Record<string, unknown>;
const NOT_CONNECTED = "Not connected. Showing what was last installed or read.";
type Bot = { port: ReturnType<typeof fakeSerialPort>; sent: Record<string, unknown>[]; state: Record<string, unknown> };
/** A robot on USB that really keeps what it is sent. */
function bot(mac: string, over: Record<string, unknown> = {}, handlers: Record<string, (a: unknown) => unknown> = {}): Bot {
  const sent: Record<string, unknown>[] = [];
  const state: Record<string, unknown> = { ...settingsOf(POD), server: "https://poiara.example", device: KEY, ...over };
  const port = fakeSerialPort({ "settings.get": () => state, "settings.set": (a) => (sent.push(a as Record<string, unknown>), Object.assign(state, a), { name: state.name, tz: state.tz, blink: state.blink, nod: state.nod }), ...handlers }, { hello: { mac, fw: "abc1234" } });
  return { port, sent, state };
}
const plug = (allowed: Bot[], picked: Bot | null = allowed.at(-1) ?? null) => (g.__poiaraTestSerial = { allowed: allowed.map((b) => b.port), picked: picked?.port ?? null });

let m: Mounted | null = null;
const show = async (devices: DeviceRecord[]) => {
  useDevices.getState().setData({ devices, pending: null });
  m = await mount(<MyRobots onClose={() => {}} />);
};
const card = (suffix: string) => [...m!.host.querySelectorAll("article")].find((a) => a.querySelector("h3")?.parentElement?.textContent?.includes(suffix)) as HTMLElement;
const button = (root: Element, name: string | RegExp) => [...root.querySelectorAll("button")].find((b) => (typeof name === "string" ? b.textContent === name : name.test(b.textContent ?? ""))) as HTMLButtonElement;
const until = async (ok: () => unknown) => {
  for (let i = 0; i < 200 && !ok(); i++) await act(async () => void (await new Promise((r) => setTimeout(r, 5))));
  expect(ok(), m!.host.textContent ?? "").toBeTruthy();
};
const type = (el: Element | null, value: string) => change(() => {
  const input = el as HTMLInputElement | HTMLSelectElement;
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), "value")!.set!.call(input, value);
  input.dispatchEvent(new Event(input.tagName === "SELECT" ? "change" : "input", { bubbles: true }));
});
const field = (root: Element, label: string) => [...root.querySelectorAll("label")].find((l) => l.textContent?.startsWith(label))!.querySelector("input, select") as HTMLInputElement;
const stored = (mac: string) => useDevices.getState().data.devices.find((d) => d.mac === mac)!;
const check = async (suffix: string, done: string | RegExp = "Read just now") => {
  await click(button(card(suffix), "Check over USB"));
  await until(() => (typeof done === "string" ? card(suffix).textContent!.includes(done) : done.test(card(suffix).textContent!)));
};

beforeEach(() => {
  openDesign(POD);
  useProject.getState().rename(useProject.getState().openId, "Clocky");
  vi.stubGlobal("confirm", () => true);
});
afterEach(async () => {
  await m?.unmount();
  m = null;
  await releaseLink();
  delete g.__poiaraTestSerial;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  useDevices.getState().setData(EMPTY_DEVICES);
});

describe("the dialog", () => {
  it("is a top-bar item of stream I", () => {
    expect(ext.topbar?.map((t) => t.id)).toEqual(["robots"]);
  });
  it("with no robots it says how one gets here, and that this is saved in this browser only", async () => {
    await show([]);
    expect(m!.host.textContent).toContain("No robots yet");
    expect(m!.host.textContent).toContain("Saved in this browser only");
    expect(m!.host.textContent).toContain("Looking for a design you saved? Those are under My bots.");
  });
  it("without Web Serial it says why the USB buttons are off, and still shows the cards", async () => {
    await show([robot()]);
    expect(m!.host.textContent).toContain("needs Chrome or Edge on a computer");
    expect(button(card("E4F5"), "Check over USB").disabled).toBe(true);
    expect(card("E4F5").textContent).toContain(NOT_CONNECTED);
  });
  it("a save the browser refused is shown, never hidden", async () => {
    await show([robot()]);
    await change(() => useDevices.setState({ writeError: WRITE_ERROR }));
    expect(m!.host.querySelector('[role="alert"]')!.textContent).toBe(WRITE_ERROR);
  });
});

describe("a card", () => {
  it("shows nickname, suffix, design, firmware, install date, last contact and the robot's own address", async () => {
    await show([robot(MAC_A), robot(MAC_B, POD, { nickname: "Rosie", ownAddress: false })]);
    const a = card("E4F5");
    expect(a.querySelector("h3")!.textContent).toBe("Clocky");
    expect(a.textContent).toMatch(/Firmwareabc1234/);
    expect(a.textContent).toMatch(/Last contact.*2026.*over USB/);
    expect(a.querySelector('a[href="http://poiara-e4f5.local"]')).not.toBeNull();
    expect(a.textContent).toContain("Reminders are kept on the robot");
    const b = card("0A1B");
    expect(b.querySelector("h3")!.textContent).toBe("Rosie");
    expect(b.textContent).not.toContain(".local");
  });
  it("keeps the three states apart: editing the open draft changes Pending, and Installed stays deep-equal", async () => {
    // The design has a zone of its own, so the answer does not depend on where this test runs.
    const zoned = { ...POD, behavior: { timeZone: "America/New_York", rules: [] } };
    await change(() => useProject.getState().set({ behavior: zoned.behavior }));
    await show([robot(MAC_A, zoned, { designId: useProject.getState().openId })]);
    expect(card("E4F5").textContent).toContain("Nothing pending");
    const before = JSON.stringify(stored(MAC_A));
    const { shell } = useProject.getState().project;
    await change(() => useProject.getState().set({ shell: { ...shell, params: { ...shell.params, width: shell.params.width + 5 } } }));
    const c = card("E4F5");
    expect([...c.querySelectorAll("h4")].map((h) => h.textContent)).toEqual(["Saved", "Installed", "Pending"]);
    expect(c.textContent).not.toContain("Nothing pending");
    expect(c.textContent).toContain(`Width: ${shell.params.width} mm → ${shell.params.width + 5} mm`);
    expect(c.textContent).toContain("needs rewiring or reprinting, then a full install");
    expect(JSON.stringify(stored(MAC_A))).toBe(before);
  });
  it("an install is not shown as an edit of the design", async () => {
    await show([robot(MAC_A, POD, { designId: useProject.getState().openId })]);
    await change(() => useProject.getState().markInstalled(useProject.getState().openId, LATER));
    expect(card("E4F5").textContent).toMatch(/Your design Clocky, last saved .*2026/);
    expect(card("E4F5").textContent).not.toContain("last edited");
  });
  it("outlives its design: the installed copy is still shown", async () => {
    await show([robot(MAC_A, POD, { designId: "gone", designName: "Old clock" })]);
    expect(card("E4F5").textContent).toContain("Old clock");
    expect(card("E4F5").textContent).toContain("no longer in this browser");
    expect(card("E4F5").textContent).toContain("Pod");
  });
  it("Remove asks first, says the robot is unchanged, and removes only that card", async () => {
    const asked: string[] = [];
    vi.stubGlobal("confirm", (t: string) => (asked.push(t), asked.length > 1));
    await show([robot(MAC_A), robot(MAC_B)]);
    await click(button(card("E4F5"), "Remove from My robots"));
    expect(asked[0]).toMatch(/Remove Clocky \(E4F5\).*The robot itself is unchanged/);
    expect(useDevices.getState().data.devices).toHaveLength(2);
    await click(button(card("E4F5"), "Remove from My robots"));
    expect(useDevices.getState().data.devices.map((d) => d.mac)).toEqual([MAC_B]);
  });
});

describe("Check over USB", () => {
  it("reads the robot, updates the contact and the reading, and says connected only while the link is open", async () => {
    const a = bot(MAC_A);
    plug([a]);
    await show([robot(MAC_A), robot(MAC_B)]);
    await check("E4F5");
    expect(card("E4F5").textContent).toContain("Connected over USB right now.");
    expect(card("0A1B").textContent).toContain(NOT_CONNECTED);
    expect(stored(MAC_A).lastRead!.settings).toEqual(settingsOf(POD));
    expect(stored(MAC_A).lastContactAt! > LATER || stored(MAC_A).lastContactAt! !== robot().lastContactAt).toBe(true);
    expect(JSON.stringify(useDevices.getState().data)).not.toContain(KEY);
    await change(() => a.port.unplug());
    await until(() => card("E4F5").textContent!.includes(NOT_CONNECTED));
  });
  it("another robot is refused by name, and neither record changes", async () => {
    plug([bot(MAC_B)]);
    await show([robot(MAC_A), robot(MAC_B, POD, { nickname: "Rosie" })]);
    const before = JSON.stringify(useDevices.getState().data);
    await check("E4F5", "The robot plugged in is Rosie (0A1B), not Clocky (E4F5).");
    expect(JSON.stringify(useDevices.getState().data)).toBe(before);
    expect(button(card("E4F5"), "Add it to My robots")).toBeUndefined();
  });
  it("a robot that is not in the list is refused, with an offer to add it", async () => {
    plug([bot(MAC_B, { name: "Stranger" })]);
    await show([robot(MAC_A)]);
    await check("E4F5", "isn't in My robots");
    expect(useDevices.getState().data.devices).toHaveLength(1);
    await click(button(card("E4F5"), "Add it to My robots"));
    await until(() => card("0A1B"));
    expect(card("0A1B").querySelector("h3")!.textContent).toBe("Stranger");
    expect(stored(MAC_B)).toMatchObject({ installed: null, designId: null });
    expect(card("0A1B").textContent).toContain("Not installed from this browser");
  });
  it("Choose another robot opens the picker and checks the one picked", async () => {
    const [a, b] = [bot(MAC_A), bot(MAC_B)];
    plug([a], b);
    await show([robot(MAC_A), robot(MAC_B)]);
    await check("0A1B", "The robot plugged in is Clocky (E4F5)");
    await click(button(card("0A1B"), "Choose another robot"));
    await until(() => card("0A1B").textContent!.includes("Connected over USB right now."));
    expect(card("E4F5").textContent).toContain(NOT_CONNECTED);
  });
  it("closing the picker changes nothing and shows no error", async () => {
    plug([], null);
    await show([robot(MAC_A)]);
    await click(button(card("E4F5"), "Choose another robot"));
    await until(() => !button(card("E4F5"), "Check over USB").disabled);
    expect(m!.host.querySelector('[role="alert"]')).toBeNull();
  });
  it("a robot still in its Wi-Fi setup is explained, not reported as broken", async () => {
    vi.useFakeTimers();
    try {
      plug([bot(MAC_A, {}, { hello: () => new Promise(() => {}) })]);
      await show([robot(MAC_A)]);
      await click(button(card("E4F5"), "Check over USB"));
      await act(async () => void (await vi.advanceTimersByTimeAsync(12_000)));
      expect(card("E4F5").textContent).toContain(SILENT);
      expect(card("E4F5").textContent).toContain(NOT_CONNECTED);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("Changed on the robot since install", () => {
  it("lists each field; Keep copies them into the record and sends nothing", async () => {
    const a = bot(MAC_A, { name: "Bob", blink: 9 });
    plug([a]);
    await show([robot(MAC_A)]);
    await check("E4F5", "Changed on the robot since install");
    expect(card("E4F5").textContent).toContain("Name: Clocky → Bob");
    expect(card("E4F5").textContent).toContain("Blink: every 5 s → every 9 s");
    await click(button(card("E4F5"), "Keep the robot's values"));
    expect(stored(MAC_A)).toMatchObject({ overrides: { name: "Bob", blink: 9 }, nickname: "Bob" });
    expect(card("E4F5").textContent).not.toContain("Changed on the robot since install");
    expect(a.sent).toEqual([]);
  });
  it("Replace them sends back only the changed fields", async () => {
    const a = bot(MAC_A, { name: "Bob" });
    plug([a]);
    await show([robot(MAC_A)]);
    await check("E4F5", "Changed on the robot since install");
    await click(button(card("E4F5"), "Replace them"));
    await until(() => a.sent.length && !card("E4F5").textContent!.includes("Changed on the robot since install"));
    expect(a.sent).toEqual([{ name: "Clocky" }]);
  });
});

describe("Apply over USB", () => {
  const open = async (suffix: string) => {
    await click(button(card(suffix), "Change settings"));
    return card(suffix).querySelector("form")!;
  };
  it("two robots: a name applied to one changes only that record and only that robot", async () => {
    const [a, b] = [bot(MAC_A), bot(MAC_B)];
    plug([a], b);
    await show([robot(MAC_A), robot(MAC_B)]);
    const other = JSON.stringify(stored(MAC_B));
    const form = await open("E4F5");
    expect(button(form, "Apply over USB").disabled).toBe(true);
    await type(field(form, "Name"), "Rosie");
    expect(a.sent).toEqual([]); // typing sends nothing
    await click(button(form, "Apply over USB"));
    await until(() => card("E4F5").querySelector("h3")!.textContent === "Rosie");
    expect(a.sent).toEqual([{ name: "Rosie" }]);
    expect(a.state).toMatchObject({ name: "Rosie", device: KEY, features: ["clock", "face"], pins: settingsOf(POD).pins });
    expect(b.sent).toEqual([]);
    expect(b.state.name).toBe("Clocky");
    expect(JSON.stringify(stored(MAC_B))).toBe(other);
    expect(stored(MAC_A).overrides).toEqual({ name: "Rosie" });
    expect(stored(MAC_A).installed).toEqual(robot(MAC_A).installed);
  });
  it("a MAC mismatch refuses, sends nothing and writes nothing", async () => {
    const b = bot(MAC_B);
    plug([b]);
    await show([robot(MAC_A), robot(MAC_B)]);
    const before = JSON.stringify(useDevices.getState().data);
    const form = await open("E4F5");
    await type(field(form, "Name"), "Rosie");
    await click(button(form, "Apply over USB"));
    await until(() => card("E4F5").textContent!.includes("not Clocky (E4F5). Nothing was changed."));
    expect(b.sent).toEqual([]);
    expect(JSON.stringify(useDevices.getState().data)).toBe(before);
    expect(field(card("E4F5"), "Name").value).toBe("Rosie"); // what was typed is not lost
  });
  it("time zone by name, blink, and nod for a robot that nods", async () => {
    const a = bot(MAC_A, settingsOf(NODDER));
    plug([a]);
    await show([robot(MAC_A, NODDER), robot(MAC_B, POD)]);
    const form = await open("E4F5");
    expect(field(form, "Time zone").value).toBe("America/New_York");
    await type(field(form, "Time zone"), "Europe/London");
    await type(field(form, "Blink every"), "9");
    await type(field(form, "Nod from"), "80");
    await type(field(form, "Nod to"), "100");
    await click(button(form, "Apply over USB"));
    await until(() => a.sent.length === 1 && stored(MAC_A).overrides.tz);
    expect(a.sent).toEqual([{ tz: LONDON, blink: 9, nod: { min: 80, max: 100, every: 0 } }]);
    expect(stored(MAC_A)).toMatchObject({ zone: "Europe/London", overrides: { tz: LONDON } });
    const pod = await open("0A1B");
    expect(pod.textContent).toContain("has no nodding head");
  });
  it("values the robot can't take are explained, and can't be sent", async () => {
    plug([bot(MAC_A)]);
    await show([robot(MAC_A)]);
    const form = await open("E4F5");
    await type(field(form, "Blink every"), "90");
    expect(form.textContent).toContain("Blink is 1 to 60 seconds.");
    expect(button(form, "Apply over USB").disabled).toBe(true);
    await type(field(form, "Blink every"), "5");
    await type(field(form, "Name"), "  ");
    expect(form.textContent).toContain("Give the robot a name.");
  });
  it("a refusal from the robot is shown, and the record does not change", async () => {
    plug([bot(MAC_A, {}, { "settings.set": () => { throw Object.assign(new Error("x"), { code: "save-failed" }); } })]);
    await show([robot(MAC_A)]);
    const before = JSON.stringify(stored(MAC_A));
    const form = await open("E4F5");
    await type(field(form, "Name"), "Rosie");
    await click(button(form, "Apply over USB"));
    await until(() => card("E4F5").textContent!.includes("couldn't save the change"));
    expect(JSON.stringify(stored(MAC_A))).toBe(before);
  });
});

describe("Backup and restore", () => {
  const restore = async (text: string) => {
    const input = card("E4F5").querySelector('input[type="file"]') as HTMLInputElement;
    Object.defineProperty(input, "files", { value: [new File([text], "b.json", { type: "application/json" })], configurable: true });
    await change(() => void input.dispatchEvent(new Event("change", { bubbles: true })));
    await until(() => /Loaded|not a Poiara settings backup/.test(card("E4F5").textContent!));
  };
  it("the download is off until the robot was read, then holds what was read, without key or server", async () => {
    const blobs: Blob[] = [];
    vi.spyOn(URL, "createObjectURL").mockImplementation((b) => (blobs.push(b as Blob), "blob:x"));
    plug([bot(MAC_A, { name: "Bob" })]);
    await show([robot(MAC_A)]);
    await click(button(card("E4F5"), "Change settings"));
    expect(button(card("E4F5"), "Download settings backup").disabled).toBe(true);
    await check("E4F5");
    await click(button(card("E4F5"), "Download settings backup"));
    const text = await new Promise<string>((done) => { const r = new FileReader(); r.onload = () => done(String(r.result)); r.readAsText(blobs[0]); });
    expect(JSON.parse(text).settings.name).toBe("Bob");
    expect(text).not.toMatch(/"device"|"server"/);
  });
  it("a restore fills the form, and only the press sends name, time zone, blink and nod", async () => {
    const a = bot(MAC_A);
    plug([a]);
    await show([robot(MAC_A)]);
    await click(button(card("E4F5"), "Change settings"));
    const file = backupText({ ...robot(MAC_A), nickname: "Rosie", lastRead: { settings: { ...settingsOf(POD, "Rosie", LONDON), blink: 9 }, at: LATER } }, LATER)!;
    await restore(file);
    expect(field(card("E4F5"), "Name").value).toBe("Rosie");
    expect(a.sent).toEqual([]);
    await click(button(card("E4F5"), "Apply over USB"));
    await until(() => a.sent.length === 1 && stored(MAC_A).overrides.name);
    expect(a.sent).toEqual([{ name: "Rosie", tz: LONDON, blink: 9, nod: { min: 70, max: 110, every: 0 } }]);
    expect(a.state).toMatchObject({ device: KEY, features: ["clock", "face"] });
  });
  describe("settings from before the last install", () => {
    const before = { settings: { ...settingsOf(POD, "Rosie", LONDON), blink: 9 }, at: LATER };
    const NAME = /^Settings from before the last install/;
    const part = () => [...card("E4F5").querySelectorAll("section")].find((s) => NAME.test(s.getAttribute("aria-label") ?? ""))!;
    it("load into the form, and only the press sends them", async () => {
      const a = bot(MAC_A);
      plug([a]);
      await show([robot(MAC_A, POD, { backup: before })]);
      await click(button(card("E4F5"), "Change settings"));
      expect(part().textContent).toMatch(/before the last install \(.*2026.*\)/);
      expect(part().textContent).toContain("Rosie");
      await click(button(part(), "Load"));
      expect(field(card("E4F5"), "Name").value).toBe("Rosie");
      expect(card("E4F5").textContent).toContain("Loaded the settings from before the last install. Nothing is sent until you press Apply over USB.");
      expect(a.sent).toEqual([]);
      await click(button(card("E4F5"), "Apply over USB"));
      await until(() => stored(MAC_A).overrides.name);
      expect(a.sent).toEqual([{ name: "Rosie", tz: LONDON, blink: 9, nod: { min: 70, max: 110, every: 0 } }]);
      expect(stored(MAC_A)).toMatchObject({ nickname: "Rosie", backup: before });
    });
    it("download as a file that Restore takes, without a USB check first", async () => {
      const blobs: Blob[] = [];
      vi.spyOn(URL, "createObjectURL").mockImplementation((b) => (blobs.push(b as Blob), "blob:x"));
      await show([robot(MAC_A, POD, { backup: before })]);
      await click(button(card("E4F5"), "Change settings"));
      await click(button(part(), "Download"));
      const text = await new Promise<string>((done) => { const r = new FileReader(); r.onload = () => done(String(r.result)); r.readAsText(blobs[0]); });
      await restore(text);
      expect(field(card("E4F5"), "Name").value).toBe("Rosie");
    });
    it("are not offered when there are none", async () => {
      await show([robot(MAC_A)]);
      await click(button(card("E4F5"), "Change settings"));
      expect(part()).toBeUndefined();
    });
  });
  it("a wrong file is refused in plain words", async () => {
    await show([robot(MAC_A)]);
    await click(button(card("E4F5"), "Change settings"));
    await restore("hello");
    expect(card("E4F5").textContent).toContain("This file is not a Poiara settings backup.");
  });
});

describe("the words", () => {
  it('src/ui/robots never says "Synced", nor claims a physical test', () => {
    for (const f of [...readdirSync("src/ui/robots").map((n) => `src/ui/robots/${n}`), ...readdirSync("src/devices").map((n) => `src/devices/${n}`)]) {
      const src = readFileSync(f, "utf8");
      expect(src, f).not.toMatch(/synced/i);
      expect(src, f).not.toMatch(/\b(Tested|Verified|Qualified)\b/);
    }
  });
});
