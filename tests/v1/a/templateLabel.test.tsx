// @vitest-environment jsdom
/** The header's template label: what it says, what its popover lists, and Reset to template. */
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";

const checkpoint = vi.hoisted(() => vi.fn());
vi.mock("@/stores/checkpoint", () => ({ checkpoint, restoreVersion: () => false }));

import { ext } from "@/ui/ext/streams/a";
import { getTemplate } from "@/catalog/templates";
import { instantiateTemplate } from "@/templates/instantiate";
import { templateStatus } from "@/templates/status";
import { deriveFor, restyle } from "@/derive/design";
import { useProject } from "@/model/store";
import type { ProjectDoc } from "@/model/project";
import { designWith } from "../_kit/docs";
import { mount, click, change, type Mounted } from "../_kit/render";
import { openDesign } from "../_kit/screens";

const Label = ext.slots!["topbar.afterBadge"]!;
const project = () => useProject.getState().project;
const fresh = () => instantiateTemplate(getTemplate("desk-clock")!);
const wide = (doc = fresh()): ProjectDoc => ({ ...doc, shell: { ...doc.shell, params: { ...doc.shell.params, width: 130, color: "#123456" } } });
let m: Mounted | null = null;
let ask: ReturnType<typeof vi.fn<(message?: string) => boolean>>;
beforeEach(() => {
  checkpoint.mockReset().mockReturnValue("v-1");
  ask = vi.fn<(message?: string) => boolean>(() => true);
  window.confirm = ask;
});
afterEach(async () => {
  await m?.unmount();
  m = null;
  document.body.innerHTML = "";
});
const label = () => m!.host.querySelector<HTMLButtonElement>("button.lib-label");
const pop = () => m!.host.querySelector<HTMLElement>(".lib-pop");
const reset = () => [...m!.host.querySelectorAll("button")].find((b) => b.textContent === "Reset to template");

describe("the template label", () => {
  it("shows nothing for a design from no template", async () => {
    openDesign(designWith(["clock"], "pod"));
    m = await mount(<Label />);
    expect(m.host.innerHTML).toBe("");
  });
  it("names the template; its popover says the design matches and offers no reset", async () => {
    openDesign(fresh());
    m = await mount(<Label />);
    expect(label()!.textContent).toContain("Desk clock v2");
    expect(label()!.getAttribute("aria-expanded")).toBe("false");
    expect(pop()).toBeNull();
    await click(label());
    expect(label()!.getAttribute("aria-expanded")).toBe("true");
    expect(pop()!.textContent).toContain("Matches the template");
    expect(pop()!.textContent).toContain("No physical build recorded yet");
    expect(reset()).toBeUndefined();
  });
  it("follows the design as it changes, and lists the differences", async () => {
    openDesign(fresh());
    m = await mount(<Label />);
    await click(label());
    await change(() => useProject.getState().set(wide()));
    expect(label()!.textContent).toContain("Modified from Desk clock v2");
    expect([...pop()!.querySelectorAll("li")].map((l) => l.textContent)).toEqual(["Width: 130 mm instead of 124 mm"]);
  });
  it("closes on Escape, on a press outside, and when another design opens", async () => {
    openDesign(wide());
    m = await mount(<Label />);
    await click(label());
    await change(() => void document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })));
    expect(pop()).toBeNull();
    expect(document.activeElement).toBe(label());
    await click(label());
    await change(() => void document.body.dispatchEvent(new Event("pointerdown", { bubbles: true })));
    expect(pop()).toBeNull();
    await click(label());
    await change(() => {
      useProject.getState().newDesign();
      useProject.getState().set(wide());
    });
    expect(pop()).toBeNull();
  });
});

describe("Reset to template", () => {
  it("asks first; No changes nothing and saves no version", async () => {
    ask.mockReturnValue(false);
    openDesign(wide());
    m = await mount(<Label />);
    const before = JSON.stringify(project());
    await click(label());
    await click(reset());
    expect(ask).toHaveBeenCalledTimes(1);
    expect(checkpoint).not.toHaveBeenCalled();
    expect(JSON.stringify(project())).toBe(before);
  });
  it("Yes saves a version of the design as it was, then puts the template back; colour, region, answers and guide ticks stay", async () => {
    const doc: ProjectDoc = {
      ...wide({ ...fresh(), ...deriveFor(fresh(), ["clock", "alarm-sound"], "pod").patch }),
      region: "GB",
      intake: { wifi: "yes" },
      guide: { completed: ["kit"], current: 1 },
      behavior: { rules: [] },
      substitutes: [],
    };
    openDesign(doc);
    checkpoint.mockImplementation(() => {
      expect(project().shell.params.width).toBe(130); // before the change, not after
      return "v-1";
    });
    m = await mount(<Label />);
    await click(label());
    await click(reset());
    expect(checkpoint.mock.calls).toEqual([["before-template-reset"]]);
    expect(templateStatus(project())).toEqual({ kind: "matches", diffs: [] });
    expect(project().behavior).toBeUndefined();
    expect(project().substitutes).toBeUndefined();
    expect(project().shell.params.color).toBe("#123456");
    expect([project().region, project().intake, project().guide.completed]).toEqual(["GB", { wifi: "yes" }, ["kit"]]);
    expect(pop()!.textContent).toContain("Matches the template");
  });
  it("another body goes back to the template's body and its colour", async () => {
    openDesign({ ...fresh(), ...restyle(fresh(), "retro-tv").patch });
    m = await mount(<Label />);
    await click(label());
    await click(reset());
    expect(project().shell).toEqual(fresh().shell);
  });
  it("still works when no version could be saved", async () => {
    checkpoint.mockReturnValue(null);
    openDesign(wide());
    m = await mount(<Label />);
    await click(label());
    await click(reset());
    expect(templateStatus(project()).kind).toBe("matches");
  });
  it("the question names what is lost: behavior rules when there are any, and a built bot's pieces and wiring", async () => {
    ask.mockReturnValue(false);
    openDesign(wide());
    m = await mount(<Label />);
    await click(label());
    await click(reset());
    expect(ask.mock.calls[0][0]).toContain("Desk clock v2");
    expect(ask.mock.calls[0][0]).not.toMatch(/behavior|built/);
    await change(() => useProject.getState().set({ installedAt: "2026-12-21T10:00:00.000Z", behavior: { rules: [{ id: "r1", on: true, when: { kind: "startup" }, do: [{ kind: "happy" }] }] } }));
    await click(reset());
    expect(ask.mock.calls[1][0]).toMatch(/behavior rules/);
    expect(ask.mock.calls[1][0]).toMatch(/already built/);
  });
  it("the question says that part swaps are undone, and that parts already bought may not match", async () => {
    ask.mockReturnValue(false);
    openDesign({ ...wide(), substitutes: [] });
    m = await mount(<Label />);
    await click(label());
    await click(reset());
    expect(ask.mock.calls[0][0]).not.toMatch(/swap|ordered/);
    const at = "2026-12-21T10:00:00.000Z";
    await change(() =>
      useProject.getState().set({
        substitutes: [{ from: "ips-2.4-st7789", to: "ips-1.69-st7789", at }],
        sourcing: { lines: { "ips-1.69-st7789": { status: "ordered", qty: 1, specRev: 1, updatedAt: at } } },
      }),
    );
    await click(reset());
    expect(ask.mock.calls[1][0]).toContain("Your part swaps are undone.");
    expect(ask.mock.calls[1][0]).toContain("Parts you have already ordered may no longer match the parts list.");
  });
});

describe("the label in a crowded top bar", () => {
  it("has a short form for a modified design; its name for a screen reader and its tooltip stay whole", async () => {
    openDesign(wide());
    m = await mount(<Label />);
    expect(m.host.querySelector(".lib-label .lib-short")!.textContent).toBe("Modified");
    expect(m.host.querySelector(".lib-label .lib-full")!.textContent).toBe("Modified from Desk clock v2");
    expect(label()!.getAttribute("aria-label")).toBe("Modified from Desk clock v2");
    expect(label()!.title).toBe("Modified from Desk clock v2");
  });
});
