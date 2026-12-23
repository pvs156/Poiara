// @vitest-environment jsdom
/**
 * With no stream registered, the shared screens show exactly what they showed before the extension points went in.
 * "No stream registered" is set up here, not read from the streams' files: each stream's extensions and checks are
 * replaced by empty ones, so this stays true (and this test stays green) once the streams fill their files.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { act } from "react";

vi.mock("@/ui/Viewer", () => ({ Viewer: () => null }));
vi.mock("@/geometry/client", () => ({ buildInWorker: () => new Promise(() => {}), openInWorker: () => new Promise(() => {}) }));
vi.mock("@/firmware/useFirmware", () => ({ useFirmware: () => ({ firmware: null, state: "ready" }), loadFirmware: async () => null }));
vi.mock("@/account/useAccountSync", () => ({ useAccountSync: () => {} }));
vi.mock("@/account/AccountButton", () => ({ AccountButton: () => null, SyncStatus: () => null }));
vi.mock("@/ui/workspace/ChatPanel", () => ({ ChatPanel: () => null }));
vi.mock("@/ui/ext/streams/a", () => ({ ext: {} }));
vi.mock("@/ui/ext/streams/b", () => ({ ext: {} }));
vi.mock("@/ui/ext/streams/c", () => ({ ext: {} }));
vi.mock("@/ui/ext/streams/d1", () => ({ ext: {} }));
vi.mock("@/ui/ext/streams/d2", () => ({ ext: {} }));
vi.mock("@/ui/ext/streams/e", () => ({ ext: {} }));
vi.mock("@/ui/ext/streams/f", () => ({ ext: {} }));
vi.mock("@/ui/ext/streams/g", () => ({ ext: {} }));
vi.mock("@/ui/ext/streams/h", () => ({ ext: {} }));
// Stream I keeps the one registration the foundation made for it: the install panel, moved there unchanged.
vi.mock("@/ui/ext/streams/i", async () => ({ ext: { slots: { "guide.install": (await import("@/ui/robots/InstallPanel")).InstallPanel } } }));
vi.mock("@/feasibility/checks/a", () => ({ checks: [] }));
vi.mock("@/feasibility/checks/b", () => ({ checks: [] }));
vi.mock("@/feasibility/checks/c", () => ({ checks: [] }));
vi.mock("@/feasibility/checks/d1", () => ({ checks: [] }));
vi.mock("@/feasibility/checks/d2", () => ({ checks: [] }));
vi.mock("@/feasibility/checks/e", () => ({ checks: [] }));
vi.mock("@/feasibility/checks/f", () => ({ checks: [] }));
vi.mock("@/feasibility/checks/g", () => ({ checks: [] }));
vi.mock("@/feasibility/checks/h", () => ({ checks: [] }));
vi.mock("@/feasibility/checks/i", () => ({ checks: [] }));

import { Studio } from "@/ui/Studio";
import { PartsStep } from "@/ui/steps/Parts";
import { ExportStep } from "@/ui/steps/Export";
import { EmptyState } from "@/ui/workspace/EmptyState";
import { BotTabs } from "@/ui/workspace/BotTabs";
import { GuidePlayer } from "@/ui/guide/GuidePlayer";
import { useUi } from "@/ui/state";
import { useProject } from "@/model/store";
import { bomRows } from "@/derive/selectParts";
import { buildGuide } from "@/guide/steps";
import { designWith } from "../_kit/docs";
import { mount, click, type Mounted } from "../_kit/render";
import { openDesign, openNothing, texts } from "../_kit/screens";

const doc = designWith(["clock", "face", "nod"], "rounded-cube", "a nodding clock");
let m: Mounted | null = null;
afterEach(async () => {
  await m?.unmount();
  m = null;
  document.body.innerHTML = "";
});

describe("the workspace top bar", () => {
  it("has Projects and New project, with Build guide beside the tabs, no More menu, no Workshop, and nothing beside the badge", async () => {
    openDesign(doc);
    m = await mount(<Studio />);
    expect(texts(m.host.querySelectorAll(".topbar-right > *"))).toEqual(["Projects", "New project"]);
    expect(m.host.querySelector(".tabbar > button")!.textContent).toBe("Build guide");
    expect(m.host.querySelector(".topbar-ext")).toBeNull();
    expect(m.host.textContent).not.toContain("Workshop");
    expect(m.host.textContent).not.toContain("More");
    const left = [...m.host.querySelector(".topbar-left")!.children];
    expect(left.map((e) => e.className)).toEqual(["brand", "design-sep", "design-name", "readiness readiness-experimental"]);
  });
  it("the readiness badge is still a plain label, not a button", async () => {
    openDesign(doc);
    m = await mount(<Studio />);
    const badge = m.host.querySelector('[data-testid="readiness-badge"]')!;
    expect(badge.tagName).toBe("SPAN");
    expect(badge.textContent).toBe("Experimental");
    expect(badge.getAttribute("aria-label")).toBe("Readiness: Experimental");
  });
  it("renders no mount components: the page holds only the workspace", async () => {
    openDesign(doc);
    m = await mount(<Studio />);
    expect(m.host.children).toHaveLength(1);
    expect(m.host.firstElementChild!.className).toBe("studio ws");
  });
});

describe("the tabs", () => {
  const tabs = () => texts(m!.host.querySelectorAll('[role="tab"]'));
  const selected = () => m!.host.querySelector('[role="tab"][aria-selected="true"]')!.textContent;
  const key = async (k: string) => {
    await act(async () => {
      m!.host.querySelector('[role="tablist"]')!.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));
    });
  };
  it("are Bot, Parts, Wiring, Code, Export", async () => {
    openDesign(doc);
    m = await mount(<BotTabs onStartGuide={() => {}} />);
    expect(tabs()).toEqual(["Bot", "Parts", "Wiring", "Code", "Export"]);
  });
  it("arrow keys move over those five: Bot → Parts, End → Export, right from Export wraps to Bot, left from Bot to Export", async () => {
    openDesign(doc);
    m = await mount(<BotTabs onStartGuide={() => {}} />);
    await key("ArrowRight");
    expect(selected()).toBe("Parts");
    await key("End");
    expect(selected()).toBe("Export");
    await key("ArrowRight");
    expect(selected()).toBe("Bot");
    await key("ArrowLeft");
    expect(selected()).toBe("Export");
    await key("ArrowLeft");
    expect(selected()).toBe("Code");
    await key("ArrowLeft");
    expect(selected()).toBe("Wiring");
    await key("Home");
    expect(selected()).toBe("Bot");
  });
  it.each(["check", "behavior", "simulate"] as const)("a saved %s tab, which no stream fills here, falls back to Bot", async (saved) => {
    openDesign(doc, saved);
    m = await mount(<BotTabs onStartGuide={() => {}} />);
    expect(selected()).toBe("Bot");
    expect(m.host.querySelector('[role="tabpanel"]')!.id).toBe("panel-bot");
    expect(useUi.getState().tab).toBe(saved); // nothing is rewritten: the tab shows once its stream registers a panel
  });
});

describe("the Parts tab", () => {
  it("has the same blocks in the same order, one footer row, and no Details disclosure", async () => {
    const project = openDesign(doc, "parts");
    m = await mount(<PartsStep />);
    const section = m.host.querySelector("section")!;
    expect([...section.children].map((e) => `${e.tagName.toLowerCase()}${e.className ? `.${e.className}` : ""}`)).toEqual(["h1", "p.lede", "label.region-pick", "table.bom", "p.note", "p.note"]);
    expect(m.host.querySelector("details")).toBeNull();
    const rows = bomRows(project.parts, project.region ?? "US");
    const cells = [...m.host.querySelectorAll("tbody tr")].map((tr) => [...tr.children]);
    expect(cells).toHaveLength(rows.length);
    cells.forEach(([part, qty, price], i) => {
      expect([...part.children].map((e) => e.tagName)).toEqual(["A", "A", "SMALL"]);
      expect(part.querySelector("small")!.textContent).toBe(rows[i].role);
      expect(qty.textContent).toBe(String(rows[i].qty));
      expect(price.textContent).toBe(`$${rows[i].total.toFixed(2)}`);
    });
    const total = rows.reduce((a, r) => a + r.total, 0);
    expect(texts(m.host.querySelectorAll("tfoot tr"))).toEqual([`Estimated total$${total.toFixed(2)}`]);
    expect(m.host.querySelectorAll("tfoot td")).toHaveLength(3);
  });
});

describe("the Export tab", () => {
  it("lists the five lines it always listed, with the same cost text, and only where the design stands beside the button", async () => {
    const project = openDesign(doc, "export");
    m = await mount(<ExportStep blockers={[]} onGo={() => {}} onStartGuide={() => {}} />);
    const total = bomRows(project.parts, project.region ?? "US").reduce((a, r) => a + r.total, 0);
    const lines = texts(m.host.querySelectorAll(".pack-list li"));
    expect(lines).toHaveLength(5);
    expect(lines[0]).toBe("🖨 5 printable pieces (STL + 3MF) and print settings");
    expect(lines[1]).toBe(`🧾 Parts list with buy links — about $${total.toFixed(0)}`);
    expect(lines[4]).toBe("📖 A printable copy of the build guide");
    const section = m.host.querySelector("section")!;
    expect([...section.children].map((e) => `${e.tagName.toLowerCase()}${e.className ? `.${e.className.split(" ").join(".")}` : ""}`)).toEqual(["h1", "p.lede", "p.readiness-note.readiness-experimental", "ul.pack-list", "div.stand", "button.primary.big", "button.secondary.big", "h2", "div.row"]);
  });
});

describe("the empty state", () => {
  it("holds the 3D preview and the one card, nothing else", async () => {
    openNothing();
    m = await mount(<EmptyState styleId="rounded-cube" />);
    expect([...m.host.querySelector(".empty-state")!.children].map((e) => e.className)).toEqual(["empty-3d", "empty-copy"]);
  });
});

describe("the build guide", () => {
  const goTo = async (id: string) => {
    const steps = buildGuide(useProject.getState().project);
    await act(async () => useProject.getState().set({ guide: { ...useProject.getState().project.guide, current: steps.findIndex((s) => s.id === id) } }));
  };
  it("the kit step lists each part with its two links and nothing more", async () => {
    const project = openDesign(doc);
    m = await mount(<GuidePlayer onExit={() => {}} />);
    const items = [...m.host.querySelectorAll(".buy-list li")];
    expect(items).toHaveLength(project.parts.length);
    for (const li of items) {
      expect([...li.querySelectorAll("a")]).toHaveLength(2);
      expect([...li.children].map((e) => e.tagName)).toEqual(["SPAN", "SPAN"]);
    }
    const panel = m.host.querySelector(".guide-panel")!;
    expect([...panel.children].slice(0, 3).map((e) => e.className || e.tagName)).toEqual(["eyebrow", "readiness-note readiness-experimental", "H1"]);
  });
  it("the install step shows the install panel, as before", async () => {
    openDesign(doc);
    m = await mount(<GuidePlayer onExit={() => {}} />);
    await goTo("flash");
    const panel = m.host.querySelector(".action-panel")!;
    expect(panel).not.toBeNull();
    expect(panel.querySelector('[role="alert"]')!.textContent).toContain("Chrome or Edge"); // jsdom has no Web Serial
    expect(panel.querySelector("a")!.textContent).toBe("Download firmware");
    expect(m.host.querySelectorAll(".action-panel")).toHaveLength(1);
  });
  it("the guide's own top bar is unchanged", async () => {
    openDesign(doc);
    useUi.getState().setMode("guide");
    m = await mount(<Studio />);
    expect(m.host.children).toHaveLength(1);
    expect(m.host.firstElementChild!.className).toBe("guide");
    expect(texts(m.host.querySelectorAll(".topbar-right > *")).slice(1)).toEqual(["Back to design"]);
    await click(m.host.querySelector(".topbar-right button"));
    expect(useUi.getState().mode).toBe("design");
  });
});
