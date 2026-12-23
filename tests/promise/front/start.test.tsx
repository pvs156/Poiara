// @vitest-environment jsdom
/** Starting and resuming: a start never touches the projects that are there, and Resume opens the one it names. */
import { act, StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/ui/Viewer", () => ({ Viewer: () => null }));
vi.mock("@/geometry/client", () => ({ buildInWorker: () => new Promise(() => {}), openInWorker: () => new Promise(() => {}) }));
vi.mock("@/ui/Studio", () => ({ Studio: () => <div data-testid="studio" /> }));

import MakePage from "@/app/make/page";
import * as accountApi from "@/account/api";
import { useAccount } from "@/account/useAccount";
import { useChat } from "@/chat/store";
import { ResumeLink } from "@/landing/ResumeLink";
import { buildHref, describedIn, lastProject, openHref, SAY_MAX, startHref } from "@/landing/links";
import { openProject, startProject } from "@/landing/start";
import { displayName, initialState } from "@/model/designs";
import { useProject } from "@/model/store";
import { STYLES } from "@/geometry/styles";
import { useUi } from "@/ui/state";
import { EmptyState } from "@/ui/workspace/EmptyState";
import { sendChat } from "@/chat/send";
import { designWith } from "../../v1/_kit/docs";
import { click, mount, type Mounted } from "../../v1/_kit/render";
import { prepareBrowser } from "../../v1/_kit/screens";

const store = () => useProject.getState();
const open = () => store().designs.find((d) => d.id === store().openId)!;
let ui: Mounted | null = null;
beforeEach(() => {
  prepareBrowser();
  localStorage.clear();
  useChat.setState({ byDesign: {} });
  store().apply(initialState("first", "2026-12-20T10:00:00.000Z"));
  useAccount.setState({ status: "signedOut", me: null, sync: "idle" });
  window.history.replaceState(null, "", "/make");
});
afterEach(async () => {
  await ui?.unmount();
  ui = null;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
/** A saved Pod called QA Pod, open. */
function qaPod() {
  store().set({ ...designWith(["clock"], "pod"), prompt: "a pod clock" });
  store().rename("first", "QA Pod");
  return JSON.stringify(open());
}
const at = async (url: string) => {
  window.history.replaceState(null, "", url);
  ui = await mount(<StrictMode><MakePage /></StrictMode>);
};

describe("Start", () => {
  it("adds a project in the chosen body and leaves the last one exactly as it was", () => {
    const before = qaPod();
    startProject("retro-tv");
    expect(store().designs).toHaveLength(2);
    expect(JSON.stringify(store().designs.find((d) => d.id === "first"))).toBe(before);
    expect(open()).toMatchObject({ name: null, dirty: false, baseUpdatedAt: null });
    expect(store().project).toMatchObject({ prompt: "", parts: [], shell: { styleId: "retro-tv", params: STYLES["retro-tv"].defaults } });
    expect(useUi.getState()).toMatchObject({ mode: "design", tab: "bot", narrowView: "chat" });
  });
  it("pressed again it doesn't pile up blank projects, and takes the body chosen last", () => {
    qaPod();
    startProject("retro-tv");
    startProject("pod");
    expect(store().designs).toHaveLength(2);
    expect(store().project.shell.styleId).toBe("pod");
  });
  it("a project with only a name, a description or a conversation isn't blank: it is kept", () => {
    store().rename("first", "Plans");
    startProject("pod");
    expect(store().designs.map((d) => d.name)).toEqual(["Plans", null]);
    useChat.getState().push(store().openId, { id: "m", role: "user", text: "hello" });
    startProject("pod");
    expect(store().designs).toHaveLength(3);
  });
  it("the example opens finished, with its rule, and can be started twice", async () => {
    qaPod();
    startProject("silent-stretch-tv");
    expect(displayName(open())).toBe("Silent stretch TV");
    expect(store().project.behavior!.rules).toHaveLength(1);
    expect(useUi.getState().narrowView).toBe("bot");
    startProject("silent-stretch-tv");
    expect(store().designs.map(displayName)).toEqual(["QA Pod", "Silent stretch TV", "Silent stretch TV 2"]);
    vi.stubGlobal("fetch", async () => { throw new Error("offline"); });
    await sendChat("Move it to 4 pm");
    expect(store().project.behavior!.rules[0].when).toMatchObject({ time: "16:00" });
  });
});

describe("the last project", () => {
  const last = () => lastProject(store(), useChat.getState().byDesign);
  it("is the open one, or the latest edited while a blank one is open, or none", () => {
    expect(last()).toBeNull();
    qaPod();
    expect(last()).toEqual({ id: "first", name: "QA Pod" });
    startProject("pod");
    expect(last()).toEqual({ id: "first", name: "QA Pod" });
  });
  it("Resume names it and links to it", async () => {
    ui = await mount(<ResumeLink />);
    expect(ui.host.textContent).toBe("");
    await act(async () => void qaPod());
    const a = ui.host.querySelector("a")!;
    expect([a.textContent, a.getAttribute("href")]).toEqual(["Resume QA Pod", openHref("first")]);
  });
});

describe("the links into /make", () => {
  it("a start link makes one new project, once, and a reload doesn't make another", async () => {
    const before = qaPod();
    await at(startHref("retro-tv"));
    expect(ui!.host.querySelector("[data-testid=studio]")).not.toBeNull();
    expect(store().designs).toHaveLength(2);
    expect(JSON.stringify(store().designs.find((d) => d.id === "first"))).toBe(before);
    expect(window.location.pathname + window.location.search).toBe("/make");
  });
  it("a plain link, an unknown start and a project that is gone open what was open", async () => {
    qaPod();
    for (const url of ["/make", "/make?start=spaceship", openHref("gone")]) {
      await at(url);
      expect(store().designs, url).toHaveLength(1);
      expect(store().openId, url).toBe("first");
      expect(window.location.search).toBe("");
      await ui!.unmount();
      ui = null;
    }
  });
  it("a resume link opens the named project, also while a blank one is open", async () => {
    qaPod();
    startProject("pod");
    await at(openHref("first"));
    expect(displayName(open())).toBe("QA Pod");
  });
  it("signed in, resuming takes the account's newer copy, and a blank start uploads nothing", async () => {
    qaPod();
    const mine = { ...open(), dirty: false, baseUpdatedAt: "2026-12-20T10:00:00.000Z", owner: "me" };
    store().apply({ designs: [mine], openId: "first" });
    startProject("pod");
    expect(store().designs.some((d) => d.dirty)).toBe(false);
    useAccount.setState({ status: "signedIn", me: { id: "me", passkeys: 1 } });
    vi.spyOn(accountApi.designsApi, "get").mockResolvedValue({ id: "first", name: "QA Pod", doc: { ...mine.doc, prompt: "newer" }, updatedAt: "2026-12-21T10:00:00.000Z" });
    await act(() => openProject("first"));
    expect(store().project.prompt).toBe("newer");
  });
});

describe("the empty state", () => {
  it("says it is a new project, and offers the last one by name", async () => {
    qaPod();
    startProject("retro-tv");
    ui = await mount(<EmptyState styleId="retro-tv" />);
    expect(ui.host.querySelector(".empty-copy")!.textContent).toMatch(/new Retro TV project/);
    await click([...ui.host.querySelectorAll("button")].find((b) => b.textContent === "Resume QA Pod"));
    expect(store().openId).toBe("first");
  });
  it("with nothing else saved, offers nothing to resume", async () => {
    ui = await mount(<EmptyState styleId="rounded-cube" />);
    expect(ui.host.textContent).not.toMatch(/Resume/);
  });
});

describe("A description from the landing page", () => {
  const say = "Blue TV that says “stand up & stretch” at 3 pm #1";
  it("travels after the #, so no server ever sees it", () => {
    const href = buildHref({ say, style: "retro-tv", color: "#3f86d6", name: "Pip" });
    const [sent, kept] = href.split("#");
    expect(sent).toBe(startHref("retro-tv"));
    expect(describedIn(`#${kept}`)).toEqual({ say, color: "#3f86d6", name: "Pip" });
  });
  it("is cut to a length, and a colour that isn't one is left out", () => {
    expect(describedIn(`#${new URLSearchParams({ say: "a".repeat(999), color: "javascript:x" })}`)).toEqual({ say: "a".repeat(SAY_MAX) });
    for (const h of ["", "#guide", "#say=", "#say=%20"]) expect(describedIn(h)).toBeNull();
  });
  it("opens one new project in that body and colour, sends the words once, and leaves the address clean", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 503 })));
    const before = qaPod();
    await at(buildHref({ say: "a blue TV with a clock", style: "retro-tv", color: "#3f86d6", name: "Pip" }));
    await vi.waitFor(() => expect(open().doc.features.some((f) => f.id === "clock" && f.enabled)).toBe(true));
    expect(store().designs).toHaveLength(2);
    expect(JSON.stringify(store().designs.find((d) => d.id === "first"))).toBe(before);
    expect(open().doc.shell).toMatchObject({ styleId: "retro-tv", params: { color: "#3f86d6" } });
    expect(displayName(open())).toBe("Pip");
    expect(useChat.getState().byDesign[open().id].filter((m) => m.role === "user").map((m) => m.text)).toEqual(["a blue TV with a clock"]);
    expect(window.location.pathname + window.location.search + window.location.hash).toBe("/make");
  });
});
