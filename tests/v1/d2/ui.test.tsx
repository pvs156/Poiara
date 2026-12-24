// @vitest-environment jsdom
/** Item 11 in the Parts tab and the guide: the controls a builder presses, on the real store. */
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { act } from "react";

vi.mock("@/ui/Viewer", () => ({ Viewer: () => null }));
vi.mock("@/geometry/client", () => ({ buildInWorker: () => new Promise(() => {}), openInWorker: () => new Promise(() => {}) }));

import { PartsStep } from "@/ui/steps/Parts";
import { EXT } from "@/ui/ext";
import type { AppEvents } from "@/ui/ext/events";
import { closeChecks } from "@/ui/sourcing/actions";
import { KitRow } from "@/ui/sourcing/KitRow";
import { SourcingUpkeep } from "@/ui/sourcing/SourcingUpkeep";
import { useProject } from "@/model/store";
import { designSnapshot, revisionOf } from "@/model/v1/revision";
import { deriveFor } from "@/derive/design";
import { partSpec } from "@/catalog/partSpecs";
import { SUBSTITUTES } from "@/catalog/substitutes";
import type { PartId } from "@/model/ids";
import type { ProjectDoc } from "@/model/project";
import { olderWith as designWith, saved } from "../_kit/docs";
import { change, click, mount, type Mounted } from "../_kit/render";
import { openDesign } from "../_kit/screens";

const SCREEN = "ips-2.4-st7789" as const;
let m: Mounted;
let bought: AppEvents["parts:bought"][] = [];
const b = EXT.find((e) => e.id === "b")!.ext;
const before = b.on;
beforeEach(() => {
  bought = [];
  b.on = { "parts:bought": (p) => void bought.push(p) };
});
afterEach(async () => {
  b.on = before;
  SUBSTITUTES.length = realEntries;
  await m?.unmount();
});
const realEntries = SUBSTITUTES.length;

const open = async (doc: ProjectDoc = designWith(["clock", "face", "nod"])) => {
  openDesign(doc, "parts");
  m = await mount(<PartsStep />);
};
const doc = () => useProject.getState().project;
const row = (id: PartId) => m.host.querySelector(`[data-purchase="${id}"]`)!;
const select = (id: PartId) => row(id).querySelector("select")!;
const pick = (id: PartId, value: string) =>
  act(async () => {
    const s = select(id);
    s.value = value;
    s.dispatchEvent(new Event("change", { bubbles: true }));
  });
const button = (root: Element, name: string | RegExp) => [...root.querySelectorAll("button")].find((x) => (typeof name === "string" ? x.textContent === name : name.test(x.textContent ?? "")));
const answer = (id: PartId, check: string, yes: boolean) => click(button(row(id).querySelector(`[data-check="${check}"]`)!, yes ? "Yes" : "No"));
const status = (id: PartId) => doc().sourcing?.lines[id]?.status;

describe("the purchase status in a parts row", () => {
  it("starts at Not ordered; Ordered is stored with the row's quantity, without bumping rev", async () => {
    await open();
    expect(select("screws-m2x8").selectedOptions[0].textContent).toBe("Not ordered");
    const rev = useProject.getState().rev;
    await pick("screws-m2x8", "ordered");
    expect(doc().sourcing!.lines["screws-m2x8"]).toMatchObject({ status: "ordered", qty: 10 });
    expect(useProject.getState().rev).toBe(rev);
    expect(m.host.querySelector(".src-summary")!.textContent).toContain("1 ordered");
    await pick("screws-m2x8", "needed");
    expect(status("screws-m2x8")).toBeUndefined();
    expect(useProject.getState().rev).toBe(rev);
  });
  it("Checked by you and Does not match can only come from the checks", async () => {
    await open();
    const options = [...select(SCREEN).options];
    expect(options.map((o) => [o.textContent, o.disabled])).toEqual([["Not ordered", false], ["Ordered", false], ["Received", false], ["Checked by you", true], ["Does not match", true]]);
  });
  it("has a name that says which part it is for", async () => {
    await open();
    expect(select("servo-sg90").getAttribute("aria-label")).toBe("Purchase status: SG90 micro servo");
  });
});

describe("parts:bought", () => {
  it("the first Ordered at a revision emits it once, with the design as it is", async () => {
    await open();
    await pick("servo-sg90", "ordered");
    await pick("screws-m2x8", "ordered");
    expect(bought).toHaveLength(1);
    expect(bought[0]).toMatchObject({ designId: useProject.getState().openId, revision: revisionOf(doc()), snapshot: designSnapshot(doc()) });
    expect(Number.isNaN(Date.parse(bought[0].at))).toBe(false);
  });
  it("Received does not emit it; a changed design emits it again", async () => {
    await open();
    await pick("servo-sg90", "received");
    expect(bought).toHaveLength(0);
    await pick("screws-m2x8", "ordered");
    await change(() => useProject.getState().set(deriveFor(doc(), ["clock", "face", "nod", "alarm-sound"], doc().shell.styleId).patch));
    await pick("buzzer-passive-12mm", "ordered");
    expect(bought.map((e) => e.revision)).toHaveLength(2);
    expect(new Set(bought.map((e) => e.revision)).size).toBe(2);
  });
});

describe("ordering more at a changed design", () => {
  const twelve = () => change(() => useProject.getState().set({ parts: doc().parts.map((l) => (l.partId === "screws-m2x8" ? { ...l, qty: 12 } : l)) }));
  it("I ordered 2 more announces the new revision once, with the design those parts are for", async () => {
    await open();
    await pick("screws-m2x8", "ordered");
    expect(bought).toHaveLength(1);
    await twelve();
    await click(button(m.host.querySelector(".src-changes")!, "I ordered 2 more"));
    expect(bought).toHaveLength(2);
    expect(bought[1]).toMatchObject({ designId: useProject.getState().openId, revision: revisionOf(doc()), snapshot: designSnapshot(doc()) });
    expect(doc().sourcing!.bought).toEqual(bought.map((e) => e.revision));
    await pick("servo-sg90", "ordered");
    expect(bought).toHaveLength(2);
  });
  it("does not announce it again when another part was already ordered at that revision", async () => {
    await open();
    await pick("screws-m2x8", "ordered");
    await twelve();
    await pick("servo-sg90", "ordered");
    await click(button(m.host.querySelector(".src-changes")!, "I ordered 2 more"));
    expect(bought).toHaveLength(2);
  });
});

describe("receiving a part", () => {
  it("Received opens the part's own checks; all yes gives Checked by you", async () => {
    await open();
    await pick(SCREEN, "received");
    const checks = partSpec(SCREEN)!.checks;
    expect([...row(SCREEN).querySelectorAll("[data-check]")].map((e) => e.getAttribute("data-check"))).toEqual(checks.map((c) => c.id));
    expect(button(row(SCREEN), "Save checks")!.disabled).toBe(true);
    for (const c of checks) await answer(SCREEN, c.id, true);
    await click(button(row(SCREEN), "Save checks"));
    expect(status(SCREEN)).toBe("verified");
    expect(select(SCREEN).selectedOptions[0].textContent).toBe("Checked by you");
    expect(row(SCREEN).querySelector("[data-check]")).toBeNull();
    expect(m.host.querySelector(".src-summary")!.textContent).toContain(`1 of ${doc().parts.length} checked`);
  });
  it("a failed check stores the mismatch and offers a replacement, which goes back to Not ordered with the failed requirement beside the search links", async () => {
    await open();
    await pick(SCREEN, "received");
    await answer(SCREEN, "driver", false);
    await click(button(row(SCREEN), "Save checks"));
    expect(doc().sourcing!.lines[SCREEN]).toMatchObject({ status: "mismatch", failedChecks: ["driver"] });
    expect(row(SCREEN).textContent).toContain("Does not match");
    const failed = partSpec(SCREEN)!.checks.find((c) => c.id === "driver")!.text;
    expect(row(SCREEN).textContent).toContain(failed);
    await click(button(row(SCREEN), "Order a replacement"));
    expect(status(SCREEN)).toBeUndefined();
    const note = row(SCREEN).querySelector(".src-replace")!;
    expect(note.textContent).toContain(failed);
    expect([...note.querySelectorAll("a")].map((a) => a.textContent)).toEqual(["Amazon.com", "AliExpress"]);
  });
  it("with no approved alternative it says so; with one registered it is offered beside the replacement", async () => {
    await open();
    const fail = async () => {
      await pick("servo-sg90", "received");
      await answer("servo-sg90", "model", false);
      await click(button(row("servo-sg90"), "Save checks"));
    };
    await fail();
    expect(row("servo-sg90").querySelector(".sub-option")).toBeNull();
    await m.unmount();
    SUBSTITUTES.push({ from: "servo-sg90", to: "buzzer-passive-12mm", label: "A made-up servo", evidence: "datasheet", note: "Only in this unit check." });
    await open();
    await fail();
    expect(row("servo-sg90").querySelector(".sub-option")!.textContent).toContain("A made-up servo");
    expect(button(row("servo-sg90"), "Order a replacement")).toBeTruthy();
  });
  it("changing the status closes the open checks", async () => {
    await open();
    await pick(SCREEN, "received");
    await pick(SCREEN, "ordered");
    expect(row(SCREEN).querySelector("[data-check]")).toBeNull();
    expect(status(SCREEN)).toBe("ordered");
  });
  it("marking another part keeps the answers given so far", async () => {
    await open();
    await pick(SCREEN, "received");
    await answer(SCREEN, "driver", false);
    await pick("screws-m2x8", "ordered");
    expect(button(row(SCREEN).querySelector('[data-check="driver"]')!, "No")!.getAttribute("aria-pressed")).toBe("true");
  });
  it("Not now keeps the answers given so far, and so does a reload", async () => {
    await open();
    await pick(SCREEN, "received");
    await answer(SCREEN, "driver", true);
    const pressed = () => button(row(SCREEN).querySelector('[data-check="driver"]')!, "Yes")!.getAttribute("aria-pressed");
    await click(button(row(SCREEN), "Not now"));
    await click(button(row(SCREEN), "Check it"));
    expect(pressed()).toBe("true");
    const back = saved(doc());
    await m.unmount();
    closeChecks(); // which checks are open is page state: a reload starts with none
    await open(back);
    await click(button(row(SCREEN), "Check it"));
    expect(pressed()).toBe("true");
  });
  it("changing a part that was checked asks first; keeping it changes nothing", async () => {
    const checked: ProjectDoc = { ...designWith(["clock", "face", "nod"]), sourcing: { lines: { [SCREEN]: { status: "verified", qty: 1, specRev: 1, updatedAt: "x" } } } };
    await open(checked);
    for (const [value, label] of [["ordered", "Ordered"], ["received", "Received"], ["needed", "Not ordered"]] as const) {
      await pick(SCREEN, value);
      expect(status(SCREEN)).toBe("verified");
      expect(row(SCREEN).textContent).toContain(`Change it to “${label}”?`);
      await click(button(row(SCREEN), "Keep the result"));
      expect(row(SCREEN).textContent).not.toContain("Change it to");
      expect(status(SCREEN)).toBe("verified");
    }
    await pick(SCREEN, "ordered");
    await click(button(row(SCREEN), "Change to Ordered"));
    expect(status(SCREEN)).toBe("ordered");
    expect(row(SCREEN).textContent).not.toContain("Change it to");
  });
  it("a part that did not match asks only before its result is forgotten: ordering again remembers what failed", async () => {
    const bad = { status: "mismatch" as const, qty: 1, specRev: 1, updatedAt: "x", failedChecks: ["driver"] };
    await open({ ...designWith(["clock", "face", "nod"]), sourcing: { lines: { [SCREEN]: bad, "servo-sg90": { ...bad, failedChecks: ["model"] } } } });
    await pick(SCREEN, "ordered");
    expect(status(SCREEN)).toBe("ordered");
    expect(doc().sourcing!.replacing?.[SCREEN]).toEqual(["driver"]);
    await pick("servo-sg90", "needed");
    expect(status("servo-sg90")).toBe("mismatch");
    await click(button(row("servo-sg90"), "Change to Not ordered"));
    expect(status("servo-sg90")).toBeUndefined();
  });
  it("Not now closes the checks and leaves the part Received, with a way back", async () => {
    await open();
    await pick(SCREEN, "received");
    await click(button(row(SCREEN), "Not now"));
    expect(status(SCREEN)).toBe("received");
    expect(row(SCREEN).querySelector("[data-check]")).toBeNull();
    await click(button(row(SCREEN), "Check it"));
    expect(row(SCREEN).querySelector("[data-check]")).not.toBeNull();
  });
});

describe("a row's details", () => {
  it("show the spec, the drawing, the soldering badge, the relabelled links and the alternative line", async () => {
    await open();
    const detail = m.host.querySelector(`[data-spec="esp32s3-devkitc1"]`)!;
    for (const b of partSpec("esp32s3-devkitc1")!.mustMatch) expect(detail.textContent).toContain(b);
    expect(detail.querySelector("svg[role=img]")).not.toBeNull();
    expect(detail.querySelector(".src-solder")!.textContent).toBe("May need soldering");
    expect(detail.textContent).toContain("Search (not an approved listing)");
    expect(detail.querySelectorAll("a")).toHaveLength(2);
    expect(detail.textContent).toContain("No approved alternative yet");
  });
});

describe("the jumper wires", () => {
  const WIRES = "wires-dupont-ff-20" as const;
  it("the row, its details and its checks say how many this design uses", async () => {
    await open();
    const n = doc().pins.length;
    expect(row(WIRES).textContent).toContain(`1 pack, at least ${n} wires`);
    expect(m.host.querySelector(`[data-spec="${WIRES}"]`)!.textContent).toContain(`at least ${n} in all`);
    await pick(WIRES, "received");
    expect(row(WIRES).querySelector('[data-check="count"]')!.textContent).toContain(`at least ${n} in all`);
    await answer(WIRES, "count", false);
    await click(button(row(WIRES), "Save checks"));
    expect(row(WIRES).querySelector(".src-bad")!.textContent).toContain(`at least ${n} in all`);
    expect(row("screws-m2x8").textContent).not.toContain("pack");
  });
});

describe("the banner above the list", () => {
  it("order the servo, remove nod: it says so until dismissed, and the purchase is kept", async () => {
    await open();
    await pick("servo-sg90", "ordered");
    await change(() => useProject.getState().set(deriveFor(doc(), ["clock", "face"], doc().shell.styleId).patch));
    const banner = m.host.querySelector(".src-changes")!;
    expect(banner.textContent).toContain("SG90 micro servo");
    expect(banner.textContent).toContain("No longer in this design");
    await click(button(banner, "Dismiss"));
    expect(m.host.querySelector(".src-changes")).toBeNull();
    expect(status("servo-sg90")).toBe("ordered");
  });
  it("Buy 2 more is settled by ordering them", async () => {
    await open();
    await pick("screws-m2x8", "ordered");
    await change(() => useProject.getState().set({ parts: doc().parts.map((l) => (l.partId === "screws-m2x8" ? { ...l, qty: 12 } : l)) }));
    const banner = m.host.querySelector(".src-changes")!;
    expect(banner.textContent).toContain("Buy 2 more");
    await click(button(banner, "I ordered 2 more"));
    expect(doc().sourcing!.lines["screws-m2x8"]).toMatchObject({ qty: 12, status: "ordered" });
    expect(m.host.querySelector(".src-changes")).toBeNull();
  });
  it("Re-check on a checked part opens its checks; on an ordered one it can be confirmed", async () => {
    const at = "2026-12-21T10:00:00.000Z";
    await open({ ...designWith(["clock", "face", "nod"]), sourcing: { lines: { "servo-sg90": { status: "verified", qty: 1, specRev: 0, updatedAt: at }, [SCREEN]: { status: "ordered", qty: 1, specRev: 0, updatedAt: at } } } });
    const item = (id: PartId) => m.host.querySelector(`.src-changes [data-change="${id}"]`)!;
    expect(item("servo-sg90").textContent).toContain("Re-check");
    await click(button(item("servo-sg90"), "Check again"));
    expect(row("servo-sg90").querySelector("[data-check]")).not.toBeNull();
    await click(button(item(SCREEN), "It still matches"));
    expect(doc().sourcing!.lines[SCREEN]).toMatchObject({ status: "ordered", specRev: partSpec(SCREEN)!.specRev });
    expect(m.host.querySelector(".src-changes")).toBeNull();
  });
  it("a dismissed part that comes back is reported again if it is dropped again", async () => {
    const at = "2026-12-21T10:00:00.000Z";
    openDesign({ ...designWith(["clock", "face", "nod"]), sourcing: { lines: { "servo-sg90": { status: "ordered", qty: 1, specRev: 1, updatedAt: at } }, dismissed: ["servo-sg90"] } });
    m = await mount(<SourcingUpkeep />);
    expect(m.host.innerHTML).toBe("");
    expect(doc().sourcing!.dismissed).toEqual([]);
  });
  it("a design with no parts shows no summary and no checklist button", async () => {
    await open({ ...designWith(["clock"]), parts: [], pins: [] });
    expect(m.host.querySelector(".src-summary")).toBeNull();
    expect(button(m.host, "Download shopping checklist")).toBeUndefined();
  });
});

describe("the kit step", () => {
  it.each([["ordered", "Ordered"], ["received", "Received"], ["verified", "Checked by you"], ["mismatch", "Does not match"]] as const)("%s reads %s", async (s, label) => {
    openDesign({ ...designWith(["clock", "nod"]), sourcing: { lines: { "servo-sg90": { status: s, qty: 1, specRev: 1, updatedAt: "2026-12-21T10:00:00.000Z" } } } });
    m = await mount(<KitRow partId="servo-sg90" />);
    expect(m.host.textContent).toContain(label);
  });
  it("shows nothing for a part with no entry", async () => {
    openDesign(designWith(["clock", "nod"]));
    m = await mount(<KitRow partId="servo-sg90" />);
    expect(m.host.innerHTML).toBe("");
  });
});
