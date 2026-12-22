/** One owner per file: the ownership data agrees with itself and with the repository, and the checker enforces it. */
import { describe, it, expect } from "vitest";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { STREAMS, globToRegExp, loadOwnership, matches, ownerOf, patternsFor, violations, type Stream } from "../../../scripts/v1-ownership";
import { STREAM_IDS } from "@/model/v1/streams";

const o = loadOwnership();
const tracked = execFileSync("git", ["ls-files"], { encoding: "utf8" }).split("\n").filter(Boolean);
/** Paths the streams will create, from each stream's "Files" line in the design. */
const PLANNED: [string, Stream][] = [
  ["src/templates/instantiate.ts", "a"], ["src/ui/library/LibraryCards.tsx", "a"],
  ["src/history/version.ts", "b"], ["src/ui/history/HistoryDialog.tsx", "b"],
  ["src/intake/intent.ts", "c"], ["src/ui/intake/IntakeCard.tsx", "c"], ["src/chat/newFile.ts", "c"],
  ["src/inventory/model.ts", "d1"], ["src/cost/csv.ts", "d1"], ["src/catalog/variants.ts", "d1"], ["src/catalog/packs.ts", "d1"], ["src/catalog/extras.ts", "d1"], ["src/ui/inventory/RowBadge.tsx", "d1"], ["src/ui/cost/CostPanel.tsx", "d1"],
  ["src/sourcing/status.ts", "d2"], ["src/substitution/preview.ts", "d2"], ["src/catalog/substitutes.ts", "d2"], ["src/ui/sourcing/RowStatus.tsx", "d2"],
  ["src/print/orient.ts", "e"], ["src/catalog/printers.ts", "e"], ["src/ui/print/PrinterCard.tsx", "e"],
  ["src/check/wiring.ts", "f"], ["src/ui/check/CheckTab.tsx", "f"],
  ["src/behavior/preset.ts", "g"], ["src/sim/engine.ts", "g"], ["src/ui/behavior/BehaviorTab.tsx", "g"], ["src/ui/sim/SimulateTab.tsx", "g"], ["firmware/poiara/behavior_core.h", "g"],
  ["src/commission/operations.ts", "h"], ["src/ui/guide/StepSelect.tsx", "h"], ["firmware/poiara/check_core.h", "h"],
  ["src/devices/logic.ts", "i"], ["src/firmware/compat.ts", "i"], ["src/ui/robots/MyRobots.tsx", "i"], ["firmware/poiara/ident_core.h", "i"], ["firmware/release-notes.json", "i"],
];

describe("the pattern matcher", () => {
  it("** is any depth, * is one segment, everything else is literal", () => {
    expect(globToRegExp("src/print/**").test("src/print/a/b.ts")).toBe(true);
    expect(globToRegExp("src/print/**").test("src/printer.ts")).toBe(false);
    expect(globToRegExp("docs/superpowers/v1/requests/a-*.md").test("docs/superpowers/v1/requests/a-01.md")).toBe(true);
    expect(globToRegExp("docs/superpowers/v1/requests/a-*.md").test("docs/superpowers/v1/requests/a-01/x.md")).toBe(false);
    expect(globToRegExp("src/app/v1/a.css").test("src/app/v1/aXcss")).toBe(false);
  });
  it('a "!" pattern takes paths back out', () => {
    expect(matches(["src/firmware/**", "!src/firmware/settings.ts"], "src/firmware/install.ts")).toBe(true);
    expect(matches(["src/firmware/**", "!src/firmware/settings.ts"], "src/firmware/settings.ts")).toBe(false);
  });
});

describe("docs/superpowers/v1/ownership.json", () => {
  it("lists the ten streams", () => {
    expect(Object.keys(o.streams)).toEqual([...STREAM_IDS]);
    expect([...STREAMS]).toEqual([...STREAM_IDS]);
  });
  it("no file in the repository, and no planned file, has two owners", () => {
    const twice = [...tracked, ...PLANNED.map(([f]) => f)].filter((f) => STREAMS.filter((s) => matches(patternsFor(o, s), f)).length > 1);
    expect(twice).toEqual([]);
  });
  it("no stream owns a path the foundation keeps frozen", () => {
    const both = [...tracked].filter((f) => matches(o.foundation, f) && STREAMS.some((s) => matches(patternsFor(o, s), f)));
    expect(both).toEqual([]);
  });
  it("every literal path it names exists, apart from the ones a stream will create", () => {
    const planned = new Set(PLANNED.map(([f]) => f));
    const literal = [...Object.values(o.streams).flat(), ...o.foundation, o.marker].filter((p) => !p.includes("*") && !p.startsWith("!"));
    const missing = literal.filter((p) => !existsSync(p) && !planned.has(p) && p !== "tests/e2e/v1/foundation.spec.ts");
    expect(missing).toEqual([]);
  });
  it.each(STREAMS)("stream %s owns its eight generic paths, and they exist where the foundation made them", (s) => {
    for (const f of [`src/ui/ext/streams/${s}.tsx`, `src/export/contrib/${s}.ts`, `src/feasibility/checks/${s}.ts`, `src/app/v1/${s}.css`]) {
      expect(ownerOf(o, f), f).toBe(s);
      expect(existsSync(f), f).toBe(true);
    }
    for (const f of [`tests/v1/${s}/x.test.ts`, `tests/v1/${s}/host/x.cpp`, `tests/e2e/v1/${s}.spec.ts`, `docs/superpowers/v1/requests/${s}-01.md`, `docs/superpowers/v1/handoff/${s}.md`]) expect(ownerOf(o, f), f).toBe(s);
  });
  it("the hot files have the owner the design gives them", () => {
    const owners: [string, Stream | "foundation" | null][] = [
      ["src/model/project.ts", null], ["src/model/ids.ts", null], ["src/model/store.ts", "b"], ["src/model/designs.ts", "b"], ["src/model/readiness.ts", "a"],
      ["src/model/built.ts", null], ["src/model/upgradeScreen.ts", null], ["src/model/upgradePower.ts", null],
      ["src/ui/state.ts", null], ["src/ui/Studio.tsx", null], ["src/ui/workspace/BotTabs.tsx", null], ["src/ui/workspace/EmptyState.tsx", null], ["src/ui/workspace/blockers.ts", null], ["src/ui/workspace/ExportBlockers.tsx", null],
      ["src/ui/workspace/ChatPanel.tsx", "c"], ["src/ui/workspace/AdjustDrawer.tsx", "c"], ["src/ui/steps/Parts.tsx", null], ["src/ui/steps/Export.tsx", null], ["src/ui/steps/Features.tsx", "c"], ["src/ui/steps/Code.tsx", "g"],
      ["src/ui/steps/Shape.tsx", null], ["src/ui/MyBots.tsx", "b"], ["src/ui/Readiness.tsx", null], ["src/ui/derive.ts", null], ["src/ui/Viewer.tsx", "h"], ["src/ui/wireEnds.ts", "h"],
      ["src/ui/guide/GuidePlayer.tsx", "h"], ["src/ui/guide/BotLog.tsx", null], ["src/guide/steps.ts", "h"], ["src/guide/offlineHtml.ts", "h"], ["src/chat/edits.ts", "c"], ["src/ai/mapPrompt.ts", "c"],
      ["src/catalog/parts.ts", "d2"], ["src/catalog/features.ts", null], ["src/catalog/regions.ts", null], ["src/derive/design.ts", null], ["src/derive/selectParts.ts", null], ["src/geometry/build.ts", "e"],
      ["src/export/buildPack.ts", null], ["src/firmware/settings.ts", "g"], ["src/firmware/install.ts", "i"], ["src/firmware/manifest.ts", "i"], ["src/firmware/useFirmware.ts", "i"], ["src/flash/flasher.ts", "i"], ["src/flash/serialLog.ts", null],
      ["src/account/sync.ts", "b"], ["src/account/useAccountSync.ts", "b"], ["src/account/api.ts", null], ["src/landing/Landing.tsx", null], ["src/app/layout.tsx", null], ["src/app/globals.css", null],
      ["firmware/poiara/poiara.ino", null], ["firmware/poiara/mod_nod.h", null], ["firmware/poiara/mod_button.h", null], ["firmware/poiara/settings_core.h", "g"], ["firmware/poiara/settings.h", "g"],
      ["firmware/poiara/mod_reminders.h", "g"], ["firmware/poiara/mod_display.h", "g"], ["firmware/poiara/mod_wifi.h", "i"], ["firmware/poiara/mod_web.h", "i"], ["firmware/poiara/mod_buzzer.h", null],
      ["firmware/poiara/mod_behavior.h", "g"], ["firmware/poiara/mod_check.h", "h"], ["firmware/poiara/mod_ident.h", "i"],
      ["worker/src/chat.ts", "c"], ["worker/src/map.ts", "c"], ["worker/src/bots.ts", "i"], ["worker/src/index.ts", null], ["worker/migrations/0006_x.sql", null], ["scripts/build-firmware.ts", "i"],
      ["package.json", null], ["package-lock.json", null], ["next.config.ts", null], ["playwright.config.ts", null], ["vitest.config.ts", null], ["public/landing/pod.json", null],
      ["tests/model/store.test.ts", null], ["tests/e2e/guide.spec.ts", null], ["docs/superpowers/specs/2026-12-21-poiara-v1-p0-design.md", null],
      ["src/model/v1/soft.ts", "foundation"], ["src/model/v1/tabs.ts", "foundation"], ["src/model/v1/revision.ts", "foundation"], ["src/stores/kit.ts", "foundation"], ["src/ui/ext/Slot.tsx", "foundation"], ["src/ui/ext/index.ts", "foundation"],
      ["src/export/contrib/index.ts", "foundation"], ["src/export/contrib/types.ts", "foundation"], ["src/feasibility/types.ts", "foundation"], ["src/feasibility/registry.ts", "foundation"],
      ["src/flash/deviceLink.ts", "foundation"], ["src/flash/linkSession.ts", "foundation"], ["src/flash/fakeDevice.ts", "foundation"], ["src/app/v1/styles.ts", "foundation"],
      ["firmware/poiara/hooks.h", "foundation"], ["firmware/poiara/link_core.h", "foundation"], ["firmware/poiara/mod_link.h", "foundation"],
      ["tests/v1/_kit/hostCpp.ts", "foundation"], ["tests/v1/foundation/purity.test.ts", "foundation"], ["tests/e2e/v1/kit.ts", "foundation"], ["tests/e2e/v1/ports.ts", "foundation"],
      ["playwright.v1.config.ts", "foundation"], ["scripts/v1-ownership.ts", "foundation"], ["docs/superpowers/v1/ownership.json", "foundation"],
      ["src/model/v1/template.ts", "a"], ["src/model/v1/intake.ts", "c"], ["src/model/v1/costs.ts", "d1"], ["src/model/v1/sourcing.ts", "d2"], ["src/model/v1/substitutes.ts", "d2"], ["src/model/v1/printer.ts", "e"],
      ["src/model/v1/measured.ts", "f"], ["src/model/v1/behavior.ts", "g"], ["src/model/v1/sim.ts", "g"], ["src/model/v1/commission.ts", "h"],
      ["src/stores/history.ts", "b"], ["src/stores/checkpoint.ts", "b"], ["src/stores/inventory.ts", "d1"], ["src/stores/workshop.ts", "e"], ["src/stores/devices.ts", "i"],
      ["src/catalog/templates.ts", "a"], ["src/templates/status.ts", "a"], ["src/inventory/match.ts", "d1"], ["src/cost/estimate.ts", "d1"], ["src/catalog/partSpecs.ts", "d2"], ["src/substitution/apply.ts", "d2"],
      ["src/print/profile.ts", "e"], ["src/behavior/eval.ts", "g"], ["src/commission/invalidate.ts", "h"], ["src/devices/query.ts", "i"], ["src/ui/robots/InstallPanel.tsx", "i"],
    ];
    for (const [file, owner] of owners) expect(ownerOf(o, file), file).toBe(owner);
    for (const [file, owner] of PLANNED) expect(ownerOf(o, file), file).toBe(owner);
  });
  it("every file the foundation wrote for a stream has exactly that stream as its owner", () => {
    const stubs = tracked.filter((f) => /^src\/(ui\/ext\/streams|export\/contrib|feasibility\/checks|app\/v1)\/(a|b|c|d1|d2|e|f|g|h|i)\.(tsx|ts|css)$/.test(f));
    expect(stubs).toHaveLength(40);
    for (const f of stubs) expect(ownerOf(o, f), f).toBe(f.match(/\/(a|b|c|d1|d2|e|f|g|h|i)\.\w+$/)![1]);
  });
});

describe("the ownership check", () => {
  it("passes a stream that touched only its own paths, and ignores docs/ideation.md", () => {
    expect(violations(o, "d1", ["src/cost/estimate.ts", "src/ui/ext/streams/d1.tsx", "src/app/v1/d1.css", "tests/v1/d1/cost.test.ts", "tests/e2e/v1/d1.spec.ts", "docs/superpowers/v1/handoff/d1.md", "docs/ideation.md", ""])).toEqual([]);
  });
  it("names each path a stream does not own, and whose it is", () => {
    expect(violations(o, "d1", ["src/cost/estimate.ts", "src/ui/steps/Parts.tsx", "src/ui/ext/streams/d2.tsx", "src/ui/ext/Slot.tsx", "tests/model/store.test.ts", "src/ui/steps/Parts.tsx"])).toEqual([
      { file: "src/ui/ext/Slot.tsx", owner: "frozen (foundation)" },
      { file: "src/ui/ext/streams/d2.tsx", owner: "stream d2" },
      { file: "src/ui/steps/Parts.tsx", owner: "frozen" },
      { file: "tests/model/store.test.ts", owner: "frozen" },
    ]);
  });
  it("no stream may edit another stream's request or handoff file, the spec, or package.json", () => {
    for (const f of ["docs/superpowers/v1/requests/b-01.md", "docs/superpowers/v1/handoff/b.md", "docs/superpowers/specs/2026-12-21-poiara-v1-p0-design.md", "package.json"]) expect(violations(o, "a", [f])).toHaveLength(1);
  });
  it("the command line asks for a stream id", () => {
    const r = spawnSync("npx", ["tsx", "scripts/v1-ownership.ts", "nobody"], { encoding: "utf8" });
    expect(r.status).toBe(2);
    expect(r.stderr).toContain("a, b, c, d1, d2, e, f, g, h, i");
  }, 30_000);
});
