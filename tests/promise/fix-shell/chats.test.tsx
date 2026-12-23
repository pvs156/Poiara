// @vitest-environment jsdom
/** Two projects, two chats: what is typed and what is being answered belong to one project each. */
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@/ui/Viewer", () => ({ Viewer: () => null }));

import { SWITCHED_CHANGE } from "@/chat/send";
import { useChat } from "@/chat/store";
import { startProject } from "@/landing/start";
import { displayName } from "@/model/designs";
import { useProject } from "@/model/store";
import { ChatPanel, STARTERS } from "@/ui/workspace/ChatPanel";
import { useDrafts } from "@/ui/workspace/drafts";
import { designWith } from "../../v1/_kit/docs";
import { change, click, mount, type Mounted } from "../../v1/_kit/render";
import { openNothing } from "../../v1/_kit/screens";

const s = () => useProject.getState();
let m: Mounted | null = null;
let waiting: (() => void)[] = [];
beforeEach(() => {
  waiting = [];
  useDrafts.setState({ byDesign: {} });
  vi.stubGlobal("fetch", vi.fn(() => new Promise((_, no) => waiting.push(() => no(new Error("offline"))))));
  openNothing();
  const at = "2026-12-20T10:00:00.000Z";
  const of = (id: string, doc = designWith(["clock"], "pod")) => ({ id, name: id, doc, updatedAt: at, baseUpdatedAt: null, dirty: true });
  s().apply({ designs: [of("a"), of("b"), of("c", { ...designWith(["clock"]), parts: [], features: [] })], openId: "a" });
});
const settle = () => act(async () => {
  for (let i = 0; i < 6; i++) {
    waiting.splice(0).forEach((f) => f());
    await new Promise((r) => setTimeout(r, 0));
  }
});
afterEach(async () => {
  await settle();
  await m?.unmount();
  m = null;
  vi.unstubAllGlobals();
});
const box = () => m!.host.querySelector("textarea")!;
const sendButton = () => m!.host.querySelector<HTMLButtonElement>(".send")!;
const type = (text: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(box(), text);
    box().dispatchEvent(new Event("input", { bubbles: true }));
  });
const said = (id: string) => (useChat.getState().byDesign[id] ?? []).map((x) => x.text);

describe("text that wasn't sent", () => {
  it("stays with its project, also while the chat is folded away", async () => {
    m = await mount(<ChatPanel empty={false} onGuide={() => {}} />);
    await type("make it wider");
    await change(() => s().open("b"));
    expect(box().value).toBe("");
    await type("add a speaker");
    await change(() => s().open("a"));
    expect(box().value).toBe("make it wider");
    await m.rerender(<p />);
    await m.rerender(<ChatPanel empty={false} onGuide={() => {}} />);
    expect(box().value).toBe("make it wider");
    await change(() => s().open("b"));
    expect(box().value).toBe("add a speaker");
  });
  it("goes along when New project uses the blank one again", async () => {
    startProject("pod");
    m = await mount(<ChatPanel empty onGuide={() => {}} />);
    await type("a robot that");
    await change(() => startProject("new"));
    expect(box().value).toBe("a robot that");
    await change(() => s().open("a"));
    expect(box().value).toBe("");
    await change(() => startProject("new")); // the blank one wasn't open this time
    expect(box().value).toBe("a robot that");
  });
});

describe("an answer that is still coming", () => {
  it("holds up its own project only: another one can chat meanwhile, and each gets its own answer", async () => {
    m = await mount(<ChatPanel empty={false} onGuide={() => {}} />);
    await type("make it wider");
    await click(sendButton());
    expect(m.host.querySelector(".thinking")).not.toBeNull();
    await type("and taller");
    expect(sendButton().disabled).toBe(true);

    await change(() => s().open("b"));
    expect(m.host.querySelector(".thinking")).toBeNull();
    const width = s().project.shell.params.width;
    await type("make it wider");
    expect(sendButton().disabled).toBe(false);
    await click(sendButton());
    expect(said("b")).toEqual(["make it wider"]);
    expect(m.host.querySelector(".thinking")).not.toBeNull();

    // Back on the first: it is still being answered.
    await change(() => s().open("a"));
    expect(m.host.querySelector(".thinking")).not.toBeNull();
    expect(box().value).toBe("and taller");
    expect(sendButton().disabled).toBe(true);
    await change(() => s().open("b"));

    await settle();
    expect(s().project.shell.params.width).toBeGreaterThan(width);
    expect(said("a").at(-1)).toBe(SWITCHED_CHANGE);
    expect(said("b")).not.toContain(SWITCHED_CHANGE);
    expect(m.host.querySelector(".thinking")).toBeNull();
    await change(() => s().open("a"));
    expect(m.host.querySelector(".thinking")).toBeNull();
    expect(sendButton().disabled).toBe(false);
  });
  it("leaves the starters of a new project working", async () => {
    m = await mount(<ChatPanel empty onGuide={() => {}} />);
    await type("make it wider");
    await click(sendButton());
    await change(() => s().open("c"));
    await click([...m.host.querySelectorAll(".starter")][1]);
    expect(said("c")[0]).toBe(STARTERS[1]);
    await settle();
    expect(s().project.parts.length).toBeGreaterThan(0);
    expect(displayName(s().designs.find((d) => d.id === "c")!)).toBe("c");
  });
  it("doesn't take the cursor when it comes, once another project is open", async () => {
    const other = document.body.appendChild(document.createElement("input"));
    m = await mount(<ChatPanel empty={false} onGuide={() => {}} />);
    await type("make it wider");
    await click(sendButton());
    await change(() => s().open("b"));
    other.focus();
    await settle();
    expect(document.activeElement).toBe(other);
    other.remove();
  });
});
