/**
 * The foundation's tests must stay green once the ten streams fill their own files: no stream may edit this folder,
 * so a test here that pinned "nothing is registered yet" would fail the first stream that registered something.
 *
 * This runs the foundation suite a second time with every stream filled in at once: stand-ins for the three
 * registries and the seam 6 contract files of all ten streams (tests/v1/_kit/filled). If it fails, a foundation test
 * is reading what a stream's file holds. Make that test set up its own state (an injected registry, or vi.mock of
 * the stream's file) instead.
 */
import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import JSZip from "jszip";
import { FILLED, ROOT } from "../_kit/filled/plugin";
import { mayWrite } from "@/export/contrib/run";
import { runChecksWith } from "@/feasibility/registry";
import { deriveProject } from "@/ui/derive";
import { STREAM_IDS } from "@/model/v1/streams";
import { REPLACES_OWNER, type SlotId } from "@/ui/ext/types";
import { EXT_TAB_OWNER } from "@/model/v1/tabs";
import type { StreamExt } from "@/ui/ext/types";
import type { PackContributor } from "@/export/contrib/types";
import type { CheckProvider } from "@/feasibility/types";
import { olderWith as designWith } from "../_kit/docs";
import { GOOD } from "../_kit/fields";
import { FAKE_FIRMWARE, FAKE_PIECES } from "../_kit/pack";

type Filled = { ext: StreamExt; pack: PackContributor; checks: CheckProvider[] } & Record<string, unknown>;
const load = (id: string) => import(`../_kit/filled/${id}.tsx`) as Promise<Filled>;
const doc = { ...designWith(["clock", "face", "nod"]), ...GOOD };

describe("the stand-ins for the ten streams", () => {
  it("replace every stream's three registry files, and only files that exist", () => {
    for (const id of STREAM_IDS) for (const f of [`src/ui/ext/streams/${id}.tsx`, `src/export/contrib/${id}.ts`, `src/feasibility/checks/${id}.ts`]) expect(Object.keys(FILLED), f).toContain(f);
    for (const f of Object.keys(FILLED)) expect(existsSync(path.join(ROOT, f)), f).toBe(true);
  });
  it("export every name the file they replace exports at run time", async () => {
    for (const [file, text] of Object.entries(FILLED)) {
      const real = Object.keys((await import(/* @vite-ignore */ path.join(ROOT, file))) as object).sort();
      const names = text.match(/export \{ ([^}]+) \}/)![1].split(", ").sort();
      expect(names, file).toEqual(real);
      const from = (await load(path.basename(text.match(/from "([^"]+)"/)![1], ".tsx"))) as Record<string, unknown>;
      for (const n of names) expect(from[n], `${file}: ${n}`).toBeDefined();
    }
  });
  it("are a legal use of the contracts: own tabs, own pack paths, own check ids, and no claim of a physical test", async () => {
    const d = deriveProject(doc);
    const ctx = { doc, designName: "Test bot", fitIssues: d.issues.map((i) => i.message), pinError: d.pinError, inventory: [], pieces: null };
    for (const id of STREAM_IDS) {
      const s = await load(id);
      for (const tab of Object.keys(s.ext.tabs ?? {})) expect(EXT_TAB_OWNER[tab as keyof typeof EXT_TAB_OWNER], `${id} ${tab}`).toBe(id);
      for (const file of await s.pack.files({ doc, designName: "Test bot", pieces: FAKE_PIECES, firmware: FAKE_FIRMWARE, stills: {}, checks: [], inventory: [], createdAt: "2026-12-21T10:00:00.000Z" })) expect(mayWrite(id, file.path), `${id} ${file.path}`).toBe(true);
      for (const c of runChecksWith([{ stream: id, checks: s.checks }], ctx)) {
        expect(c.id.startsWith(`${id}.`), c.id).toBe(true);
        expect(`${c.label} ${c.detail}`, c.id).not.toMatch(/\b(tested|verified|qualified)\b/i);
      }
    }
  });
  it("between them use every slot, every stream tab, a top-bar item, a mount, a listener, a pack file and a blocking check", async () => {
    const all = await Promise.all(STREAM_IDS.map(load));
    const slots = new Set(all.flatMap((s) => Object.keys(s.ext.slots ?? {})));
    const every: SlotId[] = ["topbar.afterBadge", "empty.main", "parts.top", "parts.rowBadge", "parts.rowDetail", "parts.total", "parts.bottom", "export.top", "export.packList", "export.costLine", "export.bottom", "workshop.section", "guide.top", "guide.kitRow", "guide.install"];
    expect([...slots].sort()).toEqual([...every].sort());
    for (const slot of Object.keys(REPLACES_OWNER)) expect(slots.has(slot), slot).toBe(true);
    expect(all.flatMap((s) => Object.keys(s.ext.tabs ?? {})).sort()).toEqual(Object.keys(EXT_TAB_OWNER).sort());
    expect(all.some((s) => s.ext.topbar?.length)).toBe(true);
    expect(all.some((s) => s.ext.mount)).toBe(true);
    expect(all.some((s) => s.ext.on)).toBe(true);
    const d = deriveProject(doc);
    const ctx = { doc, designName: "Test bot", fitIssues: d.issues.map((i) => i.message), pinError: d.pinError, inventory: [], pieces: null };
    expect(all.flatMap((s) => s.checks.flatMap((p) => p(ctx))).some((c) => c.status === "fail" && c.blocks)).toBe(true);
    const zip = new JSZip();
    for (const s of all) for (const f of await s.pack.files({ doc, designName: "Test bot", pieces: FAKE_PIECES, firmware: FAKE_FIRMWARE, stills: {}, checks: [], inventory: [], createdAt: "t" })) zip.file(f.path, f.data);
    expect(Object.keys(zip.files).filter((n) => !zip.files[n].dir).length).toBeGreaterThan(5);
  });
});

describe("the foundation suite, and the older build pack tests, with every stream filled in", () => {
  it("passes", () => {
    // A fresh process: this run's own worker settings must not leak into it.
    // No colours: on CI vitest prints them even to a pipe, and the matches below read plain text.
    const env = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("VITEST") && k !== "FORCE_COLOR")), NO_COLOR: "1" } as unknown as NodeJS.ProcessEnv;
    const run = spawnSync(process.execPath, [path.join(ROOT, "node_modules/vitest/vitest.mjs"), "run", "--config", "tests/v1/_kit/filled/vitest.config.ts"], { cwd: ROOT, env, encoding: "utf8" });
    const out = `${run.stdout}\n${run.stderr}`;
    const failed = out.split("\n").filter((l) => /^\s*(FAIL|×)\s/.test(l));
    expect(failed, out.slice(-4000)).toEqual([]);
    expect(run.status, out.slice(-4000)).toBe(0);
    // and it did run the suite, not an empty selection
    const files = Number(out.match(/Test Files\s+(\d+) passed/)?.[1] ?? 0);
    expect(files).toBeGreaterThanOrEqual(20);
    expect(readFileSync(path.join(ROOT, "tests/v1/_kit/filled/vitest.config.ts"), "utf8")).toContain("filledStreams()");
  }, 180_000);
});
