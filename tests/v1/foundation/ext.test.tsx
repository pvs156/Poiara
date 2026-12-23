// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import type { ComponentType } from "react";
import { EXT, slotComponents, slotFilled, tabPanel, topbarItems, mounts, visibleTabs, type ExtEntry } from "@/ui/ext";
import { Slot } from "@/ui/ext/Slot";
import { emit, emitTo, type AppEvents } from "@/ui/ext/events";
import { TopbarDialogButton } from "@/ui/ext/TopbarDialogButton";
import type { StreamExt, SlotId } from "@/ui/ext/types";
import { STREAM_IDS, type StreamId } from "@/model/v1/streams";
import { TAB_IDS, EXT_TAB_OWNER } from "@/model/v1/tabs";
import { TABS, TAB_LABEL } from "@/ui/state";
import { designSnapshot, revisionOf } from "@/model/v1/revision";
import { designWith } from "../_kit/docs";
import { mount, click, quietErrors, type Mounted } from "../_kit/render";

/** A registry with these streams filled and the rest empty, in the fixed order. */
const reg = (filled: Partial<Record<StreamId, StreamExt>>): ExtEntry[] => STREAM_IDS.map((id) => ({ id, ext: filled[id] ?? {} }));
const text = (label: string): ComponentType => {
  const Mark = () => <span data-ext={label}>{label}</span>;
  return Mark;
};
const Panel: ComponentType<{ onGo: (t: (typeof TAB_IDS)[number]) => void }> = () => <p>panel</p>;

let mounted: Mounted | null = null;
afterEach(async () => {
  await mounted?.unmount();
  mounted = null;
});

describe("the shipped registry", () => {
  // Only what stays true whatever the streams put in their files. What a stream registers is that stream's to test.
  it("has the ten streams in the fixed order", () => {
    expect(EXT.map((e) => e.id)).toEqual(["a", "b", "c", "d1", "d2", "e", "f", "g", "h", "i"]);
    expect(EXT.map((e) => e.id)).toEqual([...STREAM_IDS]);
  });
  it("holds one extension object per stream", () => {
    for (const { id, ext } of EXT) expect(ext !== null && typeof ext === "object" && !Array.isArray(ext), id).toBe(true);
  });
});

describe("a registry with nothing registered", () => {
  const none = reg({});
  it("shows the five tabs the app always had, and no stream tab has a panel", () => {
    expect(visibleTabs(none)).toEqual(["bot", "parts", "wiring", "code", "export"]);
    for (const id of ["check", "behavior", "simulate"] as const) expect(tabPanel(id, none)).toBeNull();
  });
  it("fills no slot, and has nothing in the top bar and no mount", () => {
    const slots: SlotId[] = ["topbar.afterBadge", "empty.main", "parts.top", "parts.rowBadge", "parts.rowDetail", "parts.total", "parts.bottom", "export.top", "export.packList", "export.costLine", "export.bottom", "workshop.section", "guide.top", "guide.kitRow", "guide.install"];
    for (const s of slots) {
      expect(slotFilled(s, none), s).toBe(false);
      expect(slotComponents(s, none), s).toEqual([]);
    }
    expect(topbarItems(none)).toEqual([]);
    expect(mounts(none)).toEqual([]);
  });
  it("a slot is filled once a stream registers a component for it", () => {
    const one = reg({ i: { slots: { "guide.install": text("install") } } });
    expect(slotFilled("guide.install", one)).toBe(true);
    expect(slotFilled("guide.top", one)).toBe(false);
  });
});

describe("tabs", () => {
  it("the tab ids are fixed, state.ts re-exports them, and every one has a label", () => {
    expect([...TAB_IDS]).toEqual(["bot", "parts", "wiring", "check", "behavior", "simulate", "code", "export"]);
    expect(TABS).toBe(TAB_IDS);
    expect(TAB_LABEL).toEqual({ bot: "Robot", parts: "Parts", wiring: "Wiring", check: "Check", behavior: "Behavior", simulate: "Simulate", code: "Code", export: "Export" });
    expect(EXT_TAB_OWNER).toEqual({ check: "f", behavior: "g", simulate: "g" });
  });
  it("a tab shows once its owner registers a panel, in the fixed position", () => {
    expect(visibleTabs(reg({ f: { tabs: { check: Panel } } }))).toEqual(["bot", "parts", "wiring", "check", "code", "export"]);
    expect(visibleTabs(reg({ g: { tabs: { simulate: Panel, behavior: Panel } }, f: { tabs: { check: Panel } } }))).toEqual([...TAB_IDS]);
    expect(tabPanel("check", reg({ f: { tabs: { check: Panel } } }))).toBe(Panel);
    expect(tabPanel("bot", reg({ f: { tabs: { check: Panel } } }))).toBeNull();
  });
  it("a stream cannot register a tab it does not own", () => {
    const exts = reg({ a: { tabs: { check: Panel } }, f: { tabs: { behavior: Panel } } });
    expect(visibleTabs(exts)).toEqual(["bot", "parts", "wiring", "code", "export"]);
    expect(tabPanel("check", exts)).toBeNull();
    expect(tabPanel("behavior", exts)).toBeNull();
  });
});

describe("<Slot>", () => {
  it("renders nothing with no registration", async () => {
    mounted = await mount(<div id="s"><Slot name="parts.top" exts={reg({})} /></div>);
    expect(mounted.host.querySelector("#s")!.innerHTML).toBe("");
  });
  it("renders each stream's component in the order a, b, c, d1, d2, e, f, g, h, i", async () => {
    const exts = reg({ g: { slots: { "parts.top": text("g") } }, b: { slots: { "parts.top": text("b") } }, d2: { slots: { "parts.top": text("d2") } }, d1: { slots: { "parts.top": text("d1") } } });
    mounted = await mount(<Slot name="parts.top" exts={exts} />);
    expect([...mounted.host.querySelectorAll("[data-ext]")].map((e) => e.textContent)).toEqual(["b", "d1", "d2", "g"]);
    expect(slotComponents("parts.top", exts).map((c) => c.id)).toEqual(["b", "d1", "d2", "g"]);
  });
  it("passes the slot's props through", async () => {
    const Row: ComponentType<{ partId: string }> = ({ partId }) => <b data-ext="row">{partId}</b>;
    mounted = await mount(<Slot name="guide.kitRow" partId="servo-sg90" exts={reg({ d1: { slots: { "guide.kitRow": Row } } })} />);
    expect(mounted.host.textContent).toBe("servo-sg90");
  });
  it("one stream's bug cannot blank the others: its component renders nothing and the error is logged", async () => {
    const Broken: ComponentType = () => {
      throw new Error("stream bug");
    };
    const quiet = quietErrors();
    try {
      mounted = await mount(<Slot name="parts.top" exts={reg({ b: { slots: { "parts.top": text("b") } }, d1: { slots: { "parts.top": Broken } }, d2: { slots: { "parts.top": text("d2") } } })} />);
      expect([...mounted.host.querySelectorAll("[data-ext]")].map((e) => e.textContent)).toEqual(["b", "d2"]);
      expect(quiet.calls.some((c) => c.some((a) => String(a).includes("d1") && String(a).includes("parts.top")))).toBe(true);
    } finally {
      quiet.restore();
    }
  });
  describe("the three REPLACES slots", () => {
    const cases: [SlotId, StreamId, StreamId][] = [
      ["parts.total", "d1", "a"],
      ["export.costLine", "d1", "f"],
      ["guide.install", "i", "h"],
    ];
    it.each(cases)("%s: the default shows with none registered, only owner %s replaces it, and %s is ignored", async (name, owner, other) => {
      const slot = (exts: ExtEntry[]) => <Slot name={name as "parts.total"} fallback={<i data-ext="default">default</i>} exts={exts} />;
      mounted = await mount(slot(reg({})));
      expect(mounted.host.textContent).toBe("default");
      await mounted.rerender(slot(reg({ [other]: { slots: { [name]: text("other") } } })));
      expect(mounted.host.textContent).toBe("default");
      await mounted.rerender(slot(reg({ [other]: { slots: { [name]: text("other") } }, [owner]: { slots: { [name]: text("owner") } } })));
      expect(mounted.host.textContent).toBe("owner");
    });
    it("an owner whose component throws falls back to the default content", async () => {
      const Broken: ComponentType = () => {
        throw new Error("stream bug");
      };
      const quiet = quietErrors();
      try {
        mounted = await mount(<Slot name="parts.total" fallback={<i>default</i>} exts={reg({ d1: { slots: { "parts.total": Broken } } })} />);
        expect(mounted.host.textContent).toBe("default");
      } finally {
        quiet.restore();
      }
    });
  });
});

describe("top bar items and mounts", () => {
  it("are listed in stream order", () => {
    const A = text("A"), B1 = text("B1"), B2 = text("B2"), I = text("I");
    const exts = reg({ i: { topbar: [{ id: "robots", Item: I }], mount: I }, b: { topbar: [{ id: "undo", Item: B1 }, { id: "history", Item: B2 }], mount: B1 }, a: { topbar: [{ id: "library", Item: A }] } });
    expect(topbarItems(exts).map((t) => t.key)).toEqual(["a:library", "b:undo", "b:history", "i:robots"]);
    expect(topbarItems(exts).map((t) => t.Item)).toEqual([A, B1, B2, I]);
    expect(mounts(exts).map((m) => m.id)).toEqual(["b", "i"]);
  });
});

describe("events", () => {
  const doc = designWith(["clock"]);
  const payload: AppEvents["pack:downloaded"] = { designId: "d-1", revision: revisionOf(doc), snapshot: designSnapshot(doc), at: "2026-12-21T10:00:00.000Z" };
  it("with no listener, emit does nothing and does not throw", () => {
    expect(() => emit("pack:downloaded", payload)).not.toThrow();
    expect(() => emitTo(reg({}), "parts:bought", payload)).not.toThrow();
  });
  it("calls each stream's listener for that event, in stream order, with the payload", () => {
    const seen: string[] = [];
    const exts = reg({
      h: { on: { "install:succeeded": () => seen.push("h:install"), "pack:downloaded": (p) => seen.push(`h:${p.designId}`) } },
      b: { on: { "pack:downloaded": (p) => seen.push(`b:${p.revision}`), "parts:bought": () => seen.push("b:bought") } },
    });
    emitTo(exts, "pack:downloaded", payload);
    expect(seen).toEqual([`b:${payload.revision}`, "h:d-1"]);
  });
  it("a listener that throws is caught and logged, and the next one still runs", () => {
    const quiet = quietErrors();
    try {
      const after = vi.fn();
      emitTo(reg({ b: { on: { "parts:bought": () => { throw new Error("listener bug"); } } }, h: { on: { "parts:bought": after } } }), "parts:bought", payload);
      expect(after).toHaveBeenCalledWith(payload);
      expect(quiet.calls.some((c) => c.some((a) => String(a).includes("parts:bought")))).toBe(true);
    } finally {
      quiet.restore();
    }
  });
});

describe("<TopbarDialogButton>", () => {
  const Body: ComponentType<{ onClose: () => void }> = ({ onClose }) => (
    <div>
      <p data-ext="body">library body</p>
      <button onClick={onClose}>Done</button>
    </div>
  );
  it("is a ghost button; the dialog and its body appear only once it is pressed", async () => {
    mounted = await mount(<TopbarDialogButton label="Library" Dialog={Body} />);
    const button = mounted.host.querySelector("button")!;
    expect(button.className).toBe("ghost");
    expect(button.textContent).toBe("Library");
    expect(document.querySelector("dialog")).toBeNull();
    expect(document.querySelector("[data-ext=body]")).toBeNull();
    await click(button);
    const dialog = document.querySelector("dialog")!;
    expect(dialog.className).toBe("sheet");
    expect(dialog.hasAttribute("open")).toBe(true);
    expect(document.getElementById(dialog.getAttribute("aria-labelledby")!)!.textContent).toBe("Library");
    expect(dialog.querySelector("[data-ext=body]")!.textContent).toBe("library body");
  });
  it("closes from its ✕ button and from the body's onClose", async () => {
    mounted = await mount(<TopbarDialogButton label="Library" title="Robot library" Dialog={Body} />);
    await click(mounted.host.querySelector("button"));
    expect(document.querySelector("dialog h2")!.textContent).toBe("Robot library");
    await click(document.querySelector('dialog button[aria-label="Close"]'));
    expect(document.querySelector("dialog")).toBeNull();
    await click(mounted.host.querySelector("button"));
    await click([...document.querySelectorAll("dialog button")].find((b) => b.textContent === "Done"));
    expect(document.querySelector("dialog")).toBeNull();
  });
});
