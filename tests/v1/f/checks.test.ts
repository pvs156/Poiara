/** Stream F's rows, one block per id in the spec's table: what makes each pass, fail or stay unknown, and what blocks. */
import { describe, it, expect } from "vitest";
import type { PartSpec } from "@/catalog/partSpecs";
import { budgetCheck, solderingCheck } from "@/check/rows";
import { checks } from "@/feasibility/checks/f";
import { runChecksWith } from "@/feasibility/registry";
import type { Check } from "@/feasibility/types";
import { estimateCost } from "@/cost/estimate";
import { deriveFor } from "@/derive/design";
import { budgetIssues } from "@/derive/budgets";
import { assignPins } from "@/derive/assignPins";
import { wiringProblems } from "@/check/wiring";
import { allowedFeatures } from "@/geometry/styles";
import { FEATURE_IDS, STYLE_IDS, type FeatureId, type PartId } from "@/model/ids";
import { newProject, ProjectDocSchema, type ProjectDoc } from "@/model/project";
import { exportBlockers } from "@/ui/workspace/blockers";
import { deriveProject } from "@/ui/derive";
import { readinessOf } from "@/model/readiness";
import { designWith as todaysDesign, olderWith as designWith, LEGACY_DOC } from "../_kit/docs";
import { ctxOf } from "./_ctx";

const run = (doc: ProjectDoc, over = {}): Check[] => runChecksWith([{ stream: "f", checks }], ctxOf(doc, over));
const row = (doc: ProjectDoc, id: string, over = {}): Check => {
  const hit = run(doc, over).find((c) => c.id === id);
  if (!hit) throw new Error(`no row ${id}`);
  return hit;
};
/** The older parts stop at "Putting it together" whatever else is right: its own tests are at the end. */
const rest = (rows: Check[]) => rows.filter((c) => c.id !== "f.assembly");
const ids = (doc: ProjectDoc) => run(doc).map((c) => c.id);
const all = designWith(allowedFeatures("rounded-cube", [...FEATURE_IDS]), "rounded-cube");
const clock = designWith(["clock", "face"]);
/** Twenty servos: a parts list no feature change could make, as an imported file can hold. */
const hungry: ProjectDoc = { ...designWith(["clock", "nod"]), parts: designWith(["clock", "nod"]).parts.map((l) => (l.partId === "servo-sg90" ? { ...l, qty: 25 } : l)) };

describe("f.requirement and f.unsupported", () => {
  it("one pass for each enabled feature, none for one that is off", () => {
    const doc = { ...clock, features: [...clock.features, { id: "nod" as const, enabled: false }] };
    const rows = run(doc).filter((c) => c.id.startsWith("f.requirement."));
    expect(rows.map((c) => c.id)).toEqual(["f.requirement.clock", "f.requirement.face"]);
    for (const r of rows) expect(r).toMatchObject({ group: "requirements", status: "pass" });
  });
  it("one fail for each unsupported wish, which never blocks", () => {
    const doc = { ...clock, unsupported: ["plays\n music", "waters plants"] };
    const rows = run(doc).filter((c) => c.id.startsWith("f.unsupported."));
    expect(rows.map((c) => [c.id, c.status, Boolean(c.blocks)])).toEqual([["f.unsupported.0", "fail", false], ["f.unsupported.1", "fail", false]]);
    expect(rows[0].label).toBe("plays music");
    expect(rows[0].detail).toMatch(/not supported; it is left out/i);
  });
});

describe("f.availability", () => {
  it("is always unknown, and sends you to the store links", () => {
    expect(row(all, "f.availability")).toMatchObject({ group: "parts", status: "unknown", fix: { tab: "parts" } });
    expect(row(all, "f.availability").detail).toMatch(/open the store links/i);
  });
});

describe("f.power, f.pins and f.hub", () => {
  it("pass for every design the app makes, and each names its source", () => {
    for (const s of STYLE_IDS) {
      const doc = designWith(allowedFeatures(s, [...FEATURE_IDS]), s);
      for (const [id, source] of [["f.power", /from datasheet figures/], ["f.pins", /from datasheet figures/], ["f.hub", /from catalogue figures/]] as const) {
        expect(row(doc, id), `${s} ${id}`).toMatchObject({ status: "pass", blocks: true });
        expect(row(doc, id).detail).toMatch(source);
      }
    }
  });
  it("f.hub is unknown, and blocks nothing, when no USB-C power input feeds the hub", () => {
    const unfed = { ...all, parts: all.parts.filter((l) => l.partId !== "usbc-power-in"), pins: all.pins.filter((p) => p.partId !== "usbc-power-in") };
    expect(row(unfed, "f.wiring").status).toBe("pass");
    expect(row(unfed, "f.hub")).toMatchObject({ status: "unknown", fix: { tab: "bot" } });
    expect(row(unfed, "f.hub").detail).toMatch(/no USB-C power input/);
    expect(exportBlockers(deriveProject(unfed), rest(run(unfed)))).toEqual([]);
    // The way out the row names does add it.
    expect(designWith(["clock"]).parts.map((l) => l.partId)).toContain("usbc-power-in");
    expect(deriveFor(unfed, unfed.features.map((f) => f.id), unfed.shell.styleId).patch.parts!.map((l) => l.partId)).toContain("usbc-power-in");
  });
  it("f.power fails and blocks when the parts draw more than the adapter gives", () => {
    expect(budgetIssues(hungry.parts)).toEqual(["This draws more than a 3A adapter can give."]);
    expect(row(hungry, "f.power")).toMatchObject({ status: "fail", blocks: true, fix: { tab: "bot" } });
    expect(row(hungry, "f.power").detail).toMatch(/^This draws more than a 3A adapter can give.*from datasheet figures\.$/);
  });
  it("f.pins fails and blocks when the board runs out of pins", () => {
    const many: PartId[] = ["ips-2.4-st7789", "ips-1.69-st7789", "amp-max98357a", "mic-inmp441", "servo-sg90", "button-tact-12mm", "buzzer-passive-12mm"];
    const parts = many.map((partId) => ({ partId, qty: 1, role: "" })).concat([{ partId: "ips-2.4-st7789", qty: 1, role: "" }]);
    const doc = { ...clock, parts };
    expect(budgetIssues(parts)[0]).toMatch(/more pins than the board has free/);
    expect(row(doc, "f.pins")).toMatchObject({ status: "fail", blocks: true });
  });
  it("f.hub fails and blocks when the hub runs out of connections", () => {
    const doc = { ...all, parts: [...all.parts, ...all.parts] };
    expect(budgetIssues(doc.parts).some((t) => /power hub/.test(t))).toBe(true);
    expect(row(doc, "f.hub")).toMatchObject({ status: "fail", blocks: true });
    expect(row(doc, "f.hub").detail).toMatch(/GND.*from catalogue figures\.$/);
  });
  it("a bot from before the hub has no hub to run out of", () => {
    const old = ProjectDocSchema.parse(LEGACY_DOC);
    expect(row(old, "f.hub")).toMatchObject({ status: "pass" });
    expect(row(old, "f.hub").detail).toMatch(/no power hub/);
  });
  it("say fail exactly when budgetIssues has something to say", () => {
    for (const doc of [all, clock, hungry, { ...all, parts: [...all.parts, ...all.parts] }]) expect(["f.power", "f.pins", "f.hub"].filter((id) => row(doc, id).status === "fail")).toHaveLength(budgetIssues(doc.parts).length);
  });
});

describe("f.wiring", () => {
  const noGround: ProjectDoc = { ...all, pins: all.pins.filter((p) => !(p.partId === "servo-sg90" && p.partPin === "GND")) };
  it("passes for a whole table, legacy bots included, and says what it did not look at", () => {
    for (const doc of [all, clock, ProjectDocSchema.parse(LEGACY_DOC)]) expect(row(doc, "f.wiring")).toMatchObject({ group: "wiring", status: "pass", blocks: true });
    expect(row(all, "f.wiring").detail).toMatch(/table.*the real wires are yours to check/);
    // The hub's wire and a part's may share the board's 5V pin, so it can't say each pin has one wire.
    expect(row(all, "f.wiring").detail).not.toMatch(/every pin/i);
  });
  it("fails, blocks and names the wire when a ground row is missing", () => {
    expect(row(noGround, "f.wiring")).toMatchObject({ status: "fail", blocks: true });
    expect(row(noGround, "f.wiring").detail).toBe("The ground wire (GND) of the SG90 micro servo is missing.");
  });
  it("its fix is a pure patch of the pins that clears it", () => {
    const { fix } = row(noGround, "f.wiring");
    expect(fix!.label).toBe("Rebuild wiring");
    expect(fix!.tab).toBeUndefined();
    const patch = fix!.patch!(noGround);
    expect(patch).toEqual({ pins: assignPins(noGround.parts) });
    expect(wiringProblems({ ...noGround, ...patch })).toEqual([]);
  });
  it("counts the other problems", () => {
    expect(row({ ...all, pins: [] }, "f.wiring").detail).toMatch(/\(and \d+ more\)\.$/);
  });
  it("offers no rebuild when the board has too few pins", () => {
    const doc = { ...noGround };
    expect(row(doc, "f.wiring", { pinError: "No free signal pin left." }).fix).toMatchObject({ tab: "bot" });
    expect(row(doc, "f.wiring", { pinError: "No free signal pin left." }).fix!.patch).toBeUndefined();
  });
});

describe("f.fit and f.pin-assignment", () => {
  const tight: ProjectDoc = { ...clock, shell: { ...clock.shell, params: { ...clock.shell.params, width: 40, cornerRadius: 6 } } };
  it("fail from what the app already found, without blocking twice", () => {
    const fit = row(tight, "f.fit");
    expect(fit.status).toBe("fail");
    expect(fit.blocks).toBeFalsy();
    expect(fit.detail).toContain(deriveProject(tight).issues[0].message.replace(/\.$/, ""));
    expect(fit.detail).toMatch(/\(and 1 more\)\.$/);
    const pins = row(clock, "f.pin-assignment", { pinError: "No free signal pin left for the mic." });
    expect(pins).toMatchObject({ status: "fail", detail: "No free signal pin left for the mic." });
    expect(pins.blocks).toBeFalsy();
    expect(exportBlockers(deriveProject(tight), rest(run(tight)))).toHaveLength(1);
  });
  it("pass otherwise", () => {
    expect(row(clock, "f.fit")).toMatchObject({ status: "pass" });
    expect(row(clock, "f.fit").detail).toMatch(/from Poiara's catalogue sizes, not a datasheet\.$/);
    expect(row(clock, "f.pin-assignment")).toMatchObject({ status: "pass" });
  });
  it("f.pin-assignment does not pass beside a board with too few pins, as when a file lists a part twice", () => {
    const twice: ProjectDoc = { ...all, parts: [...all.parts, ...all.parts] };
    expect(deriveProject(twice).pinError).toBeNull();
    expect(row(twice, "f.pins").status).toBe("fail");
    expect(row(twice, "f.pin-assignment")).toMatchObject({ status: "fail", fix: { tab: "bot" } });
    expect(row(twice, "f.pin-assignment").blocks).toBeFalsy();
  });
});

describe("f.motion", () => {
  const nods = designWith(["clock", "nod"]);
  it("is there only with a servo", () => {
    expect(ids(clock)).not.toContain("f.motion");
    expect(ids(nods)).toContain("f.motion");
  });
  it("passes or fails from the nod sweep, from datasheet figures, and never blocks", () => {
    expect(row(nods, "f.motion")).toMatchObject({ group: "motion", status: "pass" });
    const low = { ...nods, shell: { ...nods.shell, params: { ...nods.shell.params, neckGap: 1 } } };
    expect(row(low, "f.motion")).toMatchObject({ status: "fail", fix: { tab: "bot" } });
    for (const d of [nods, low]) {
      expect(row(d, "f.motion").detail).toMatch(/from datasheet figures/);
      expect(row(d, "f.motion").blocks).toBeFalsy();
    }
  });
  it("a servo in a body that does not nod is unknown, not pass", () => {
    const still = { ...nods, shell: { ...designWith(["clock"], "pod").shell } };
    expect(row(still, "f.motion").status).toBe("unknown");
  });
});

describe("f.budget", () => {
  const cents = estimateCost({ doc: all, inventory: [], pieceVolumesMm3: null }).remainingCents;
  it("is unknown with no budget, and when the answer was not sure", () => {
    expect(row(all, "f.budget").status).toBe("unknown");
    expect(row({ ...all, intake: { budgetUsd: "unknown" } }, "f.budget").status).toBe("unknown");
  });
  /** The estimate with only these lines left without a price. */
  const leaving = (unpriced: string[]) => (i: Parameters<typeof estimateCost>[0]) => {
    const e = estimateCost(i);
    return { ...e, lines: e.lines.map((l) => (unpriced.includes(l.key) ? { ...l, remainingCents: null } : { ...l, remainingCents: l.remainingCents ?? 0 })) };
  };
  const at = (budgetUsd: number, unpriced: string[]) => budgetCheck(ctxOf({ ...all, intake: { budgetUsd } }), leaving(unpriced));
  it("passes within it only when everything has a price, fails over it, names the estimate, and never blocks", () => {
    const within = at(cents / 100, []);
    const over = at(cents / 100 - 5, []);
    const open = at(cents / 100, ["tax"]);
    expect([within.status, over.status, open.status]).toEqual(["pass", "fail", "unknown"]);
    expect(over.detail).toContain("$5 over");
    for (const r of [within, over, open]) {
      expect(r.detail).toMatch(/US catalogue estimate/);
      expect(r.blocks).toBeFalsy();
    }
    for (const r of [over, open]) expect(r.fix).toMatchObject({ tab: "parts" });
  });
  it("names what has no price yet, says what is left for it, and claims no fit", () => {
    const { detail } = at(cents / 100 + 4.5, ["shipping", "tax", "print"]);
    expect(detail).toMatch(/leaving \$4\.50 of your .* for what has no price yet: shipping, tax and printing\. I can't confirm the full budget yet\./);
    expect(detail).not.toMatch(/within/);
  });
  it("names the first few and counts the rest when the list is long", () => {
    const keys = estimateCost({ doc: all, inventory: [], pieceVolumesMm3: null }).lines.filter((l) => l.group === "tools").map((l) => l.key);
    expect(keys.length).toBeGreaterThan(2);
    expect(at(500, ["shipping", "tax", "print", ...keys]).detail).toContain(`shipping, tax, printing and ${keys.length} more.`);
  });
  it("prices the built pieces once the model is ready", () => {
    const seen: (number[] | null)[] = [];
    const price = (i: Parameters<typeof estimateCost>[0]) => (seen.push(i.pieceVolumesMm3), estimateCost(i));
    const doc = { ...all, intake: { budgetUsd: 500 } };
    budgetCheck(ctxOf(doc), price);
    budgetCheck(ctxOf(doc, { pieces: [{ name: "body", positions: new Float32Array(), volume: 1200 }] }), price);
    expect(seen).toEqual([null, [1200]]);
  });
});

describe("f.soldering", () => {
  const spec = (solder: PartSpec["solder"]): PartSpec => ({ mustMatch: [], rejectIf: [], solder, specRev: 1, checks: [] });
  const specs = (over: Partial<Record<PartId, PartSpec["solder"] | null>>) => (id: PartId) => (over[id] === null ? null : spec(over[id] ?? "none"));
  const can = (canSolder?: "yes" | "no" | "unknown"): ProjectDoc => ({ ...all, intake: { canSolder } });
  it("passes only when every part's spec says no soldering", () => {
    expect(solderingCheck(all, specs({})).status).toBe("pass");
  });
  it("is unknown with a part that may need it, whatever the answer", () => {
    for (const a of [undefined, "yes", "no", "unknown"] as const) {
      const c = solderingCheck(can(a), specs({ "ips-2.4-st7789": "may-need" }));
      expect(c.status, String(a)).toBe("unknown");
      expect(c.detail).toMatch(/2\.4" IPS colour screen.*listing/);
    }
  });
  it("says what your answer means for a part that may need it, or that has no spec", () => {
    for (const specOf of [specs({ "ips-2.4-st7789": "may-need" }), specs({ "ips-2.4-st7789": null })]) {
      const said = (a?: "yes" | "no" | "unknown") => solderingCheck(can(a), specOf).detail;
      expect(said("no")).toMatch(/you said you can't solder, so .*already soldered/);
      expect(said("yes")).toMatch(/you said you can solder, so loose pins are fine/);
      expect(said("unknown")).toMatch(/you're not sure you can solder, so .*already soldered/);
      expect(new Set([said("no"), said("yes"), said("unknown"), said()]).size).toBe(4);
    }
  });
  it("tells \"not sure\" from not asked", () => {
    const needs = specs({ "mic-inmp441": "needs" });
    expect(solderingCheck(can(), needs).detail).toMatch(/you haven't said whether you can solder/);
    expect(solderingCheck(can("unknown"), needs).detail).toMatch(/you're not sure whether you can solder/);
    expect(solderingCheck(can("unknown"), needs).status).toBe("unknown");
  });
  it("fails when a part needs soldering and you can't, passes when you can, and is unknown until you say", () => {
    const needs = specs({ "mic-inmp441": "needs" });
    expect(solderingCheck(can("no"), needs).status).toBe("fail");
    expect(solderingCheck(can("yes"), needs).status).toBe("pass");
    expect(solderingCheck(can(), needs).status).toBe("unknown");
    expect(solderingCheck(can("no"), specs({ "mic-inmp441": "needs", "ips-2.4-st7789": "may-need" })).status).toBe("fail");
  });
  it("a part with no spec is unknown, never pass; wires and screws need none", () => {
    expect(solderingCheck(all, specs({ "servo-sg90": null })).status).toBe("unknown");
    expect(solderingCheck(all, specs({ "wires-dupont-ff-20": null, "screws-m2x8": null, "adapter-usbc-5v3a": null })).status).toBe("pass");
    expect(solderingCheck(all, () => null).status).toBe("unknown");
  });
  it("never blocks", () => {
    expect(solderingCheck(can("no"), specs({ "mic-inmp441": "needs" })).blocks).toBeFalsy();
  });
});

describe("f.online", () => {
  const says = (features: FeatureId[], wifi?: "yes" | "no" | "restricted" | "unknown") => row({ ...designWith(features), intake: { wifi } }, "f.online");
  it("lists what needs Wi-Fi and what needs the speech server", () => {
    const { detail } = row(all, "f.online");
    for (const t of ["Show the time", "Reminders", "Speaks out loud", "Voice commands", "Wi-Fi", "server"]) expect(detail).toContain(t);
    expect(detail).not.toContain("Animated face");
  });
  it("fails with no Wi-Fi when the clock, reminders, speech or voice is on", () => {
    for (const f of ["clock", "reminders", "speech", "voice"] as FeatureId[]) expect(says([f], "no").status, f).toBe("fail");
    expect(says(["clock"], "no").blocks).toBeFalsy();
  });
  it("passes with Wi-Fi, and is unknown when it was not answered or the network is restricted", () => {
    expect(says(["clock"], "yes").status).toBe("pass");
    expect(says(["clock"]).status).toBe("unknown");
    expect(says(["clock"], "unknown").status).toBe("unknown");
    expect(says(["clock"], "restricted").status).toBe("unknown");
    expect(says(["clock"]).detail).toMatch(/you haven't said whether there is Wi-Fi/);
    expect(says(["clock"], "unknown").detail).toMatch(/you're not sure whether there is Wi-Fi/);
  });
  it("passes with no answer when nothing needs Wi-Fi", () => {
    expect(says(["face"], "no").status).toBe("pass");
    expect(says(["face"]).status).toBe("pass");
  });
});

describe("f.measure", () => {
  it("each part is unknown until it is ticked, then says you confirmed", () => {
    const before = row(all, "f.measure.servo-sg90");
    expect(before).toMatchObject({ group: "measurements", status: "unknown" });
    expect(before.detail).toContain("22.8 × 12.2 × 22.7 mm, from Poiara's catalogue sizes, not a datasheet.");
    const doc = { ...all, measured: ["servo-sg90" as const] };
    expect(row(doc, "f.measure.servo-sg90").status).toBe("pass");
    expect(row(doc, "f.measure.servo-sg90").detail).toMatch(/you confirmed/i);
    expect(row(doc, "f.measure.ips-2.4-st7789").status).toBe("unknown");
  });
  it("has no row for a part that is not in the design, even with an old tick", () => {
    expect(ids({ ...clock, measured: ["servo-sg90"] })).not.toContain("f.measure.servo-sg90");
  });
});

describe("the rows together", () => {
  it("a design with no parts has nothing to check but its unsupported wishes", () => {
    expect(run(newProject(""))).toEqual([]);
    expect(ids({ ...newProject(""), unsupported: ["flies"] })).toEqual(["f.unsupported.0"]);
  });
  it("only power, pins, hub, wiring and putting it together can block", () => {
    for (const doc of [all, clock, hungry]) expect(run(doc).filter((c) => c.blocks).map((c) => c.id).sort()).toEqual(["f.assembly", "f.hub", "f.pins", "f.power", "f.wiring"]);
  });
  it("every row is one sentence with a status, and none reads tested", () => {
    for (const doc of [all, clock, hungry, { ...all, pins: [], measured: ["servo-sg90" as const], unsupported: ["flies"], intake: { budgetUsd: 1, wifi: "no" as const, canSolder: "no" as const } }])
      for (const c of run(doc)) {
        expect(["pass", "fail", "unknown"]).toContain(c.status);
        expect(c.detail, c.id).toMatch(/\.$/);
        expect(`${c.label} ${c.detail} ${c.fix?.label ?? ""}`, c.id).not.toMatch(/\b(tested|verified|qualified)\b/i);
      }
  });
  it("a missing ground row makes the design read Not ready; rebuilding makes it Experimental again", () => {
    const broken = { ...all, pins: all.pins.filter((p) => p.partPin !== "GND_OUT" || p.partId !== "power-hub") };
    const read = (doc: ProjectDoc) => {
      const d = deriveProject(doc);
      const blockers = exportBlockers(d, rest(run(doc)));
      return { blockers, readiness: readinessOf(doc, d.issues, blockers) };
    };
    expect(read(broken).readiness).toBe("invalid");
    expect(read(broken).blockers).toMatchObject([{ text: expect.stringContaining("ground wire from the power hub"), tab: "check" }]);
    expect(read({ ...broken, ...row(broken, "f.wiring").fix!.patch!(broken) })).toEqual({ blockers: [], readiness: "experimental" });
  });
  it("an imported design over the power budget is blocked, which the app missed before", () => {
    const d = deriveProject(hungry);
    expect(exportBlockers(d)).toEqual([]);
    const blockers = exportBlockers(d, rest(run(hungry)));
    expect(blockers).toMatchObject([{ text: expect.stringContaining("3A adapter"), tab: "bot" }]);
    expect(readinessOf(hungry, d.issues, blockers)).toBe("invalid");
  });
  it("failing rows that do not block leave readiness alone", () => {
    const doc = { ...all, unsupported: ["flies"], intake: { budgetUsd: 1, wifi: "no" as const } };
    const d = deriveProject(doc);
    expect(rest(run(doc)).filter((c) => c.status === "fail").map((c) => c.id)).toEqual(["f.unsupported.0", "f.budget", "f.online"]);
    expect(readinessOf(doc, d.issues, exportBlockers(d, rest(run(doc))))).toBe("experimental");
  });
});

describe("today's parts", () => {
  const full = todaysDesign(["clock", "face", "reminders", "dismiss-button", "speech", "voice"]);
  const tried = (found: string[]) => ({ pieces: [{ name: "body" as const, positions: new Float32Array(), volume: 1, assembly: found }] });
  it("pass power, pins, the board's power pins and wiring, on every body", () => {
    for (const s of STYLE_IDS) {
      const doc = todaysDesign(["clock", "face", "reminders", "dismiss-button", "speech", "voice"], s);
      for (const id of ["f.power", "f.pins", "f.hub", "f.wiring", "f.fit"]) expect(row(doc, id), `${s} ${id}`).toMatchObject({ status: "pass" });
      expect(row(doc, "f.power").detail).toMatch(/500 mA/);
      expect(row(doc, "f.hub")).toMatchObject({ label: "Power pins on the board" });
      expect(run(doc).map((c) => c.detail).join(" ")).not.toMatch(/power hub|3A adapter/);
    }
  });
  it("a second amplifier has no 5V pin, and stops the build", () => {
    const doc = { ...full, parts: [...full.parts, { partId: "amp-max98357a" as const, qty: 1, role: "" }] };
    expect(row(doc, "f.hub")).toMatchObject({ status: "fail", blocks: true });
  });
  it("putting it together: unknown until the pieces are made, then what trying it found", () => {
    expect(row(full, "f.assembly")).toMatchObject({ status: "unknown", blocks: true });
    expect(row(full, "f.assembly", tried([])).status).toBe("pass");
    expect(row(full, "f.assembly", tried([])).detail).toMatch(/Nobody has built one yet\.$/);
    const bad = row(full, "f.assembly", tried(["The screen hits the body on its way in.", "x", "y"]));
    expect(bad).toMatchObject({ status: "fail", blocks: true, fix: { tab: "bot" } });
    expect(bad.detail).toBe("The screen hits the body on its way in (and 2 more).");
    expect(exportBlockers(deriveProject(full), run(full, tried(["The screen hits the body on its way in."])))).toHaveLength(1);
    expect(exportBlockers(deriveProject(full), run(full, tried([])))).toEqual([]);
  });
  it("a nodding design stops there, and one press goes on without nodding and keeps the rest", () => {
    const nods = todaysDesign(["clock", "face", "nod", "alarm-sound"], "retro-tv");
    const hit = row(nods, "f.assembly");
    expect(hit).toMatchObject({ status: "fail", blocks: true, fix: { label: "Continue without nodding" } });
    const still = { ...nods, ...hit.fix!.patch!(nods) };
    expect(still.features.filter((x) => x.enabled).map((x) => x.id)).toEqual(["clock", "face", "alarm-sound"]);
    expect(still.shell).toEqual(nods.shell);
    expect(still.parts.some((l) => l.partId === "servo-sg90")).toBe(false);
    expect(row(still, "f.assembly").status).toBe("unknown");
  });
  it("an unbuilt design that keeps older parts offers today's; a built one is not judged", () => {
    const old = designWith(["clock", "face"]);
    const hit = row(old, "f.assembly");
    expect(hit).toMatchObject({ status: "fail", fix: { label: "Move to today's parts" } });
    expect(row({ ...old, ...hit.fix!.patch!(old) }, "f.assembly").status).toBe("unknown");
    expect(ids({ ...old, installedAt: "2026-12-01T00:00:00.000Z" })).not.toContain("f.assembly");
  });
  it("an older bot that is wired already can still be installed", () => {
    const old = designWith(["clock", "face"]);
    const at = (step: string) => ({ ...old, guide: { ...old.guide, completed: [step] } });
    expect(ids(at("kit"))).toContain("f.assembly");
    expect(ids(at("wire-ips-2.4-st7789"))).not.toContain("f.assembly");
  });
});
