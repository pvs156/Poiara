// @vitest-environment jsdom
/** Opening a template with the real workspace and its model builder running: a model always arrives, and is never the wrong one. */
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { act } from "react";

const build = vi.hoisted(() => ({ calls: 0, next: null as null | (() => Promise<unknown>) }));
vi.mock("@/ui/Viewer", () => ({ Viewer: () => null }));
vi.mock("@/geometry/client", async () => {
  const { FAKE_PIECES } = await import("../_kit/pack");
  return {
    openInWorker: () => new Promise(() => {}),
    buildInWorker: () => {
      build.calls++;
      return build.next ? build.next() : Promise.resolve(FAKE_PIECES);
    },
  };
});

import { Studio } from "@/ui/Studio";
import { openTemplate } from "@/ui/library/openTemplate";
import { getTemplate } from "@/catalog/templates";
import { displayName } from "@/model/designs";
import { useProject } from "@/model/store";
import { modelIsCurrent, modelKey, useModel } from "@/ui/state";
import { mount, change, type Mounted } from "../_kit/render";
import { openNothing } from "../_kit/screens";

const clock = getTemplate("desk-clock")!;
const bot = getTemplate("reminder-bot")!;
const store = () => useProject.getState();
const current = () => modelIsCurrent(useModel.getState(), modelKey(store().project), 0);
/** Longer than the builder's own pause before it starts. */
const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 400))));
let m: Mounted;
beforeEach(async () => {
  openNothing();
  for (const d of store().designs) if (d.id !== store().openId) store().remove(d.id);
  build.next = null;
  m = await mount(<Studio />);
  await settle();
  build.calls = 0;
});
afterEach(async () => {
  await m.unmount();
  document.body.innerHTML = "";
});

describe("opening a template while the model builder runs", () => {
  it("the same template twice: the second design has its model too", async () => {
    await change(() => openTemplate(clock, "bot"));
    await settle();
    expect(current()).toBe(true);
    await change(() => openTemplate(clock, "export"));
    await settle();
    expect(store().designs).toHaveLength(2);
    expect([useModel.getState().status, current()]).toEqual(["ready", true]);
    const download = [...m.host.querySelectorAll("button")].find((b) => b.textContent === "Download build pack")!;
    expect(download.disabled).toBe(false);
  });
  it("the same template again before the first model is finished: the second design gets its model all the same", async () => {
    const { FAKE_PIECES } = await import("../_kit/pack");
    const finish: Array<() => void> = [];
    build.next = () => new Promise((r) => finish.push(() => r(FAKE_PIECES)));
    await change(() => openTemplate(clock, "bot"));
    await settle();
    expect(useModel.getState().status).toBe("building");
    await change(() => openTemplate(clock, "bot"));
    await settle();
    await change(() => finish.forEach((f) => f()));
    expect([useModel.getState().status, current()]).toEqual(["ready", true]);
  });
  it("the same template after its build failed: the error stays, not an endless wait", async () => {
    build.next = () => Promise.reject(new Error("no worker"));
    await change(() => openTemplate(clock, "bot"));
    await settle();
    await change(() => openTemplate(clock, "bot"));
    await settle();
    expect([useModel.getState().status, useModel.getState().error]).toEqual(["error", "no worker"]);
  });
  it("another template: the old model goes at once, and the new one is built", async () => {
    await change(() => openTemplate(clock, "bot"));
    await settle();
    await change(() => openTemplate(bot, "bot"));
    expect([useModel.getState().pieces, useModel.getState().status]).toEqual([null, "idle"]);
    await settle();
    expect([useModel.getState().status, current(), build.calls]).toEqual(["ready", true, 2]);
  });
});

describe("the name of a design opened from a template", () => {
  const names = () => store().designs.map(displayName);
  it("is numbered when a design already has it, so Projects can tell them apart", async () => {
    for (let i = 0; i < 3; i++) await change(() => openTemplate(clock, "bot"));
    expect(names().sort()).toEqual(["Desk clock", "Desk clock 2", "Desk clock 3"]);
    await change(() => openTemplate(bot, "bot"));
    expect(displayName(store().designs.find((d) => d.id === store().openId)!)).toBe("Reminder bot");
  });
  it("is numbered in a reused empty design too, but never replaces a name its owner gave it", async () => {
    await change(() => openTemplate(clock, "bot"));
    await change(() => void store().newDesign());
    await change(() => openTemplate(clock, "bot"));
    expect(names().sort()).toEqual(["Desk clock", "Desk clock 2"]);
    await change(() => {
      store().newDesign();
      store().rename(store().openId, "For the office");
    });
    await change(() => openTemplate(clock, "bot"));
    expect(names().sort()).toEqual(["Desk clock", "Desk clock 2", "For the office"]);
  });
});
