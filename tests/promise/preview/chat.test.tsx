// @vitest-environment jsdom
/** The buttons under a reply, the progress while a message is handled, and the summary when the AI can't be reached. */
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useChat, type ChatMessage } from "@/chat/store";
import { OFFLINE_NOTE } from "@/chat/send";
import { exclusionsOf } from "@/model/v1/brief";
import { useProject } from "@/model/store";
import { ChatPanel, send } from "@/ui/workspace/ChatPanel";
import { liveActions } from "@/ui/workspace/chatActions";
import { SLOW_MS, useWork, workStep } from "@/ui/workspace/work";
import { modelKey, useModel, useUi, wiredKey } from "@/ui/state";
import { change, click, mount, type Mounted } from "../../v1/_kit/render";
import { openDesign, openNothing } from "../../v1/_kit/screens";
import { REFERENCE } from "../briefs";
import { make, ruleId, silentTv, stretch } from "./_doc";

vi.mock("@/ui/Viewer", () => ({ Viewer: () => null }));
let m: Mounted | null = null;
beforeEach(() => {
  useChat.setState({ byDesign: {} });
  useWork.setState({ work: null });
  vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new Error("offline"))));
});
afterEach(async () => {
  await m?.unmount();
  m = null;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  useUi.getState().setJump(null);
});
const doc = () => useProject.getState().project;
const push = (x: Partial<ChatMessage>) => useChat.getState().push(useProject.getState().openId, { id: crypto.randomUUID(), role: "assistant", text: "ok", ...x });
const button = (name: string) => [...m!.host.querySelectorAll("button")].find((b) => b.textContent === name);
const text = () => m!.host.textContent!;

describe("the buttons under a reply", () => {
  const all = (id: string): NonNullable<ChatMessage["actions"]> => [
    { kind: "preview", ruleId: id, label: "Preview Monday at 3 PM" },
    { kind: "edit-rule", ruleId: id, label: "Edit schedule" },
    { kind: "costs", label: "Review costs" },
    { kind: "printer", label: "Add your printer" },
  ];
  const open = async (actions: ChatMessage["actions"], d = silentTv()) => {
    openDesign(d);
    push({ actions });
    m = await mount(<ChatPanel empty={false} onGuide={() => {}} />);
  };
  it("Preview opens the Simulate page at that rule", async () => {
    const id = ruleId(silentTv());
    await open(all(id));
    await click(button("Preview Monday at 3 PM"));
    expect(useUi.getState()).toMatchObject({ tab: "simulate", jump: { to: "preview-rule", ruleId: id } });
  });
  it("Edit schedule, costs and printer open their tabs", async () => {
    const id = ruleId(silentTv());
    await open(all(id));
    await click(button("Edit schedule"));
    expect(useUi.getState()).toMatchObject({ tab: "behavior", jump: { to: "edit-rule", ruleId: id } });
    await click(button("Review costs"));
    expect(useUi.getState().tab).toBe("parts");
    await click(button("Add your printer"));
    expect(useUi.getState().tab).toBe("export");
  });
  it("an old message has no dead buttons, and a moved rule's preview says the new time", () => {
    const d = silentTv();
    const id = ruleId(d);
    expect(liveActions(all("gone"), d).map((a) => a.kind)).toEqual(["costs", "printer"]);
    const moved = make([stretch({ when: { kind: "at", time: "16:00", days: [2] } })]);
    expect(liveActions([{ kind: "preview", ruleId: ruleId(moved), label: "Preview Monday at 3 PM" }], moved)[0].label).toBe("Preview Tuesday at 4 PM");
    expect(liveActions([{ kind: "allow", what: "button", label: "Allow a button" }], d)).toEqual([]);
    expect(liveActions([{ kind: "keep-until-dismissed", label: "Keep" }], d)).toHaveLength(1);
    expect(liveActions([{ kind: "preview", ruleId: id, label: "x" }], { ...d, behavior: { rules: [{ ...d.behavior!.rules[0], on: false }] } })).toEqual([]);
  });
  it("Allow and Keep change the design, once", async () => {
    await open([{ kind: "allow", what: "voice", label: "Allow voice" }, { kind: "keep-until-dismissed", label: "Keep it until I dismiss it" }]);
    await click(button("Allow voice"));
    expect(exclusionsOf(doc())).not.toContain("voice");
    expect(button("Allow voice")).toBeUndefined();
    await click(button("Keep it until I dismiss it"));
    expect(doc().parts.map((p) => p.partId)).toContain("button-adafruit-4431");
    expect(button("Keep it until I dismiss it")).toBeUndefined();
  });
});

describe("while a message is handled", () => {
  it("says what it is doing, then that it is slow, and nothing that sounds done", async () => {
    vi.useFakeTimers();
    const waiting: ((r: Response) => void)[] = [];
    const answerAll = () => waiting.splice(0).forEach((r) => r(new Response("{}", { status: 500 })));
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>((r) => void waiting.push(r))));
    openNothing();
    m = await mount(<ChatPanel empty={false} onGuide={() => {}} />);
    let done!: Promise<void>;
    await act(async () => void (done = send(REFERENCE)));
    const step = () => m!.host.querySelector('.thinking [aria-current="step"]')?.textContent;
    expect(["Reading your request", "Choosing the parts"]).toContain(step());
    expect(text()).not.toMatch(/\bdone\b|added|all set|ready!/i);
    expect(text()).not.toContain("Still working");
    await act(async () => void vi.advanceTimersByTime(SLOW_MS + 50));
    expect(text()).toContain("Still working");
    await act(async () => {
      for (let i = 0; i < 4; i++) {
        answerAll();
        await vi.advanceTimersByTimeAsync(10);
      }
      await done;
    });
    expect(m.host.querySelector(".thinking")).toBeNull();
    expect(step()).toBeUndefined();
  });
  it("goes from reading to choosing parts to building the model to planning its wires, and ends when they are in", async () => {
    openNothing();
    const at = () => workStep(useWork.getState().work, useProject.getState(), useModel.getState(), 0);
    const seen: (string | null)[] = [];
    vi.stubGlobal("fetch", vi.fn(async () => (seen.push(at()), Promise.reject(new Error("offline")))));
    await send(REFERENCE);
    expect(seen).toContain("choosing");
    expect(at()).toBe("building");
    useModel.getState().set({ pieces: [], builtKey: modelKey(doc()), status: "ready" });
    expect(at()).toBe("wiring");
    useModel.getState().set({ openedKey: wiredKey(doc()) });
    expect(at()).toBeNull();
  });
});

describe("when the AI can't be reached", () => {
  const say = async (t: string) => change(() => send(t));
  const start = async () => {
    openNothing();
    useProject.getState().newDesign(); // a design that has not shown the offline note
    m = await mount(<ChatPanel empty={false} onGuide={() => {}} />);
  };
  const card = () => m!.host.querySelector('[aria-label="What I understood"]');
  it("lists what was understood, what is open and what conflicts, with a Retry", async () => {
    await start();
    await say("A silent TV that reminds me to stretch at 3 pm on weekdays, talks out loud and waters my plants");
    expect(text()).toContain(OFFLINE_NOTE.slice(0, 15));
    expect(card()!.textContent).toMatch(/Understood.*No sound.*Stretch/);
    expect(card()!.textContent).toMatch(/Still open/);
    expect(card()!.textContent).toMatch(/Conflict.*Speaks out loud/);
    expect(button("Retry")).toBeTruthy();
  });
  it("Retry adds no second rule", async () => {
    await start();
    await say(REFERENCE);
    expect(doc().behavior!.rules).toHaveLength(1);
    await click(button("Retry"));
    await vi.waitFor(() => expect(useWork.getState().work?.phase).not.toBe("asking"));
    expect(doc().behavior!.rules).toHaveLength(1);
  });
  it("has no Retry once the rule was changed by hand, because the old words would add it again", async () => {
    await start();
    await say(REFERENCE);
    const rules = doc().behavior!.rules;
    await change(() => useProject.getState().set({ behavior: { rules: [{ ...rules[0], when: { kind: "at", time: "16:00", days: [1] } }] } }));
    expect(button("Retry")).toBeUndefined();
  });
  it("goes away with the next message", async () => {
    await start();
    await say(REFERENCE);
    await say("make it wider");
    expect(card()).toBeNull();
  });
});
