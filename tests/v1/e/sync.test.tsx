// @vitest-environment jsdom
/**
 * The browser's default printer and a design that is also saved to the account. Another computer edited the design;
 * this one only opens it. Real store, My bots, printer mount and saving; the account follows the Worker's save rule.
 */
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import * as accountApi from "@/account/api";
import { useAccount } from "@/account/useAccount";
import { saveDirty } from "@/account/useAccountSync";
import type { LocalDesign } from "@/model/designs";
import type { ProjectDoc } from "@/model/project";
import { useProject } from "@/model/store";
import { printerFrom } from "@/catalog/printers";
import { useWorkshop } from "@/stores/workshop";
import { MyBots } from "@/ui/MyBots";
import { Slot } from "@/ui/ext/Slot";
import { ext } from "@/ui/ext/streams/e";
import { change, click, mount, type Mounted } from "../_kit/render";
import { prepareBrowser } from "../_kit/screens";
import { bot } from "./mesh";

const Mount = ext.mount!;
const T0 = "2026-12-20T10:00:00.000Z", T1 = "2026-12-20T11:00:00.000Z";
const said = (prompt: string): ProjectDoc => ({ ...bot("pod"), prompt });
const OLD = "old text", NEW = "new text from the other computer";
const PRINTER = printerFrom("prusa-mk4s");

type Row = { name: string; doc: ProjectDoc; updatedAt: string };
let account: Map<string, Row>;
let uploads: string[];
let ui: Mounted | null = null;

/** worker/src/designs.ts: a save based on an older copy moves the account's copy to a new id first. */
function fakeAccount() {
  let copies = 0;
  vi.spyOn(accountApi.designsApi, "list").mockImplementation(async () => [...account].map(([id, r]) => ({ id, name: r.name, updatedAt: r.updatedAt })));
  vi.spyOn(accountApi.designsApi, "get").mockImplementation(async (id) => ({ id, ...account.get(id)! }));
  vi.spyOn(accountApi.designsApi, "put").mockImplementation(async (id, body) => {
    uploads.push(id);
    const row = account.get(id);
    let copy: accountApi.RemoteMeta | undefined;
    if (row && row.updatedAt !== body.baseUpdatedAt) {
      copy = { id: `copy-${++copies}`, name: `${row.name} (other copy)`, updatedAt: row.updatedAt };
      account.set(copy.id, { ...row, name: copy.name });
    }
    const updatedAt = new Date(Date.parse(row?.updatedAt ?? T1) + 1000).toISOString();
    account.set(id, { name: body.name, doc: body.doc, updatedAt });
    return copy ? { updatedAt, copy } : { updatedAt };
  });
}

const local = (id: string, prompt: string): LocalDesign => ({ id, name: `bot ${id}`, doc: said(prompt), updatedAt: T0, baseUpdatedAt: T0, dirty: false, owner: "me" });
const open = () => useProject.getState().project;
const design = (id: string) => useProject.getState().designs.find((d) => d.id === id)!;

beforeEach(() => {
  prepareBrowser();
  account = new Map([
    ["a", { name: "bot a", doc: said("the other bot"), updatedAt: T0 }],
    ["b", { name: "bot b", doc: said(NEW), updatedAt: T1 }],
  ]);
  uploads = [];
  fakeAccount();
  useWorkshop.setState({ data: { printer: PRINTER }, writeError: null });
  useAccount.setState({ status: "signedIn", me: { id: "me", passkeys: 1 }, sync: "saved" });
});
afterEach(async () => {
  await ui?.unmount();
  ui = null;
  useAccount.setState({ status: "signedOut", me: null, sync: "idle" });
  vi.restoreAllMocks();
});

describe("the default printer and a design another computer has edited", () => {
  it("opening it from My bots shows the newer text, and nothing is sent back over it", async () => {
    useProject.getState().apply({ designs: [local("a", "the other bot"), local("b", OLD)], openId: "a" });
    ui = await mount(<><Mount /><MyBots onClose={() => {}} /></>);
    const row = [...ui.host.querySelectorAll("li.bot")].find((l) => l.textContent!.includes("bot b"))!;
    await click([...row.querySelectorAll("button")].find((b) => b.textContent === "Open"));
    await vi.waitFor(() => expect(accountApi.designsApi.get).toHaveBeenCalledWith("b"));
    await change(() => saveDirty());
    expect(open().prompt).toBe(NEW);
    expect(uploads).toEqual([]);
    expect(account.get("b")!.doc.prompt).toBe(NEW);
    expect([...account.keys()]).toEqual(["a", "b"]);
  });

  it("loading the page with it open takes the newer text too", async () => {
    useProject.getState().apply({ designs: [local("b", OLD)], openId: "b" });
    useAccount.setState({ status: "checking", me: null });
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(JSON.stringify({ user: { id: "me", passkeys: 1 } })));
    ui = await mount(<Mount />);
    await change(() => useAccount.getState().refresh());
    await change(() => saveDirty());
    expect(open().prompt).toBe(NEW);
    expect(uploads).toEqual([]);
    expect(account.get("b")!.doc.prompt).toBe(NEW);
  });

  it("an unedited design stays unedited; the printer goes in with its first real edit, without costing chat Undo", async () => {
    useProject.getState().apply({ designs: [local("a", "the other bot")], openId: "a" });
    ui = await mount(<Mount />);
    expect(design("a")).toMatchObject({ dirty: false, updatedAt: T0 });
    expect(open().printer).toBeUndefined();
    const rev = useProject.getState().rev;
    await change(() => useProject.getState().set({ prompt: "edited here" }));
    expect(open()).toMatchObject({ prompt: "edited here", printer: PRINTER });
    expect(useProject.getState().rev).toBe(rev + 1); // the edit itself, and nothing for the printer
    await change(() => saveDirty());
    expect(account.get("a")!.doc).toMatchObject({ prompt: "edited here", printer: PRINTER });
    expect([...account.keys()]).toEqual(["a", "b"]);
  });

  it("until then the Export card offers the default printer in one press", async () => {
    useProject.getState().apply({ designs: [local("a", "the other bot")], openId: "a" });
    ui = await mount(<><Mount /><Slot name="export.top" /></>);
    const use = () => [...ui!.host.querySelectorAll("button")].find((b) => b.textContent === "Use it for this bot");
    expect(ui.host.textContent).toMatch(/Until you pick one/);
    expect(ui.host.textContent).toContain("Your printer in My Workshop: Prusa MK4S.");
    await click(use());
    expect(open().printer).toEqual(PRINTER);
    expect(use()).toBeUndefined();
  });
});
