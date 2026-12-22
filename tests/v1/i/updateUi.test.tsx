// @vitest-environment jsdom
/** Updating from the guide and from a robot's card: what is said before the press, refusals, checks, and recovery. */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, type ReactElement } from "react";
import { createHash } from "node:crypto";
import type { Check } from "@/feasibility/types";

const spy = vi.hoisted(() => ({ events: [] as { designId: string; mac: string | null; revision: string }[], checks: [] as unknown[], manifest: null as unknown }));
vi.mock("@/firmware/useFirmware", () => ({ useFirmware: () => ({ firmware: { manifest: spy.manifest }, state: "ready" }), loadFirmware: async () => null }));
vi.mock("@/ui/ext/streams/b", () => ({ ext: { on: { "install:succeeded": (p: (typeof spy.events)[number]) => spy.events.push(p) } } }));
vi.mock("@/feasibility/checks/g", () => ({ checks: [() => spy.checks as Check[]] }));

import { InstallPanel } from "@/ui/robots/InstallPanel";
import { MyRobots, MyRobotsButton } from "@/ui/robots/MyRobots";
import { useInstalling } from "@/ui/robots/installing";
import { ext } from "@/ui/ext/streams/i";
import { useDevices, DEVICES_KEY } from "@/stores/devices";
import { DevicesStateSchema, EMPTY_DEVICES } from "@/devices/types";
import { useProject } from "@/model/store";
import { sha256Hex } from "@/firmware/manifest";
import { decodeSettings, encodeSettings, settingsFor } from "@/firmware/settings";
import { designSnapshot } from "@/model/v1/revision";
import { fakeSerialPort } from "@/flash/fakeDevice";
import { releaseLink } from "@/flash/linkSession";
import { mount, click, change, type Mounted } from "../_kit/render";
import { openDesign, prepareBrowser } from "../_kit/screens";
import { KEY, LONDON, MAC_A, MAC_B, POD, robot, settingsOf } from "./fixtures";

const g = globalThis as Record<string, unknown>;
const BIN = new Uint8Array([1, 2, 3, 4]);
const BLANK = new Uint8Array(4096).fill(0xff);
const OWN = { name: "Rosie", tz: LONDON, blink: 9, nod: { min: 80, max: 100, every: 60 } };
/** The settings a robot has that its owner changed on it. */
const onBot = () => encodeSettings({ ...settingsFor(POD, OWN), device: KEY });
let flashMem: Map<number, Uint8Array>;
let writes = 0;
const written = () => decodeSettings(flashMem.get(0x310000)!)!;
/** The board the installer talks to; it keeps what is written. */
const board = (over: object = {}, settings: Uint8Array = BLANK) => {
  flashMem = new Map([[0x310000, settings]]);
  writes = 0;
  g.__poiaraTestLoader = () => ({
    main: async () => "ESP32-S3 (QFN56) (revision v0.2)",
    readFlash: async (a: number, n: number) => flashMem.get(a)!.slice(0, n),
    writeFlash: async (o: { fileArray: { data: Uint8Array; address: number }[] }) => {
      writes++;
      for (const f of o.fileArray) flashMem.set(f.address, f.data);
    },
    after: async () => {},
    disconnect: async () => {},
    mac: async () => "a0:b1:c2:d3:e4:f5",
    flashBytes: async () => 8 * 1024 * 1024,
    md5: async (a: number) => createHash("md5").update(flashMem.get(a)!).digest("hex"),
    ...over,
  });
};
/** The restarted bot on USB. */
const bot = (hello: object = {}, readOnly = false) => (g.__poiaraTestSerial = fakeSerialPort({}, { hello: { mac: MAC_A, fw: "abc1234", ...hello }, readOnly }));

let m: Mounted;
const text = () => m.host.textContent ?? "";
const button = (name: string | RegExp, root: Element = m.host) => [...root.querySelectorAll("button")].find((b) => (typeof name === "string" ? b.textContent === name : name.test(b.textContent ?? ""))) as HTMLButtonElement;
const until = async (ok: () => unknown) => {
  for (let i = 0; i < 400 && !ok(); i++) await act(async () => void (await new Promise((r) => setTimeout(r, 10))));
  expect(ok(), text()).toBeTruthy();
};
const show = async (el: ReactElement) => void (m = await mount(el));
const list = (name: string) => [...m.host.querySelectorAll(`ul[aria-label="${name}"] li`)].map((li) => li.textContent);
const box = () => m.host.querySelector('input[type="checkbox"]') as HTMLInputElement;
const install = async (name: string | RegExp = "Install to my bot") => {
  await click(button(name));
  await until(() => !/Installing…/.test(text()));
};
const data = () => useDevices.getState().data;
/** What a reload does to the store: only what was saved, read back through the schema. */
const reload = async () => {
  await m.unmount();
  useInstalling.setState(useInstalling.getInitialState());
  const saved = DevicesStateSchema.parse(JSON.parse(JSON.stringify(data())));
  useDevices.getState().setData(EMPTY_DEVICES);
  useDevices.getState().setData(saved);
};
const known = (over = {}) => useDevices.getState().setData({ devices: [robot(MAC_A, POD, { designId: useProject.getState().openId, designName: "Clocky", ...over })], pending: null });

beforeEach(async () => {
  prepareBrowser();
  vi.stubGlobal("confirm", () => true);
  Object.defineProperty(navigator, "serial", { value: {}, configurable: true });
  const sha256 = await sha256Hex(BIN);
  const images = [["bootloader", 0], ["partitions", 0x8000], ["app", 0x10000]].map(([name, offset]) => ({ name, offset, file: `v/${name}.bin`, sha256 }));
  spy.manifest = { version: "abc1234", coreVersion: "3", builtAt: "x", settingsOffset: 0x310000, sourceFiles: ["ident_core.h"], images, notes: ["It blinks better."] };
  spy.events.length = 0;
  spy.checks = [];
  vi.stubGlobal("fetch", async (u: string) => (String(u).endsWith("manifest.json") ? new Response(JSON.stringify(spy.manifest)) : new Response(BIN)));
  useDevices.getState().setData(EMPTY_DEVICES);
  useInstalling.setState(useInstalling.getInitialState());
  openDesign(POD);
  useProject.getState().rename(useProject.getState().openId, "Clocky");
  board();
});
afterEach(async () => {
  await m.unmount();
  await releaseLink();
  vi.unstubAllGlobals();
  for (const k of ["__poiaraTestLoader", "__poiaraTestSerial"]) delete g[k];
  delete (navigator as unknown as { serial?: unknown }).serial;
});

describe("before the button: what will change", () => {
  const FOUR = "Its name, time zone, blink and nod";
  const CHANGED = "Its name, time zone, blink or nod, if you changed them on the bot";
  it("two lists that follow the keep box, and the old sentence stays", async () => {
    await show(<InstallPanel />);
    expect(text()).toContain("This replaces settings changed on the bot.");
    expect(box().checked).toBe(false);
    expect(list("Replaced")).toEqual(["The firmware", "Features and pins, from your design", FOUR]);
    expect(list("Kept")).toEqual(["Wi-Fi", "Reminders", "The bot's key"]);
    await click(box());
    expect(text()).toContain("This replaces settings changed on the bot.");
    expect(list("Replaced")).toEqual(["The firmware", "Features and pins, from your design"]);
    expect(list("Kept")).toEqual(["Wi-Fi", "Reminders", "The bot's key", CHANGED]);
  });
  it("says that a robot this browser did not install keeps all four: there is nothing to compare them with", async () => {
    await show(<InstallPanel />);
    const line = "On a robot this browser didn't install, all four stay.";
    expect(text()).not.toContain(line);
    await click(box());
    expect(text()).toContain(line);
    await change(() => known());
    expect(text()).not.toContain(line);
  });
  it("the box is ticked for a design whose robot is known, and the bot's own values stay", async () => {
    known();
    board({}, onBot());
    await show(<InstallPanel />);
    expect(box().checked).toBe(true);
    await install();
    expect(written()).toMatchObject({ ...OWN, features: ["clock", "face"], device: KEY });
    expect(data().devices[0]).toMatchObject({ nickname: "Rosie", overrides: OWN, backup: { settings: { name: "Rosie" } } });
    expect(JSON.stringify(data())).not.toContain(KEY);
    expect(text()).not.toContain("The settings it had before"); // it still has them
  });
  it("unticked, the design's values go on, and the browser forgets the robot's own", async () => {
    known({ overrides: OWN, nickname: "Rosie" });
    board({}, onBot());
    await show(<InstallPanel />);
    await click(box());
    await install();
    expect(written()).toMatchObject({ name: "Clocky", blink: 5, nod: { min: 70, max: 110, every: 0 } });
    expect(data().devices[0]).toMatchObject({ nickname: "Clocky", overrides: {}, backup: { settings: { name: "Rosie" } } });
    // unticked by mistake: the way back is named, and it is there
    expect(text()).toContain("The settings it had before are saved in My robots, under Change settings.");
    await m.unmount();
    await show(<MyRobots onClose={() => {}} />);
    await click(button("Change settings"));
    await click(button("Load"));
    expect((m.host.querySelector('input[type="text"]') as HTMLInputElement).value).toBe("Rosie");
  });
  it("with the box untouched for a new design, it says that a robot from My robots keeps its own", async () => {
    known({ designId: "another" });
    await show(<InstallPanel />);
    expect(box().checked).toBe(false);
    expect(text()).toContain("A robot that is already in My robots keeps what you changed on it.");
    // The list does not say the opposite of the line below it.
    expect(list("Replaced")).toContain(`${FOUR}, unless the robot is in My robots`);
    expect(list("Replaced")).not.toContain(FOUR);
    await click(box());
    await click(box());
    expect(text()).not.toContain("already in My robots keeps");
    expect(list("Replaced")).toContain(FOUR);
  });
  it("shows the version, what is new, and that there is no earlier version", async () => {
    spy.manifest = { ...(spy.manifest as object), builtAt: "2026-12-20T12:00:00.000Z" };
    await show(<InstallPanel />);
    expect(text()).toMatch(/About this firmware \(version abc1234, built .*2026\)/);
    expect(text()).toContain("It blinks better.");
    expect(text()).toContain("No earlier version available yet.");
  });
  it("a blocking check turns the button off and is listed; one that doesn't block is not", async () => {
    spy.checks = [{ id: "g.behavior", group: "behavior", label: "Rules", status: "fail", detail: "Two rules run at 9:00.", blocks: true }, { id: "g.other", group: "behavior", label: "Quiet", status: "fail", detail: "Only a hint." }];
    openDesign({ ...POD, prompt: "a blocked one" });
    await show(<InstallPanel />);
    expect(button("Install to my bot").disabled).toBe(true);
    expect(text()).toContain("Rules: Two rules run at 9:00.");
    expect(text()).not.toContain("Only a hint.");
  });
});

describe("reinstalling a robot after its design changed", () => {
  const same = { zone: "America/New_York" };
  /** The design, renamed and moved to London. */
  const editDesign = () => {
    useProject.getState().rename(useProject.getState().openId, "Kitchen");
    useProject.getState().set({ behavior: { timeZone: "Europe/London", rules: [] } });
  };
  const pendingText = () => [...m.host.querySelectorAll(".robot-states section")].at(-1)!.textContent!;
  it("a robot nobody changed gets the new name and time zone, and then nothing is pending", async () => {
    known(same);
    board({}, encodeSettings({ ...settingsOf(POD), device: KEY }));
    editDesign();
    await show(<InstallPanel />);
    expect(box().checked).toBe(true);
    await install();
    expect(written()).toMatchObject({ name: "Kitchen", tz: LONDON, device: KEY });
    expect(data().devices[0]).toMatchObject({ nickname: "Kitchen", overrides: {}, zone: "Europe/London" });
    expect(spy.events).toMatchObject([{ timeZone: "Europe/London" }]);
    await m.unmount();
    await show(<MyRobots onClose={() => {}} />);
    expect(pendingText()).toContain("Nothing pending");
  });
  it("a robot with values of its own keeps them; the card says where they differ, and the event has the zone that was installed", async () => {
    known(same);
    board({}, encodeSettings({ ...settingsOf(POD, "Rosie", "JST-9"), device: KEY }));
    editDesign();
    await show(<InstallPanel />);
    await install();
    expect(written()).toMatchObject({ name: "Rosie", tz: "JST-9" });
    expect(data().devices[0].overrides).toEqual({ name: "Rosie", tz: "JST-9" });
    expect(spy.events).toMatchObject([{ timeZone: "Asia/Tokyo" }]);
    await m.unmount();
    await show(<MyRobots onClose={() => {}} />);
    expect(pendingText()).not.toContain("Nothing pending");
    expect(pendingText()).toContain("Name: the design has Kitchen, the robot keeps Rosie");
    expect(pendingText()).toContain("Time zone: the design has Europe/London, the robot keeps Asia/Tokyo");
    expect(pendingText()).toContain("Keep the settings I changed on the bot");
  });
});

describe("the board", () => {
  it.each([["another chip", { main: async () => "ESP32-C3 (QFN32)" }, /ESP32-C3 chip/], ["too little flash", { flashBytes: async () => 4 * 1024 * 1024 }, /4 MB of flash/]])("%s: the reason is shown, nothing is written, and nothing is pending", async (_w, over, reason) => {
    board(over);
    await show(<InstallPanel />);
    await install();
    expect(m.host.querySelector('[role="alert"]')!.textContent).toMatch(reason);
    expect(text()).toContain("Nothing was written.");
    expect(text()).not.toContain("Done.");
    expect([writes, data().pending, spy.events]).toEqual([0, null, []]);
  });
  it("is named after the press, and what can't be told reads not identified", async () => {
    await show(<InstallPanel />);
    await install();
    expect(text()).toContain("Board: ESP32-S3, 8 MB flash.");
    board({ flashBytes: undefined, main: async () => "" });
    await install(/install again/);
    expect(text()).toContain("Board: Chip not identified, flash size not identified.");
    expect(text()).toContain("Done.");
  });
});

describe("after the write", () => {
  it("written and checked, and the version the bot reports, are two lines", async () => {
    bot();
    await show(<InstallPanel />);
    await install();
    const lines = () => [...m.host.querySelectorAll(".fw-result li")].map((l) => l.textContent);
    expect(lines()[0]).toBe("Written and checked.");
    await until(() => lines()[1] === "The bot reported version abc1234.");
    expect(data().devices[0].reportedFirmware).toBe("abc1234");
    expect(text()).not.toMatch(/tested/i);
  });
  it("a loader that can't read back says so, and never says checked", async () => {
    board({ md5: undefined });
    await show(<InstallPanel />);
    await install();
    expect(text()).toContain("Done.");
    expect(text()).toContain("Written. It couldn't be read back, so it wasn't checked.");
    expect(text()).not.toContain("Written and checked");
  });
  it("a mismatch ends in an error, not Done, and stays pending", async () => {
    board({ md5: async () => "0".repeat(32) });
    await show(<InstallPanel />);
    await install();
    expect(m.host.querySelector('[role="alert"]')!.textContent).toContain("not what was sent");
    expect(text()).not.toContain("Done.");
    expect(data().pending).toMatchObject({ mac: MAC_A });
    expect([data().devices, spy.events]).toEqual([[], []]);
  });
  it("another version is shown as a mismatch", async () => {
    bot({ fw: "0ld0ld0" });
    await show(<InstallPanel />);
    await install();
    await until(() => text().includes("The bot reported version 0ld0ld0, not abc1234."));
  });
  it("another robot, or no answer, is not confirmed; asking again can confirm it", async () => {
    bot({ mac: MAC_B });
    await show(<InstallPanel />);
    await install();
    await until(() => text().includes("Another robot answered (0A1B) — not confirmed."));
    await releaseLink();
    bot({}, true);
    await click(button("Ask the bot again"));
    await until(() => text().includes("The bot did not answer yet — not confirmed."));
    await releaseLink();
    bot();
    await click(button("Ask the bot again"));
    await until(() => text().includes("The bot reported version abc1234."));
    expect(button("Ask the bot again")).toBeUndefined();
  });
});

describe("an install that is interrupted", () => {
  /** The write breaks halfway: the settings area is already blank. */
  const breaks = () => board({ writeFlash: async () => { flashMem.set(0x310000, BLANK); throw new Error("The device has been lost."); } }, onBot());
  it("is still pending after a reload; the steps show; Retry puts the robot's settings back and clears it", async () => {
    known();
    breaks();
    await show(<InstallPanel />);
    await install();
    expect(document.activeElement).toBe(m.host.querySelector(".fw-recovery"));
    expect(spy.events).toEqual([]);
    expect(data().pending).toMatchObject({ mac: MAC_A, version: "abc1234", keep: true, backup: { settings: { name: "Rosie" } } });
    expect(JSON.stringify(data())).not.toContain(KEY);
    await reload();
    await show(<InstallPanel />);
    expect(text()).toContain("The last install did not finish");
    expect(document.activeElement).toBe(document.body); // it takes the focus when it happens, not on every visit
    expect(text()).toContain("A name, time zone, blink or nod you changed on it is saved in this browser and goes back on it.");
    const steps = [...m.host.querySelectorAll(".fw-recovery ol li")].map((l) => l.textContent);
    expect(steps).toHaveLength(4);
    expect(steps.join(" ")).toMatch(/data.*Close other.*Hold BOOT.*tap RESET.*release BOOT.*Retry/i);
    board();
    await install("Retry");
    expect(written()).toMatchObject(OWN);
    expect(data().pending).toBeNull();
    expect(data().devices[0]).toMatchObject({ nickname: "Rosie", backup: { settings: { name: "Rosie" } } });
    expect(text()).not.toContain("did not finish");
    expect(text()).toContain("Done.");
    expect(spy.events).toHaveLength(1);
  });
  it("shows in My robots too, and Retry there installs the same design on that robot only", async () => {
    known();
    breaks();
    await show(<InstallPanel />);
    await install();
    await reload();
    const { shell } = useProject.getState().project;
    useProject.getState().set({ shell: { ...shell, params: { ...shell.params, width: shell.params.width + 5 } } });
    await show(<MyRobots onClose={() => {}} />);
    expect(text()).toContain("The last install did not finish");
    expect(text()).toContain("Clocky (E4F5)");
    board({ mac: async () => MAC_B });
    await install("Retry");
    expect(m.host.querySelector('[role="alert"]')!.textContent).toContain("0A1B");
    expect([writes, data().pending?.mac]).toEqual([0, MAC_A]);
    board();
    await install("Retry");
    expect(written()).toMatchObject(OWN);
    expect(data().pending).toBeNull();
    expect(data().devices[0].installed!.snapshot).toEqual(designSnapshot(POD));
    expect(text()).toContain("Done.");
  });
  it("a finished install on another robot leaves it pending", async () => {
    const pending = { mac: MAC_B, version: "v", startedAt: "2026-12-21T10:00:00.000Z" };
    useDevices.getState().setData({ devices: [], pending });
    await show(<InstallPanel />);
    await install();
    expect(data().pending).toEqual(pending);
  });
  it("one from which nothing can be retried still gives the steps, without a dead button; it can be dismissed", async () => {
    useDevices.getState().setData({ devices: [], pending: { mac: "", version: "v", startedAt: "2026-12-21T10:00:00.000Z" } });
    await show(<MyRobots onClose={() => {}} />);
    expect(text()).toContain("The last install did not finish");
    expect(button("Retry")).toBeUndefined();
    expect(text()).toContain("build guide");
    await click(button("Dismiss"));
    expect(data().pending).toBeNull();
  });
  it("leaving the page warns while writing, and only then", async () => {
    const Guard = ext.mount!;
    let go!: () => void;
    board({ writeFlash: () => new Promise<void>((r) => (go = r)) });
    await show(<><Guard /><InstallPanel /></>);
    const leaves = () => window.dispatchEvent(new Event("beforeunload", { cancelable: true }));
    expect(leaves()).toBe(true);
    await click(button("Install to my bot"));
    await until(() => go);
    expect(leaves()).toBe(false);
    expect(text()).not.toContain("did not finish"); // it is still running
    go();
    await until(() => text().includes("Done."));
    expect(leaves()).toBe(true);
  });
});

describe("an install outlives the screen it was started from", () => {
  const Guard = ext.mount!;
  /** The page: the top bar's button and stream I's mount, with the guide's install step or without it. */
  const page = (step: boolean) => <><Guard /><MyRobotsButton />{step && <InstallPanel />}</>;
  const body = () => document.body.textContent ?? "";
  const inPage = (name: string | RegExp) => button(name, document.body);
  const dialog = () => document.querySelector('dialog[open]') as HTMLElement | null;
  const status = () => document.querySelector(".fw-status") as HTMLElement | null;
  /** A board that stops at 40% until `go` or `fail` is called. */
  let go!: () => void;
  let fail!: () => void;
  const slow = (settings: Uint8Array = BLANK) => {
    go = undefined!;
    board({ writeFlash: (o: { fileArray: { data: Uint8Array; address: number }[]; reportProgress: (i: number, n: number, t: number) => void }) => new Promise<void>((ok, no) => {
      const total = o.fileArray.reduce((n, f) => n + f.data.length, 0);
      o.reportProgress(0, total * 0.4, total);
      go = () => { for (const f of o.fileArray) flashMem.set(f.address, f.data); ok(); };
      fail = () => { flashMem.set(0x310000, BLANK); no(new Error("The device has been lost.")); };
    }) }, settings);
  };
  const fromCard = async () => {
    known();
    bot();
    slow(onBot());
    await show(page(false));
    await click(inPage("My robots"));
    await click(inPage("Update or reinstall"));
    await until(() => inPage("Confirm and install"));
    await click(inPage("Confirm and install"));
    await until(() => go);
  };
  const closeDialog = () => click(dialog()!.querySelector('[aria-label="Close"]'));

  it("My robots closed while writing: the page and the button say so, at every width", async () => {
    await fromCard();
    expect(status()).toBeNull(); // the open dialog shows it
    await closeDialog();
    expect(dialog()).toBeNull();
    expect(inPage("My robots: installing 40%")).toBeDefined();
    expect(status()!.textContent).toContain("Installing Clocky: 40%");
    expect(status()!.textContent).toContain("Keep the bot plugged in");
    // opened again, the card still shows it
    await click(inPage("My robots: installing 40%"));
    expect(dialog()!.querySelector(".fw-panel")!.textContent).toContain("Installing… 40%");
    go();
    await until(() => dialog()!.querySelector(".fw-panel")?.textContent!.includes("The bot reported version abc1234."));
    expect(dialog()!.textContent).toContain("Done. The bot is restarting.");
  });
  it("finished while closed: the page says it is done, and the card has the result and the version line", async () => {
    await fromCard();
    await closeDialog();
    go();
    await until(() => status()?.textContent!.includes("Clocky is installed."));
    await until(() => data().devices[0].reportedFirmware === "abc1234");
    await click(button("Details", status()!));
    expect(status()).toBeNull();
    const panel = dialog()!.querySelector(".fw-panel")!;
    expect(panel.textContent).toContain("Done. The bot is restarting.");
    expect(panel.textContent).toContain("The bot reported version abc1234.");
    // seen now: closing it does not bring the notice back
    await closeDialog();
    expect(status()).toBeNull();
    await click(inPage("My robots"));
    expect(dialog()!.querySelector(".fw-panel")).toBeNull();
  });
  it("broken while closed: the page says so, and Details leads to the steps and Retry", async () => {
    await fromCard();
    await closeDialog();
    fail();
    await until(() => status()?.textContent!.includes("Installing Clocky did not finish."));
    await click(button("Details", status()!));
    expect(dialog()!.querySelectorAll(".fw-recovery")).toHaveLength(1);
    expect(inPage("Retry").disabled).toBe(false);
  });
  it("the notice can be hidden", async () => {
    await fromCard();
    await closeDialog();
    expect(button("Hide", status()!)).toBeUndefined(); // not while it writes
    go();
    await until(() => status()?.textContent!.includes("is installed."));
    await click(button("Hide", status()!));
    expect(status()).toBeNull();
  });
  it("leaving the guide's step mid-install keeps the result, there and in My robots", async () => {
    bot();
    slow();
    await show(page(true));
    await click(button("Install to my bot"));
    await until(() => go);
    expect(status()).toBeNull(); // the step shows it
    await m.rerender(page(false));
    expect(status()!.textContent).toContain("Installing Clocky: 40%");
    go();
    await until(() => status()?.textContent!.includes("Clocky is installed."));
    await until(() => data().devices[0].reportedFirmware === "abc1234");
    await click(button("Details", status()!));
    expect(dialog()!.textContent).toContain("Written and checked.");
    expect(dialog()!.textContent).toContain("The bot reported version abc1234.");
    await closeDialog();
    // back in the guide
    await m.rerender(page(true));
    expect(text()).toContain("Done. The bot is restarting — go to the next step.");
    expect(text()).toContain("The bot reported version abc1234.");
    expect(button("Installed ✓ — install again")).toBeDefined();
  });
  it("a result the guide's step showed is not announced again elsewhere", async () => {
    await show(page(true));
    await install();
    await m.rerender(page(false));
    expect(status()).toBeNull();
    await click(inPage("My robots"));
    expect(dialog()!.textContent).not.toContain("Done.");
  });
  it("another design's step does not show this design's result", async () => {
    await show(page(true));
    await install();
    await change(() => void useProject.getState().newDesign("another one"));
    expect(body()).not.toContain("Done. The bot is restarting");
    expect(button("Install to my bot")).toBeDefined();
  });
  it("while it writes, the card's Update and Remove are off, and so is Apply over USB", async () => {
    await fromCard();
    expect(inPage("Update or reinstall").disabled).toBe(true);
    expect(inPage("Remove from My robots").disabled).toBe(true);
    await click(inPage("Change settings"));
    const name = dialog()!.querySelector('form input[type="text"]') as HTMLInputElement;
    await change(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(name, "Bob");
      name.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(inPage("Apply over USB").disabled).toBe(true);
    go();
    await until(() => body().includes("Done."));
    expect(inPage("Remove from My robots").disabled).toBe(false);
  });
});

describe("Update or reinstall, from the robot's card", () => {
  const open = async () => {
    await show(<MyRobots onClose={() => {}} />);
    await click(button("Update or reinstall"));
    await until(() => !text().includes("Looking for the robot…"));
  };
  it("shows the board, both versions and the notes, and writes only after Confirm", async () => {
    known();
    bot({ fw: "0ld0ld0" });
    board({}, onBot());
    await open();
    expect(text()).toContain("ESP32-S3");
    expect(text()).toContain("0ld0ld0 (the robot said so)");
    expect(text()).toContain("abc1234");
    expect(text()).toContain("It blinks better.");
    expect(text()).toContain("No earlier version available yet.");
    expect(list("Kept")).toContain("Its name, time zone, blink or nod, if you changed them on the bot");
    expect(writes).toBe(0);
    const { shell } = useProject.getState().project;
    await change(() => useProject.getState().set({ shell: { ...shell, params: { ...shell.params, width: shell.params.width + 5 } } }));
    bot();
    await install("Confirm and install");
    expect(writes).toBe(1);
    expect(written()).toMatchObject(OWN);
    // The design as it was installed, not the edited draft.
    expect(data().devices[0].installed!.snapshot).toEqual(designSnapshot(POD));
    expect(spy.events).toMatchObject([{ mac: MAC_A, designId: useProject.getState().openId }]);
    expect(text()).toContain("Done.");
    expect(button("Confirm and install")).toBeUndefined();
  });
  it("says when the available version was built, and only when the manifest says so", async () => {
    known();
    bot();
    spy.manifest = { ...(spy.manifest as object), builtAt: "2026-12-20T12:00:00.000Z" };
    await open();
    expect(text()).toMatch(/Availableabc1234, built .*2026/);
    await m.unmount();
    spy.manifest = { ...(spy.manifest as object), builtAt: "x" };
    await open();
    expect(text()).toContain("abc1234");
    expect(text()).not.toMatch(/built|Invalid/);
  });
  it("a robot that doesn't answer: the version is this browser's record, and it can still be installed", async () => {
    known();
    bot({}, true);
    await open();
    expect(text()).toContain("abc1234 (from this browser's record)");
    expect(text()).toContain("not identified yet");
    expect(button("Confirm and install").disabled).toBe(false);
  });
  it("another robot is refused, both when looking and when installing", async () => {
    known();
    bot({ mac: MAC_B });
    await open();
    expect(text()).toContain("The robot plugged in (0A1B) is not Clocky (E4F5).");
    expect(button("Confirm and install")).toBeUndefined();
    bot();
    await click(button("Look again"));
    await until(() => button("Confirm and install"));
    board({ mac: async () => MAC_B });
    await install("Confirm and install");
    expect(m.host.querySelector('.fw-panel [role="alert"]')!.textContent).toContain("is not Clocky (E4F5)");
    expect(writes).toBe(0);
  });
  it("newer settings on the robot are refused before Confirm", async () => {
    known();
    bot({ settingsFormat: 2 });
    await open();
    expect(text()).toContain("set up by newer firmware");
    expect(button("Confirm and install")).toBeUndefined();
  });
  it("a robot that was not installed from here says what to do instead", async () => {
    useDevices.getState().setData({ devices: [{ ...robot(), installed: null, designId: null }], pending: null });
    await show(<MyRobots onClose={() => {}} />);
    await click(button("Update or reinstall"));
    expect(text()).toContain("build guide");
    expect(button("Confirm and install")).toBeUndefined();
  });
  it("a write that breaks: the steps and Retry take the place of Confirm, in the panel and in focus, once", async () => {
    known();
    bot();
    await open();
    board({ writeFlash: async () => { flashMem.set(0x310000, BLANK); throw new Error("The device has been lost."); } }, onBot());
    await install("Confirm and install");
    const panel = m.host.querySelector(".fw-panel")!;
    expect(button("Confirm and install")).toBeUndefined();
    expect(panel.querySelector('[role="alert"]')).not.toBeNull();
    expect(panel.querySelector(".fw-recovery")!.textContent).toContain("hold BOOT, tap RESET, then release BOOT");
    expect(m.host.querySelectorAll(".fw-recovery")).toHaveLength(1);
    expect(document.activeElement).toBe(panel.querySelector(".fw-recovery"));
    board();
    await install("Retry");
    expect(written()).toMatchObject(OWN);
    expect(data().pending).toBeNull();
    expect(m.host.querySelector(".fw-panel")!.textContent).toContain("Done.");
  });
  it("closing the panel after a broken write leaves the steps at the top of My robots", async () => {
    known();
    bot();
    await open();
    board({ writeFlash: async () => { throw new Error("The device has been lost."); } }, onBot());
    await install("Confirm and install");
    await click(button("Close"));
    expect(m.host.querySelector(".fw-panel")).toBeNull();
    expect(m.host.querySelectorAll(".fw-unfinished .fw-recovery")).toHaveLength(1);
  });
  it("Cancel closes it and nothing was written", async () => {
    known();
    bot();
    await open();
    await click(button("Cancel"));
    expect(button("Confirm and install")).toBeUndefined();
    expect(writes).toBe(0);
  });
  it("a blocking check turns Confirm off and is listed", async () => {
    spy.checks = [{ id: "g.behavior", group: "behavior", label: "Rules", status: "fail", detail: "Two rules run at 9:00.", blocks: true }];
    known();
    bot();
    await open();
    expect(button("Confirm and install").disabled).toBe(true);
    expect(text()).toContain("Rules: Two rules run at 9:00.");
    // The card installs the stored copy: editing the design does not change that one.
    expect(text()).not.toContain("Fix this in the design");
    expect(text()).toContain("The copy stored with the robot can't be installed as it is. Fix the design, then install it from the build guide:");
  });
});

it("the store keeps its key", () => expect(DEVICES_KEY).toBe("poiara.devices.v1"));
