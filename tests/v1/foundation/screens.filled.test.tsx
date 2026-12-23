// @vitest-environment jsdom
/**
 * A stream's registration appears exactly where the contract says. Every stream's extensions and checks are replaced
 * by the fakes below (or by nothing), so the result does not depend on what the streams' own files hold.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { act } from "react";

vi.mock("@/ui/Viewer", () => ({ Viewer: () => null }));
vi.mock("@/geometry/client", () => ({ buildInWorker: () => new Promise(() => {}), openInWorker: () => new Promise(() => {}) }));
vi.mock("@/firmware/useFirmware", () => ({ useFirmware: () => ({ firmware: null, state: "ready" }), loadFirmware: async () => ({ images: [], source: {}, version: "abc1234" }) }));
vi.mock("@/account/useAccountSync", () => ({ useAccountSync: () => {} }));
vi.mock("@/account/AccountButton", () => ({ AccountButton: () => null, SyncStatus: () => null }));
vi.mock("@/ui/workspace/ChatPanel", () => ({ ChatPanel: () => null }));

const spy = vi.hoisted(() => ({ events: [] as [string, unknown][], packArgs: [] as unknown[][], mounts: 0, blocking: false }));
vi.mock("@/export/buildPack", async (original) => ({
  ...(await original<typeof import("@/export/buildPack")>()),
  buildPack: async (...args: unknown[]) => (spy.packArgs.push(args), new Blob(["zip"])),
}));
vi.mock("@/feasibility/checks/a", () => ({ checks: [] }));
vi.mock("@/feasibility/checks/b", () => ({ checks: [] }));
vi.mock("@/feasibility/checks/c", () => ({ checks: [] }));
vi.mock("@/feasibility/checks/d1", () => ({ checks: [] }));
vi.mock("@/feasibility/checks/d2", () => ({ checks: [] }));
vi.mock("@/feasibility/checks/e", () => ({ checks: [] }));
vi.mock("@/feasibility/checks/g", () => ({ checks: [] }));
vi.mock("@/feasibility/checks/h", () => ({ checks: [] }));
vi.mock("@/feasibility/checks/i", () => ({ checks: [] }));
vi.mock("@/ui/ext/streams/c", () => ({ ext: {} }));
vi.mock("@/feasibility/checks/f", () => ({
  checks: [() => (spy.blocking ? [{ id: "f.power", group: "power", label: "Power", status: "fail", detail: "Over the limit, from datasheet figures.", blocks: true }] : [{ id: "f.power", group: "power", label: "Power", status: "pass", detail: "Within the limit, from datasheet figures." }])],
}));

/** A marker component: <span data-ext="<label>">label[:detail]</span>, or a table row / list item where the slot needs one. */
vi.mock("@/ui/ext/streams/a", async () => {
  const { createElement: h } = await import("react");
  const { TopbarDialogButton } = await import("@/ui/ext/TopbarDialogButton");
  const mark = (label: string) => () => h("span", { "data-ext": label }, label);
  return { ext: { slots: { "empty.main": mark("a:empty.main"), "topbar.afterBadge": mark("a:afterBadge") }, topbar: [{ id: "library", Item: () => h(TopbarDialogButton, { label: "Library", Dialog: mark("a:library-dialog") }) }] } };
});
vi.mock("@/ui/ext/streams/b", async () => {
  const { createElement: h, useEffect } = await import("react");
  const mark = (label: string) => () => h("span", { "data-ext": label }, label);
  const Mount = () => {
    useEffect(() => {
      spy.mounts++;
      return () => void spy.mounts--;
    }, []);
    return null;
  };
  return {
    ext: {
      slots: { "parts.top": mark("b:parts.top"), "export.top": mark("b:export.top"), "guide.top": ({ step }: { step: { id: string } }) => h("span", { "data-ext": "b:guide.top" }, `b:guide.top:${step.id}`) },
      topbar: [{ id: "undo", Item: () => h("button", { className: "ghost" }, "Undo") }, { id: "history", Item: () => h("button", { className: "ghost" }, "History") }],
      mount: Mount,
      on: { "pack:downloaded": (p: unknown) => spy.events.push(["b", p]) },
    },
  };
});
vi.mock("@/ui/ext/streams/d1", async () => {
  const { createElement: h } = await import("react");
  const { useWorkshopRequest } = await import("@/ui/ext/Workshop");
  const row = (label: string) => ({ row }: { row: { partId: string } }) => h("span", { "data-ext": label }, `${label}:${row.partId}`);
  const Section = () => h("section", { "data-ext": "d1:workshop" }, `d1:workshop:${useWorkshopRequest() ?? "none"}`);
  return {
    ext: {
      slots: {
        "parts.rowBadge": row("d1:rowBadge"),
        "parts.rowDetail": row("d1:rowDetail"),
        "parts.total": () => [h("tr", { key: 1, "data-ext": "d1:total" }, h("td", null, "Full replacement"), h("td"), h("td", null, "$99.00")), h("tr", { key: 2, "data-ext": "d1:total" }, h("td", null, "Remaining"), h("td"), h("td", null, "$88.00"))],
        "parts.bottom": () => h("span", { "data-ext": "d1:parts.bottom" }, "d1:parts.bottom"),
        "export.costLine": () => h("span", { "data-ext": "d1:costLine" }, "US estimate $99.00 + unknown: shipping, tax"),
        "workshop.section": Section,
        "guide.kitRow": ({ partId }: { partId: string }) => h("span", { "data-ext": "d1:kitRow" }, `d1:kitRow:${partId}`),
      },
    },
  };
});
vi.mock("@/ui/ext/streams/d2", async () => {
  const { createElement: h } = await import("react");
  const mark = (label: string) => () => h("span", { "data-ext": label }, label);
  return { ext: { slots: { "parts.top": mark("d2:parts.top"), "parts.rowBadge": ({ row }: { row: { partId: string } }) => h("span", { "data-ext": "d2:rowBadge" }, `d2:rowBadge:${row.partId}`), "guide.kitRow": ({ partId }: { partId: string }) => h("span", { "data-ext": "d2:kitRow" }, `d2:kitRow:${partId}`) } } };
});
vi.mock("@/ui/ext/streams/e", async () => {
  const { createElement: h } = await import("react");
  const mark = (label: string) => () => h("span", { "data-ext": label }, label);
  return { ext: { slots: { "export.packList": () => h("li", { "data-ext": "e:packList" }, "2 print plates"), "export.bottom": mark("e:export.bottom"), "workshop.section": () => h("section", { "data-ext": "e:workshop" }, "e:workshop") } } };
});
vi.mock("@/ui/ext/streams/f", async () => {
  const { createElement: h } = await import("react");
  return { ext: { tabs: { check: ({ onGo }: { onGo: (t: string) => void }) => h("div", { "data-ext": "f:check" }, h("button", { onClick: () => onGo("parts") }, "Go to Parts")) } } };
});
vi.mock("@/ui/ext/streams/g", async () => {
  const { createElement: h } = await import("react");
  const mark = (label: string) => () => h("span", { "data-ext": label }, label);
  return { ext: { tabs: { behavior: mark("g:behavior"), simulate: mark("g:simulate") } } };
});
vi.mock("@/ui/ext/streams/h", async () => {
  const { createElement: h } = await import("react");
  return { ext: { slots: { "guide.install": () => h("span", { "data-ext": "h:install" }, "not the owner") }, on: { "pack:downloaded": (p: unknown) => spy.events.push(["h", p]) } } };
});
vi.mock("@/ui/ext/streams/i", async () => {
  const { createElement: h } = await import("react");
  return { ext: { slots: { "guide.install": () => h("span", { "data-ext": "i:install" }, "i:install") } } };
});

import { Studio } from "@/ui/Studio";
import { PartsStep } from "@/ui/steps/Parts";
import { ExportStep } from "@/ui/steps/Export";
import { EmptyState } from "@/ui/workspace/EmptyState";
import { BotTabs } from "@/ui/workspace/BotTabs";
import { GuidePlayer } from "@/ui/guide/GuidePlayer";
import { openWorkshop } from "@/ui/ext/Workshop";
import { useUi } from "@/ui/state";
import { useProject } from "@/model/store";
import { useInventory } from "@/stores/inventory";
import { buildGuide } from "@/guide/steps";
import { designSnapshot, revisionOf } from "@/model/v1/revision";
import { designWith } from "../_kit/docs";
import { mount, click, change, type Mounted } from "../_kit/render";
import { openDesign, openNothing, texts } from "../_kit/screens";

const doc = designWith(["clock", "face", "nod"], "rounded-cube", "a nodding clock");
const marks = (root: ParentNode, label?: string) => texts(root.querySelectorAll(label ? `[data-ext="${label}"]` : "[data-ext]"));
let m: Mounted | null = null;
beforeEach(() => {
  spy.events.length = 0;
  spy.packArgs.length = 0;
  spy.blocking = false;
});
afterEach(async () => {
  await m?.unmount();
  m = null;
  document.body.innerHTML = "";
});

describe("the top bar", () => {
  it("stream items come before Projects, in stream order, then Workshop, behind one More button; Build guide is with the tabs", async () => {
    openDesign(doc);
    m = await mount(<Studio />);
    const right = [...m.host.querySelector(".topbar-right")!.children];
    expect(right.map((e) => (e.className === "topbar-ext" ? "[ext]" : e.textContent))).toEqual(["[ext]", "Projects", "New project"]);
    expect(m.host.querySelector(".tabbar > button")!.textContent).toBe("Build guide");
    const ext = m.host.querySelector(".topbar-ext")!;
    expect(texts(ext.querySelectorAll(":scope > .topbar-more"))).toEqual(["More"]);
    expect(texts(ext.querySelectorAll(".topbar-ext-items > *"))).toEqual(["Library", "Undo", "History", "Workshop"]);
  });
  it("More opens and closes the menu the narrow layout shows", async () => {
    openDesign(doc);
    m = await mount(<Studio />);
    const ext = m.host.querySelector(".topbar-ext")!;
    const more = ext.querySelector(".topbar-more")!;
    expect(ext.getAttribute("data-open")).toBe("false");
    expect(more.getAttribute("aria-expanded")).toBe("false");
    await click(more);
    expect(ext.getAttribute("data-open")).toBe("true");
    expect(more.getAttribute("aria-expanded")).toBe("true");
    await act(async () => void document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })));
    expect(ext.getAttribute("data-open")).toBe("false");
  });
  it("topbar.afterBadge sits right after the readiness badge", async () => {
    openDesign(doc);
    m = await mount(<Studio />);
    const left = [...m.host.querySelector(".topbar-left")!.children];
    const badge = left.findIndex((e) => e.getAttribute("data-testid") === "readiness-badge");
    expect(left[badge + 1].getAttribute("data-ext")).toBe("a:afterBadge");
  });
  it("a stream's dialog opens from its item", async () => {
    openDesign(doc);
    m = await mount(<Studio />);
    await click([...m.host.querySelectorAll(".topbar-ext-items button")].find((b) => b.textContent === "Library"));
    expect(marks(document.querySelector("dialog.sheet")!)).toEqual(["a:library-dialog"]);
  });
  it("the readiness badge becomes a button that opens the Check tab", async () => {
    openDesign(doc, "parts");
    m = await mount(<Studio />);
    const badge = m.host.querySelector('[data-testid="readiness-badge"]')!;
    expect(badge.tagName).toBe("BUTTON");
    expect(badge.textContent).toBe("Experimental");
    expect(badge.getAttribute("aria-label")).toBe("Readiness: Experimental");
    await click(badge);
    expect(useUi.getState().tab).toBe("check");
    expect(marks(m.host, "f:check")).toHaveLength(1);
  });
  it("every mount is rendered once, in the workspace and in the guide", async () => {
    openDesign(doc);
    m = await mount(<Studio />);
    expect(spy.mounts).toBe(1);
    await change(() => useUi.getState().setMode("guide"));
    expect(m.host.querySelector(".guide")).not.toBeNull();
    expect(spy.mounts).toBe(1);
    await m.unmount();
    m = null;
    expect(spy.mounts).toBe(0);
  });
});

describe("Workshop", () => {
  it("opens one dialog holding each stream's section, in stream order", async () => {
    openDesign(doc);
    m = await mount(<Studio />);
    await click([...m.host.querySelectorAll(".topbar-ext-items button")].find((b) => b.textContent === "Workshop"));
    const dialog = document.querySelector("dialog.sheet")!;
    expect(dialog.querySelector("h2")!.textContent).toBe("Workshop");
    expect(marks(dialog)).toEqual(["d1:workshop:none", "e:workshop"]);
  });
  it("openWorkshop() from the build guide shows the dialog there and then, not later back in the design", async () => {
    openDesign(doc);
    useUi.getState().setMode("guide");
    m = await mount(<Studio />);
    expect(m.host.querySelector(".guide")).not.toBeNull();
    expect(m.host.textContent).not.toContain("Workshop"); // the guide's bar has no button for it
    await change(() => openWorkshop("parts:servo-sg90"));
    const dialog = document.querySelector("dialog.sheet")!;
    expect(dialog).not.toBeNull();
    expect(dialog.hasAttribute("open")).toBe(true);
    expect(dialog.querySelector("h2")!.textContent).toBe("Workshop");
    expect(marks(dialog, "d1:workshop")).toEqual(["d1:workshop:parts:servo-sg90"]);
    // it stays open across the switch back to the design, as one dialog, and closing it clears the request
    await change(() => useUi.getState().setMode("design"));
    expect(document.querySelectorAll("dialog.sheet")).toHaveLength(1);
    await click(document.querySelector('dialog button[aria-label="Close"]'));
    expect(document.querySelector("dialog.sheet")).toBeNull();
    await change(() => useUi.getState().setMode("guide"));
    expect(document.querySelector("dialog.sheet")).toBeNull();
  });
  it("openWorkshop(request) opens it from anywhere and hands the request to the sections; closing clears it", async () => {
    openDesign(doc);
    m = await mount(<Studio />);
    await change(() => openWorkshop("parts:esp32s3-devkitc1"));
    expect(marks(document.querySelector("dialog.sheet")!, "d1:workshop")).toEqual(["d1:workshop:parts:esp32s3-devkitc1"]);
    await click(document.querySelector('dialog button[aria-label="Close"]'));
    expect(document.querySelector("dialog.sheet")).toBeNull();
    await click([...m.host.querySelectorAll(".topbar-ext-items button")].find((b) => b.textContent === "Workshop"));
    expect(marks(document.querySelector("dialog.sheet")!, "d1:workshop")).toEqual(["d1:workshop:none"]);
  });
});

describe("the tabs", () => {
  const key = async (k: string) => act(async () => void m!.host.querySelector('[role="tablist"]')!.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true })));
  const selected = () => m!.host.querySelector('[role="tab"][aria-selected="true"]')!.textContent;
  it("Preview has Bot, Behavior and Simulate, Prepare has Parts, Wiring and Check, Build has Code and Export", async () => {
    openDesign(doc);
    m = await mount(<BotTabs onStartGuide={() => {}} />);
    expect(texts(m.host.querySelectorAll('[role="tab"]'))).toEqual(["Bot", "Behavior", "Simulate", "Parts", "Wiring", "Check", "Code", "Export"]);
  });
  it("the arrows go through the steps in order, and End → Export and Home → Bot still hold", async () => {
    openDesign(doc);
    m = await mount(<BotTabs onStartGuide={() => {}} />);
    await key("ArrowRight");
    expect(selected()).toBe("Behavior");
    await key("End");
    expect(selected()).toBe("Export");
    await key("Home");
    for (const want of ["Behavior", "Simulate", "Parts", "Wiring", "Check", "Code", "Export", "Bot"]) {
      await key("ArrowRight");
      expect(selected()).toBe(want);
    }
  });
  it("a stream's panel shows in its tab, gets onGo, and a saved Check tab is honoured", async () => {
    openDesign(doc, "check");
    m = await mount(<BotTabs onStartGuide={() => {}} />);
    expect(selected()).toBe("Check");
    const panel = m.host.querySelector('[role="tabpanel"]')!;
    expect(panel.id).toBe("panel-check");
    expect(panel.getAttribute("aria-labelledby")).toBe("tab-check");
    expect(panel.querySelector('[data-ext="f:check"]')).not.toBeNull();
    await click(panel.querySelector("button"));
    expect(selected()).toBe("Parts");
    await change(() => useUi.getState().setTab("simulate"));
    expect(marks(m.host)).toEqual(["g:simulate"]);
  });
});

describe("the Parts tab", () => {
  it("parts.top is above the table, in stream order; parts.bottom is the last block", async () => {
    openDesign(doc, "parts");
    m = await mount(<PartsStep />);
    const kids = [...m.host.querySelector("section")!.children];
    const table = kids.findIndex((e) => e.tagName === "TABLE");
    expect(kids.slice(table - 2, table).map((e) => e.getAttribute("data-ext"))).toEqual(["b:parts.top", "d2:parts.top"]);
    expect(kids[kids.length - 1].getAttribute("data-ext")).toBe("d1:parts.bottom");
  });
  it("each row has the badges after the role text, then a Details disclosure holding parts.rowDetail", async () => {
    const project = openDesign(doc, "parts");
    m = await mount(<PartsStep />);
    const rows = [...m.host.querySelectorAll("tbody tr")];
    expect(rows).toHaveLength(project.parts.length);
    rows.forEach((tr, i) => {
      const partId = project.parts[i].partId;
      const cell = tr.children[0];
      expect([...cell.children].map((e) => e.getAttribute("data-ext") ?? e.tagName)).toEqual(["A", "A", "SMALL", "d1:rowBadge", "d2:rowBadge", "DETAILS"]);
      expect(marks(cell, "d1:rowBadge")).toEqual([`d1:rowBadge:${partId}`]);
      const details = cell.querySelector("details")!;
      expect(details.className).toBe("row-details");
      expect(details.querySelector("summary")!.textContent).toBe("Details");
      expect(marks(details)).toEqual([`d1:rowDetail:${partId}`]);
    });
  });
  it("parts.total replaces the footer row", async () => {
    openDesign(doc, "parts");
    m = await mount(<PartsStep />);
    expect(texts(m.host.querySelectorAll("tfoot tr"))).toEqual(["Full replacement$99.00", "Remaining$88.00"]);
    expect(m.host.querySelector("tfoot")!.textContent).not.toContain("Estimated total");
  });
});

describe("the Export tab", () => {
  const exportStep = () => <ExportStep blockers={[]} onGo={() => {}} onStartGuide={() => {}} />;
  it("export.top is above the pack list, export.packList adds a line, export.costLine replaces the cost text, export.bottom is last", async () => {
    openDesign(doc, "export");
    m = await mount(exportStep());
    const kids = [...m.host.querySelector("section")!.children];
    const list = kids.findIndex((e) => e.className === "pack-list");
    expect(kids[list - 1].getAttribute("data-ext")).toBe("b:export.top");
    expect(kids[kids.length - 1].getAttribute("data-ext")).toBe("e:export.bottom");
    const lines = texts(m.host.querySelectorAll(".pack-list > li"));
    expect(lines).toHaveLength(6);
    expect(lines[1]).toBe("🧾 Parts list with buy links — US estimate $99.00 + unknown: shipping, tax");
    expect(lines[1]).not.toContain("about $");
    expect(lines[5]).toBe("2 print plates");
  });
  it("a download emits pack:downloaded once, to each listener in stream order, with the design as it was at the press", async () => {
    const project = openDesign(doc, "export");
    const item = { id: "i-1", partId: "esp32s3-devkitc1" as const, variant: {}, qty: 1, checked: true, addedAt: "t", updatedAt: "t" };
    useInventory.getState().setData({ items: [item] });
    const { openId } = useProject.getState();
    m = await mount(exportStep());
    await click([...m.host.querySelectorAll("button")].find((b) => b.textContent === "Download build pack"));
    await act(async () => void (await new Promise((r) => setTimeout(r, 20))));
    expect(spy.events.map(([who]) => who)).toEqual(["b", "h"]);
    const payload = spy.events[0][1] as { designId: string; revision: string; snapshot: unknown; at: string };
    expect(payload.designId).toBe(openId);
    expect(payload.revision).toBe(revisionOf(project));
    expect(payload.snapshot).toEqual(designSnapshot(project));
    expect(Number.isNaN(Date.parse(payload.at))).toBe(false);
    expect(spy.events[1][1]).toBe(payload);
    // buildPack got the seventh argument: the name, the checks, the inventory and the same time
    expect(spy.packArgs).toHaveLength(1);
    const extra = spy.packArgs[0][6] as { designName: string; checks: { id: string }[]; inventory: unknown[]; createdAt: string };
    expect(extra.designName).toBe("a nodding clock");
    expect(extra.checks.map((c) => c.id)).toEqual(["f.power"]);
    expect(extra.inventory).toEqual([item]);
    expect(extra.createdAt).toBe(payload.at);
    expect((spy.packArgs[0][2] as { version?: string }).version).toBe("abc1234");
    useInventory.getState().setData({ items: [] });
  });
});

describe("a blocking check", () => {
  it("reads Not ready on the badge, marks the Export tab, and is listed with a way to the Check tab", async () => {
    spy.blocking = true;
    openDesign({ ...doc, prompt: "blocked clock" }, "export");
    m = await mount(<Studio />);
    expect(m.host.querySelector('[data-testid="readiness-badge"]')!.textContent).toBe("Not ready");
    expect(m.host.querySelector("#tab-export .tab-dot")).not.toBeNull();
    const blockers = m.host.querySelector(".blockers")!;
    expect(blockers.querySelector("li span")!.textContent).toBe("Power: Over the limit, from datasheet figures.");
    expect(blockers.querySelector("li button")!.textContent).toBe("Fix on Check");
    expect(([...m.host.querySelectorAll("button")].find((b) => b.textContent === "Download build pack") as HTMLButtonElement).disabled).toBe(true);
    await click(blockers.querySelector("li button"));
    expect(useUi.getState().tab).toBe("check");
  });
  it("a passing check changes nothing", async () => {
    openDesign({ ...doc, prompt: "fine clock" }, "export");
    m = await mount(<Studio />);
    expect(m.host.querySelector('[data-testid="readiness-badge"]')!.textContent).toBe("Experimental");
    expect(m.host.querySelector(".blockers")).toBeNull();
    expect(m.host.querySelector("#tab-export .tab-dot")).toBeNull();
  });
});

describe("the empty state", () => {
  it("empty.main comes after the preview and the card", async () => {
    openNothing();
    m = await mount(<EmptyState styleId="rounded-cube" />);
    expect([...m.host.querySelector(".empty-state")!.children].map((e) => e.getAttribute("data-ext") ?? e.className)).toEqual(["empty-3d", "empty-copy", "a:empty.main"]);
  });
});

describe("the build guide", () => {
  const goTo = async (id: string) => {
    const steps = buildGuide(useProject.getState().project);
    await act(async () => useProject.getState().set({ guide: { ...useProject.getState().project.guide, current: steps.findIndex((s) => s.id === id) } }));
  };
  it("guide.top gets the step and sits above the step's title", async () => {
    openDesign(doc);
    m = await mount(<GuidePlayer onExit={() => {}} />);
    const panel = [...m.host.querySelector(".guide-panel")!.children];
    const h1 = panel.findIndex((e) => e.tagName === "H1");
    expect(panel[h1 - 1].textContent).toBe("b:guide.top:kit");
    await goTo("board");
    expect(marks(m.host, "b:guide.top")).toEqual(["b:guide.top:board"]);
  });
  it("guide.kitRow is beside each part of the kit step, with that part's id, in stream order", async () => {
    const project = openDesign(doc);
    m = await mount(<GuidePlayer onExit={() => {}} />);
    const items = [...m.host.querySelectorAll(".buy-list li")];
    expect(items.map((li) => marks(li))).toEqual(project.parts.map((l) => [`d1:kitRow:${l.partId}`, `d2:kitRow:${l.partId}`]));
    for (const li of items) expect([...li.children].slice(-2).map((e) => e.getAttribute("data-ext"))).toEqual(["d1:kitRow", "d2:kitRow"]);
  });
  it("guide.install replaces the install step's body with its owner's component, and only the owner's", async () => {
    openDesign(doc);
    m = await mount(<GuidePlayer onExit={() => {}} />);
    await goTo("flash");
    expect(marks(m.host).filter((t) => t.includes("install"))).toEqual(["i:install"]);
    expect(m.host.querySelector(".action-panel")).toBeNull();
    await goTo("wifi");
    expect(marks(m.host, "i:install")).toEqual([]);
  });
});
