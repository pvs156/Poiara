// @vitest-environment jsdom
/** The requirements card in the chat, the line under a first reply, and the Requirements button in Adjust. */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const workshop = vi.hoisted(() => ({ filled: false, opened: [] as (string | null)[] }));
vi.mock("@/ui/ext", async (orig) => {
  const real = await orig<typeof import("@/ui/ext")>();
  return { ...real, slotFilled: (name: Parameters<typeof real.slotFilled>[0]) => (name === "workshop.section" ? workshop.filled : real.slotFilled(name)) };
});
vi.mock("@/ui/ext/Workshop", async (orig) => ({ ...(await orig<typeof import("@/ui/ext/Workshop")>()), openWorkshop: (r: string | null = null) => void workshop.opened.push(r) }));

import { ChatPanel } from "@/ui/workspace/ChatPanel";
import { AdjustDrawer } from "@/ui/workspace/AdjustDrawer";
import { BUILT_CONFIRM } from "@/chat/send";
import { useChat } from "@/chat/store";
import { useProject } from "@/model/store";
import { useUi } from "@/ui/state";
import { QUESTIONS } from "@/intake/summary";
import { designWith } from "../_kit/docs";
import { change, click, mount, type Mounted } from "../_kit/render";
import { openDesign, openNothing, texts } from "../_kit/screens";

let m: Mounted | null = null;
beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new Error("offline"))));
  workshop.filled = false;
  workshop.opened = [];
  openNothing();
});
afterEach(async () => {
  await m?.unmount();
  m = null;
  vi.unstubAllGlobals();
  useChat.setState({ byDesign: {} });
});

const doc = () => useProject.getState().project;
const all = (root: ParentNode, sel: string) => [...root.querySelectorAll<HTMLElement>(sel)];
const button = (name: string | RegExp, root: ParentNode = document) => all(root, "button").find((b) => (typeof name === "string" ? (b.getAttribute("aria-label") ?? b.textContent) === name : name.test(b.getAttribute("aria-label") ?? b.textContent ?? "")));
const group = (name: string, root: ParentNode = document) => all(root, '[role="group"]').find((g) => g.getAttribute("aria-label") === name)!;
const question = (key: string) => QUESTIONS.find((q) => q.key === key)!;
const asked = () => QUESTIONS.filter((q) => all(document, '[role="group"]').some((g) => g.getAttribute("aria-label") === q.ask)).map((q) => q.key);
const card = () => document.querySelector<HTMLElement>(".intake-card");

async function say(text: string) {
  const box = document.querySelector("textarea")!;
  await change(() => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(box, text);
    box.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await change(async () => {
    document.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    await vi.waitFor(() => expect(document.querySelector(".thinking")).toBeNull());
  });
}
const chat = async (text: string) => {
  m = await mount(<ChatPanel empty />);
  await say(text);
};

describe("the card before any parts", () => {
  it("ambiguous: at least two choices and the timer as not available; the summary comes after picking one", async () => {
    await chat("Help me focus");
    const choices = all(group("Pick one"), "button");
    expect(choices.length).toBeGreaterThanOrEqual(2);
    expect(card()!.textContent).toContain("Not available yet: a countdown or pomodoro timer.");
    expect(button("Choose parts")).toBeUndefined();
    await click(choices[1]);
    expect(choices[1].getAttribute("aria-pressed")).toBe("true");
    expect(button("Must have", group("Show the time"))!.getAttribute("aria-pressed")).toBe("true");
    expect(button("Nice to have", group("Animated face"))!.getAttribute("aria-pressed")).toBe("true");
    expect(asked()).toEqual(QUESTIONS.map((q) => q.key));
    expect(doc().parts).toEqual([]);
    await click(button("Choose parts"));
    expect(doc().features.map((f) => f.id)).toEqual(["clock", "face"]);
    expect(card()).toBeNull();
    expect(m!.host.textContent).toContain("Your answers are saved with this design.");
  });
  it("unsupported: the explanation, three alternatives, and Describe it differently goes to the message box", async () => {
    await chat("A plant pot that waters itself");
    expect(m!.host.textContent).toContain('Poiara can\'t build "A plant pot that waters itself" yet.');
    expect(all(group("Pick one"), "strong").map((e) => e.textContent)).toEqual(["A desk clock", "A reminder bot", "An animated face"]);
    await click(button("Describe it differently"));
    expect(document.activeElement).toBe(document.querySelector("textarea"));
    await click(button(/^A desk clock/));
    expect(texts(all(card()!, ".intake-out li"))).toEqual(["A plant pot that waters itself"]);
  });
  it("describing it again closes the old card", async () => {
    await chat("Help me focus");
    await say("a lamp");
    expect(all(document, ".intake-card")).toHaveLength(1);
    expect(m!.host.textContent).toContain("You described it again below.");
  });
  it("a card with nothing left in it can't choose parts", async () => {
    await chat("A plant pot that waters itself");
    await click(button(/^An animated face/));
    await click(button("Leave out", group("Animated face")));
    expect((button("Choose parts") as HTMLButtonElement).disabled).toBe(true);
    expect(card()!.textContent).toContain("Add at least one thing it should do.");
    await click(button("+ Show the time", group("Add something")));
    expect((button("Choose parts") as HTMLButtonElement).disabled).toBe(false);
  });
});

describe("the questions", () => {
  const open = async (sentence: string) => {
    await chat(sentence);
    await click(button("Check this build fits you"));
  };
  it("asks only what the sentence didn't say, and shows the no-Wi-Fi conflict", async () => {
    await open("A clock for under $40, no Wi-Fi at my desk");
    expect(asked()).toEqual(["skill", "tools", "ownsParts", "printerAccess", "canSolder"]);
    expect(card()!.textContent).toContain("Up to $40");
    expect(texts(all(card()!, ".intake-conflicts li")).join(" ")).toContain("The clock needs Wi-Fi to keep time. Without it, that won't work.");
  });
  it("Skip is stored as an answer and not asked again; Change opens it, with the focus kept on the row", async () => {
    await open("a clock");
    await click(button("Skip / not sure", group(question("skill").ask)));
    expect(asked()).not.toContain("skill");
    expect(document.activeElement).toBe(button("Change Experience"));
    await click(button("Save"));
    expect(doc().intake).toMatchObject({ skill: "unknown", must: ["clock"] });
    await click(button("Change them"));
    expect(asked()).not.toContain("skill");
    await click(button("Change Experience"));
    await click(button("New to this", group(question("skill").ask)));
    expect(card()!.textContent).toContain("New to this");
  });
  it("tools takes several answers, then closes on Done; None is an answer", async () => {
    await open("a clock");
    const row = () => group(question("tools").ask);
    await click(button("Small screwdriver", row()));
    await click(button("USB-C data cable", row()));
    await click(button("Done", row()));
    expect(row()).toBeUndefined();
    expect(card()!.textContent).toContain("Small screwdriver, USB-C data cable");
    await click(button("Change Tools"));
    await click(button("None yet", row()));
    expect(card()!.textContent).toContain("None yet");
  });
  it("owning parts links to My Workshop, only when there is one", async () => {
    await open("a clock");
    await click(button("Yes, some", group(question("ownsParts").ask)));
    expect(button("List them in My Workshop")).toBeUndefined();
    await m!.unmount();
    workshop.filled = true;
    m = await mount(<ChatPanel empty={false} />);
    await click(button("List them in My Workshop"));
    expect(workshop.opened).toEqual(["intake:owned"]);
  });
  it("Not now puts the card away and keeps what was answered", async () => {
    await open("a clock");
    await click(button("Up to $60", group(question("budgetUsd").ask)));
    await click(button("Not now"));
    expect(card()).toBeNull();
    await click(button("Check this build fits you"));
    expect(card()!.textContent).toContain("Up to $60");
  });
});

describe("a saved card", () => {
  it("after Undo, Change them brings the whole card back, and Choose parts builds the same bot", async () => {
    await chat("a retro tv to help me focus and play music");
    await click(button(/^A big clock/));
    await click(button("Choose parts"));
    const built = doc();
    await click(button("Undo"));
    expect(doc().parts).toEqual([]);
    await click(button("Change them"));
    expect(button(/^A big clock/)!.getAttribute("aria-pressed")).toBe("true");
    expect(texts(all(card()!, ".intake-out li"))).toEqual(["play music"]);
    await click(button("Choose parts"));
    expect(doc()).toMatchObject({ prompt: built.prompt, shell: built.shell, features: built.features, unsupported: ["play music"] });
  });
  it("saved with nothing changed says so, and does not claim answers were saved", async () => {
    await chat("a clock");
    await click(button("Check this build fits you"));
    await click(button("Save"));
    expect(m!.host.textContent).toContain("Nothing to change.");
    expect(m!.host.textContent).not.toContain("Your answers are saved");
  });
  it("says that every question is optional", async () => {
    await chat("a clock");
    await click(button("Check this build fits you"));
    expect(card()!.textContent).toContain("All optional.");
  });
});

describe("the line under a first reply", () => {
  it("shows once the design has parts, and not after they are undone", async () => {
    await chat("a clock");
    expect(button("Check this build fits you")).toBeDefined();
    await click(button("Undo"));
    expect(button("Check this build fits you")).toBeUndefined();
  });
  it("a broken stored card shows nothing and the chat still works", async () => {
    const id = useProject.getState().openId;
    useChat.setState({ byDesign: { [id]: [{ id: "x", role: "assistant", text: "hello", intake: { stage: "open" } as never }] } });
    m = await mount(<ChatPanel empty={false} />);
    expect(card()).toBeNull();
    expect(m.host.textContent).toContain("hello");
  });
});

describe("Requirements in Adjust", () => {
  const openSheet = async () => {
    m = await mount(<AdjustDrawer open onClose={() => {}} />);
    await click(button("Requirements"));
  };
  it("reopens the summary with the stored answers, and saving them unchanged changes nothing", async () => {
    openDesign({ ...designWith(["clock", "face"]), unsupported: ["plays music"], intake: { must: ["clock"], nice: ["face"], budgetUsd: 60, wifi: "yes", confirmedAt: "2026-12-21T10:00:00.000Z" } });
    await openSheet();
    expect(document.querySelector("dialog")!.textContent).toContain("Up to $60");
    expect(texts(all(card()!, ".intake-out li"))).toEqual(["plays music"]);
    expect(button("Nice to have", group("Animated face"))!.getAttribute("aria-pressed")).toBe("true");
    const { project, rev } = useProject.getState();
    await click(button("Save"));
    expect(useProject.getState().project).toBe(project);
    expect(useProject.getState().rev).toBe(rev);
    expect(document.querySelector("dialog")).toBeNull();
  });
  it("a behaviour another one needs says so and can't be left out alone", async () => {
    openDesign(designWith(["reminders"]));
    await openSheet();
    const row = all(card()!, ".intake-want").find((r) => r.textContent!.includes("Alarm sound"))!;
    expect(row.textContent).toContain("Needed by Reminders");
    expect(all(row, "button")).toEqual([]);
  });
  it("changing a behaviour updates the design; on a built one it moves to the chat and asks", async () => {
    openDesign(designWith(["clock"]));
    await openSheet();
    await click(button("+ Alarm sound", group("Add something")));
    await click(button("Update my bot"));
    expect(doc().features.map((f) => f.id)).toEqual(["clock", "alarm-sound"]);
    await m!.unmount();

    openDesign({ ...designWith(["clock"]), installedAt: "2026-12-20T00:00:00.000Z" });
    useUi.getState().setChatOpen(false);
    await openSheet();
    await click(button("+ Alarm sound", group("Add something")));
    await click(button("Update my bot"));
    expect(doc().features.map((f) => f.id)).toEqual(["clock"]);
    const said = useChat.getState().byDesign[useProject.getState().openId];
    expect(said[said.length - 1].text).toBe(BUILT_CONFIRM);
    expect(useUi.getState()).toMatchObject({ chatOpen: true, narrowView: "chat" });
  });
  it("a refusal is shown on the card, and the card stays", async () => {
    const budgets = await import("@/derive/budgets");
    openDesign(designWith(["clock"]));
    await openSheet();
    await click(button("+ Nodding head", group("Add something")));
    const spy = vi.spyOn(budgets, "budgetIssues").mockReturnValue(["This draws more than a 3A adapter can give."]);
    await click(button("Update my bot"));
    expect(card()!.querySelector('[role="alert"]')!.textContent).toContain("This draws more than a 3A adapter can give.");
    spy.mockRestore();
    expect(doc().features.map((f) => f.id)).toEqual(["clock"]);
  });
});
