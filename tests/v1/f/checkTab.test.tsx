// @vitest-environment jsdom
/** The Check tab in the real workspace tabs: rows, counts, answers, fixes, cheaper versions, measurements. */
import { act } from "react";
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import type { Check } from "@/feasibility/types";
import { estimateCost } from "@/cost/estimate";
import { newProject, type ProjectDoc } from "@/model/project";
import { useProject } from "@/model/store";
import { useUi } from "@/ui/state";
import { BotTabs } from "@/ui/workspace/BotTabs";
import { ReadinessBadge } from "@/ui/Readiness";
import { mounts, visibleTabs } from "@/ui/ext";
import { designWith as todaysDesign, olderWith as designWith } from "../_kit/docs";
import { GOOD } from "../_kit/fields";
import { change, click, mount, type Mounted } from "../_kit/render";
import { openDesign, texts } from "../_kit/screens";

const fakes = vi.hoisted(() => ({ list: [] as unknown[], checkpoints: [] as string[], unknown: null as string[] | null, refuse: false, onSearch: () => {} }));
/** The real estimate, with what it leaves out set by a test. */
vi.mock("@/cost/estimate", async (load) => {
  const real = await load<typeof import("@/cost/estimate")>();
  return { ...real, estimateCost: (i: Parameters<typeof real.estimateCost>[0]) => ({ ...real.estimateCost(i), ...(fakes.unknown ? { unknown: fakes.unknown } : {}) }) };
});
/** The real change, unless a test has it refused. */
vi.mock("@/derive/design", async (load) => {
  const real = await load<typeof import("@/derive/design")>();
  return { ...real, deriveFor: (...a: Parameters<typeof real.deriveFor>) => (fakes.refuse ? { patch: {}, refusals: ["There's no room for that."], note: null } : real.deriveFor(...a)) };
});
vi.mock("@/check/cheaper", async (load) => {
  const real = await load<typeof import("@/check/cheaper")>();
  return { ...real, cheaperVariants: (...a: Parameters<typeof real.cheaperVariants>) => (fakes.onSearch(), real.cheaperVariants(...a)) };
});
vi.mock("@/feasibility/checks/e", () => ({ checks: [() => fakes.list] }));
vi.mock("@/stores/checkpoint", () => ({ checkpoint: (reason: string) => (fakes.checkpoints.push(reason), null), restoreVersion: () => false }));

const all = () => designWith(["clock", "reminders", "face", "nod", "speech"]);
/** Today's parts: nothing about them fails. */
const good = () => todaysDesign(["clock", "reminders", "face", "speech"]);
const doc = () => useProject.getState().project;
const on = () => doc().features.filter((f) => f.enabled).map((f) => f.id);
const noGround = (d: ProjectDoc): ProjectDoc => ({ ...d, pins: d.pins.filter((p) => !(["servo-sg90", "ips-2.4-ili9341"].includes(p.partId) && p.partPin === "GND")) });

let m: Mounted;
const MountAll = () => mounts().map(({ id, Mount }) => <Mount key={id} />);
async function show(d: ProjectDoc) {
  openDesign(d, "check");
  m = await mount(
    <>
      <MountAll />
      <ReadinessBadge />
      <BotTabs onStartGuide={() => {}} />
    </>,
  );
}
const row = (id: string) => m.host.querySelector<HTMLElement>(`[data-check="${id}"]`);
const status = (id: string) => row(id)?.querySelector(".check-status")?.textContent;
const button = (name: string | RegExp, within: ParentNode = m.host) => [...within.querySelectorAll("button")].find((b) => (typeof name === "string" ? b.textContent?.trim() === name : name.test(b.textContent ?? "")));
const count = () => m.host.querySelector('[data-testid="check-count"]')?.textContent ?? "";
const badge = () => m.host.querySelector('[data-testid="readiness-badge"]')?.textContent;
const group = (label: string) => m.host.querySelector<HTMLElement>(`[role="group"][aria-label="${label}"]`)!;
async function type(el: HTMLInputElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
const budgetBox = () => m.host.querySelector<HTMLInputElement>("#check-budget")!;

beforeEach(() => {
  fakes.list = [];
  fakes.checkpoints = [];
  fakes.unknown = null;
  fakes.refuse = false;
  fakes.onSearch = () => {};
});
afterEach(async () => {
  await m?.unmount();
});

describe("the Check tab", () => {
  it("sits after Wiring, and the readiness badge opens it", async () => {
    const tabs = visibleTabs();
    expect(tabs.indexOf("check")).toBe(tabs.indexOf("wiring") + 1);
    await show(all());
    await change(() => useUi.getState().setTab("parts"));
    await click(m.host.querySelector('[data-testid="readiness-badge"]'));
    expect(m.host.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe("Check");
  });
  it("shows every check from the registry, once, each with a status word and its detail", async () => {
    await show({ ...all(), unsupported: ["plays music"] });
    const rows = [...m.host.querySelectorAll<HTMLElement>("[data-check]")];
    expect(rows.length).toBeGreaterThan(15);
    expect(new Set(rows.map((r) => r.dataset.check)).size).toBe(rows.length);
    for (const r of rows) {
      expect(["Pass", "Fail", "Unknown", "Left out"], r.dataset.check).toContain(r.querySelector(".check-status")?.textContent);
      expect(r.querySelector(".check-detail")?.textContent, r.dataset.check).toMatch(/\.$/);
    }
    expect(status("f.unsupported.0")).toBe("Left out");
  });
  it("counts the fails and unknowns in the header, and recounts on every change", async () => {
    await show({ ...good(), unsupported: ["plays music"] });
    const rows = () => texts(m.host.querySelectorAll(".check-status"));
    const of = (word: string) => rows().filter((s) => s === word).length;
    const counted = () => `${of("Fail") ? `${of("Fail")} fail, ` : ""}${of("Left out")} left out, ${rows().filter((s) => s === "Unknown").length} unknown`;
    expect(count()).toContain(counted());
    expect(count()).toContain("1 left out");
    await click(button("No", group("Is there Wi-Fi where the bot will sit?")));
    expect(count()).toContain("1 fail");
    expect(count()).toContain(counted());
  });
  it("the count leads to the first fail in the order shown, and offers nothing when there is none", async () => {
    await show({ ...noGround(good()), intake: { wifi: "no" } });
    const failing = [...m.host.querySelectorAll<HTMLElement>('[data-check][data-status="fail"]')].map((r) => r.dataset.check);
    expect(failing).toEqual(["f.wiring", "f.online"]);
    await click(button("Go to the first fail"));
    expect(document.activeElement).toBe(row("f.wiring"));
    await m.unmount();
    await show(good());
    expect(button("Go to the first fail")).toBeUndefined();
  });
  it("no text on it claims a physical test", async () => {
    await show(all());
    const panel = m.host.querySelector('[role="tabpanel"]')!;
    expect(panel.textContent).not.toMatch(/\b(tested|verified|qualified)\b/i);
  });
  it("a design with no parts says so and offers a way on", async () => {
    await show(newProject(""));
    expect(m.host.querySelector('[role="tabpanel"]')!.textContent).toMatch(/no parts yet/);
    expect(m.host.querySelectorAll("[data-check]")).toHaveLength(0);
    await click(button("Go to Bot"));
    expect(useUi.getState().tab).toBe("bot");
  });
});

describe("answers", () => {
  it("are written to doc.intake beside what is already there, and do not count as a design change", async () => {
    await show({ ...all(), intake: { ...GOOD.intake } });
    const rev = useProject.getState().rev;
    await click(button("Not sure", group("Can you solder?")));
    await click(button("Yes", group("Can you solder?")));
    await click(button("Office or school network", group("Is there Wi-Fi where the bot will sit?")));
    await type(budgetBox(), "75.50");
    expect(doc().intake).toEqual({ ...GOOD.intake, canSolder: "yes", wifi: "restricted", budgetUsd: 75.5 });
    expect(useProject.getState().rev).toBe(rev);
    expect(button("Yes", group("Can you solder?"))!.getAttribute("aria-pressed")).toBe("true");
  });
  it("the budget is labelled as the estimate it is compared with; clearing it makes the row unknown again", async () => {
    await show(all());
    expect(m.host.textContent).toContain("US catalogue estimate, before tax and shipping");
    expect(status("f.budget")).toBe("Unknown");
    // Enough for the priced parts, but shipping, tax and more have no price: nobody can say it fits.
    await type(budgetBox(), "500");
    expect(status("f.budget")).toBe("Unknown");
    expect(row("f.budget")!.textContent).toMatch(/of your \$500 for what has no price yet: .*I can't confirm the full budget yet/);
    expect(m.host.querySelector('.check-answers [data-testid="budget-line"]')!.textContent).toMatch(/I can't confirm the full budget yet/);
    expect(m.host.textContent).not.toMatch(/within your/);
    await click(button("Add prices", row("f.budget")!));
    expect(useUi.getState().tab).toBe("parts");
    await change(() => useUi.getState().setTab("check"));
    await type(budgetBox(), "");
    expect(status("f.budget")).toBe("Unknown");
    expect(doc().intake).toBeUndefined();
  });
  it("the budget's label follows the shipping and tax the estimate already counts", async () => {
    const label = () => m.host.querySelector("#check-budget-note")!.textContent;
    for (const [unknown, text] of [
      [["shipping", "tax", "printing"], "before tax and shipping"],
      [["tax"], "with your shipping, before tax"],
      [["shipping"], "with your tax, before shipping"],
      [["printing"], "with your tax and shipping"],
    ] as const) {
      fakes.unknown = [...unknown];
      await show(all());
      expect(label()).toBe(`Compared with the US catalogue estimate, ${text}`);
      await m.unmount();
    }
  });
  it("the soldering answer changes its row", async () => {
    await show(all());
    const said = () => row("f.soldering")!.querySelector(".check-detail")!.textContent;
    const asked = said();
    await click(button("No", group("Can you solder?")));
    expect(said()).toMatch(/you can't solder/);
    await click(button("Yes", group("Can you solder?")));
    expect(said()).not.toMatch(/you can't solder/);
    expect(said()).not.toBe(asked);
  });
  it("an amount that is not a budget is refused in words and not saved", async () => {
    await show({ ...all(), intake: { budgetUsd: 50 } });
    await type(budgetBox(), "-5");
    expect(m.host.querySelector('[role="alert"]')?.textContent).toMatch(/0 or more/);
    expect(budgetBox().getAttribute("aria-invalid")).toBe("true");
    expect(doc().intake).toEqual({ budgetUsd: 50 });
  });
  it("an unanswered row takes you to its question", async () => {
    await show(all());
    await click(button("Answer this", row("f.budget")!));
    expect(document.activeElement).toBe(budgetBox());
    await click(button("Answer this", row("f.online")!));
    expect(group("Is there Wi-Fi where the bot will sit?").contains(document.activeElement)).toBe(true);
  });
});

describe("fixes", () => {
  it("a tab fix goes to that tab", async () => {
    await show(all());
    await click(button("Go to Parts", row("f.availability")!));
    expect(useUi.getState().tab).toBe("parts");
  });
  it("Rebuild wiring clears a missing ground wire and the Not ready badge, after a checkpoint", async () => {
    await show(noGround(good()));
    expect(status("f.wiring")).toBe("Fail");
    expect(row("f.wiring")!.textContent).toContain("Stops export and install");
    expect(badge()).toBe("Not ready");
    await click(button("Rebuild wiring"));
    expect(status("f.wiring")).toBe("Pass");
    expect(badge()).toBe("Experimental");
    expect(fakes.checkpoints).toEqual(["before-regeneration"]);
    expect(document.activeElement).toBe(m.host.querySelector('[data-testid="check-count"]'));
  });
  it("on a built bot it asks first; No changes nothing", async () => {
    await show({ ...noGround(all()), installedAt: "2026-12-01T00:00:00.000Z" });
    const before = doc().pins;
    await click(button("Rebuild wiring"));
    expect(m.host.textContent).toContain("This bot is already built.");
    expect(doc().pins).toBe(before);
    await click(button("No, leave it"));
    expect(doc().pins).toBe(before);
    expect(fakes.checkpoints).toEqual([]);
    await click(button("Rebuild wiring"));
    await click(button("Yes, change it"));
    expect(status("f.wiring")).toBe("Pass");
  });
  it("on a built bot it names every wire that moves, and says to install again", async () => {
    const d = noGround(all());
    const pins = d.pins.map((p) => (p.partId === "servo-sg90" && p.partPin === "Signal" ? { ...p, boardPin: "GPIO42" } : p));
    await show({ ...d, pins, installedAt: "2026-12-01T00:00:00.000Z" });
    await click(button("Rebuild wiring"));
    const asked = m.host.querySelector('[role="group"][aria-label="This bot is already built"]')!;
    expect(texts(asked.querySelectorAll("li"))).toEqual(["Move the Signal wire of the SG90 micro servo from GPIO42 to GPIO6.", "Connect the ground wire (GND) of the SG90 micro servo to HUB-GND."]);
    expect(asked.textContent).toMatch(/Wiring tab.*install again/);
    expect(asked.textContent).not.toMatch(/swaps parts/);
  });
  it("on a built bot a fix that changes the parts still says it swaps parts", async () => {
    fakes.list = [{ id: "e.bed", group: "printer", label: "Print bed", status: "fail", detail: "Too big.", fix: { label: "Drop the servo", patch: (d: ProjectDoc) => ({ parts: d.parts.slice(0, 1), pins: [] }) } }] satisfies Check[];
    await show({ ...all(), installedAt: "2026-12-01T00:00:00.000Z" });
    await click(button("Drop the servo"));
    expect(m.host.querySelector('[role="group"][aria-label="This bot is already built"]')!.textContent).toMatch(/swaps parts/);
  });
  it("a fix that fails says so and leaves the design alone", async () => {
    const boom = { id: "e.bed", group: "printer", label: "Print bed", status: "fail", detail: "Too big.", fix: { label: "Choose a printer", patch: () => { throw new Error("no"); } } } satisfies Check;
    fakes.list = [boom];
    await show(all());
    const before = doc();
    await click(button("Choose a printer"));
    expect(row("e.bed")!.querySelector('[role="alert"]')?.textContent).toMatch(/couldn't/i);
    expect(doc()).toBe(before);
  });
});

describe("over budget", () => {
  const total = () => estimateCost({ doc: all(), inventory: [], pieceVolumesMm3: null }).remainingCents / 100;
  it("shows at least one cheaper version with its total and what you lose; applying it brings the design under", async () => {
    await show({ ...all(), intake: { budgetUsd: total() - 1 } });
    expect(status("f.budget")).toBe("Fail");
    const versions = [...m.host.querySelectorAll<HTMLElement>(".check-version")];
    expect(versions.length).toBeGreaterThan(0);
    expect(versions.length).toBeLessThanOrEqual(2);
    for (const v of versions) expect(v.textContent).toMatch(/\$\d+\.\d\d.*You lose: /);
    expect(m.host.textContent).toMatch(/body keeps its size/);
    const { shell } = doc();
    const had = on().length;
    await click(button("Use this version", versions[0]));
    expect(on().length).toBeLessThan(had);
    expect(doc().shell).toEqual(shell);
    // No longer over. What has no price yet keeps it from being a pass.
    expect(status("f.budget")).toBe("Unknown");
    expect(m.host.querySelector(".check-version")).toBeNull();
    expect(fakes.checkpoints).toEqual(["before-regeneration"]);
  });
  it("a version refused at the press says why, and leaves no version in History", async () => {
    await show({ ...all(), intake: { budgetUsd: total() - 1 } });
    const before = doc();
    fakes.refuse = true;
    await click(button("Use this version"));
    expect(m.host.querySelector('.check-version [role="alert"]')!.textContent).toBe("There's no room for that.");
    expect(doc()).toBe(before);
    expect(fakes.checkpoints).toEqual([]);
  });
  it("typing a budget shows its row before the cheaper versions are worked out", async () => {
    await show({ ...all(), intake: { budgetUsd: 5000 } });
    const shown: (string | null | undefined)[] = [];
    fakes.onSearch = () => shown.push(status("f.budget"));
    await type(budgetBox(), "1");
    expect(shown.length).toBeGreaterThan(0);
    expect(shown.every((s) => s === "Fail")).toBe(true);
    expect(m.host.textContent).toMatch(/cheapest possible total/);
  });
  it("asks before changing a built bot", async () => {
    await show({ ...all(), installedAt: "2026-12-01T00:00:00.000Z", layout: "zones", intake: { budgetUsd: total() - 1 } });
    const before = doc().features;
    await click(button("Use this version"));
    expect(doc().features).toEqual(before);
    await click(button("Yes, change it"));
    expect(on().length).toBeLessThan(before.length);
  });
  it("says the cheapest possible total when nothing fits", async () => {
    await show({ ...all(), intake: { budgetUsd: 1 } });
    expect(m.host.querySelector(".check-version")).toBeNull();
    expect(m.host.textContent).toMatch(/cheapest possible total is about \$\d+\.\d\d/);
  });
  it("offers nothing when the design is within budget", async () => {
    await show({ ...all(), intake: { budgetUsd: 5000 } });
    expect(m.host.textContent).not.toMatch(/Cheaper versions/);
  });
});

describe("measurements", () => {
  const tick = () => row("f.measure.servo-sg90")!.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
  it("ticking says you confirmed; unticking takes it back", async () => {
    await show(all());
    expect(row("f.measure.servo-sg90")!.textContent).toContain("I measured mine and it matches 22.8 × 12.2 × 22.7 mm");
    expect(status("f.measure.servo-sg90")).toBe("Unknown");
    const rev = useProject.getState().rev;
    await click(tick());
    expect(status("f.measure.servo-sg90")).toBe("Pass");
    expect(row("f.measure.servo-sg90")!.textContent).toMatch(/You confirmed/);
    expect(doc().measured).toEqual(["servo-sg90"]);
    expect(useProject.getState().rev).toBe(rev);
    await click(tick());
    expect(status("f.measure.servo-sg90")).toBe("Unknown");
  });
  it("removing the part clears its tick, so it is unknown again when the part comes back", async () => {
    await show({ ...all(), measured: ["servo-sg90", "ips-2.4-st7789"] });
    const { applyFeatures } = await import("@/ui/steps/apply");
    await change(() => void applyFeatures(["clock", "face"]));
    expect(doc().measured).toEqual(["ips-2.4-st7789"]);
    await change(() => void applyFeatures(["clock", "face", "nod"]));
    expect(status("f.measure.servo-sg90")).toBe("Unknown");
    expect(status("f.measure.ips-2.4-st7789")).toBe("Pass");
  });
});

describe("checks from other streams", () => {
  it("are shown in their group, and a blocking one stops the export", async () => {
    fakes.list = [
      { id: "e.bed", group: "printer", label: "Print bed", status: "fail", blocks: true, detail: "The body is 240 mm wide, and the bed 220 mm.", fix: { label: "Go to Export", tab: "export" } },
      { id: "e.material", group: "printer", label: "Material", status: "unknown", detail: "No material chosen." },
    ] satisfies Check[];
    await show(all());
    expect(status("e.bed")).toBe("Fail");
    expect(status("e.material")).toBe("Unknown");
    expect(row("e.bed")!.closest("section")!.querySelector("h2")!.textContent).toBe("Printer");
    expect(badge()).toBe("Not ready");
    await click(button("Go to Export", row("e.bed")!));
    expect(m.host.querySelector(".blockers")!.textContent).toContain("Print bed: The body is 240 mm wide");
    expect(button("Download build pack")!.disabled).toBe(true);
  });
  it("a fix that only points back at this tab is no button", async () => {
    fakes.list = [{ id: "e.bed", group: "printer", label: "Print bed", status: "fail", detail: "Too big.", fix: { label: "Go to Check", tab: "check" } }] satisfies Check[];
    await show(all());
    expect(button("Go to Check")).toBeUndefined();
  });
});

describe("the Export tab", () => {
  it("lists the report among what the pack holds", async () => {
    await show(all());
    await change(() => useUi.getState().setTab("export"));
    expect(m.host.querySelector(".pack-list")!.textContent).toContain("Feasibility report");
  });
});
