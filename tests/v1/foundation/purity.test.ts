/**
 * Pure folders never import the model store, the browser stores, the UI or zustand. The Worker bundles some of them,
 * and every stream's logic must run in a plain test. Direct imports are checked, in every form.
 */
import { describe, it, expect } from "vitest";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, normalize } from "node:path";

/** The pure folders, with the files in each that are allowed to be impure. */
export const PURE_FOLDERS: Record<string, string[]> = {
  "src/catalog": [],
  "src/derive": [],
  "src/guide": [],
  "src/model": ["src/model/store.ts"],
  "src/export": [],
  "src/chat": ["src/chat/store.ts", "src/chat/send.ts"],
  "src/geometry": [],
  "src/firmware": ["src/firmware/useFirmware.ts"],
  "src/intake": [],
  "src/sim": [],
  "src/behavior": [],
  "src/commission": [],
  "src/cost": [],
  "src/check": [],
  "src/devices": [],
  "src/feasibility": [],
  "src/history": [],
  "src/inventory": [],
  "src/print": [],
  "src/sourcing": [],
  "src/substitution": [],
  "src/templates": [],
};

/** The two exceptions that existed before V1 and stay exactly as they are: file → the one import line allowed. */
const EXCEPTIONS: Record<string, RegExp> = {
  "src/export/buildPack.ts": /^import \{ exportProjectJson \} from "@\/model\/store";$/,
  "src/guide/steps.ts": /^import type \{ AnimSpec, CameraView \} from "@\/ui\/Viewer";$/,
};

function filesIn(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? filesIn(p) : /\.(ts|tsx|mts)$/.test(name) ? [p] : [];
  });
}

/** Every module a file names: `import … from`, `export … from`, bare `import "x"`, `import("x")` and `require("x")`. */
export function importsOf(source: string): { spec: string; line: string }[] {
  const out: { spec: string; line: string }[] = [];
  const re = /(?:^|[\n;])\s*((?:import|export)\b[^'"`;]*?\bfrom\s*["']([^"']+)["'];?|import\s*["']([^"']+)["'];?)|\b(?:import|require)\s*\(\s*["'`]([^"'`]+)["'`]\s*\)/g;
  for (const m of source.matchAll(re)) out.push({ spec: m[2] ?? m[3] ?? m[4], line: (m[1] ?? m[0]).trim() });
  return out;
}

/** Why a module is off limits to a pure file, or null. `from` is the importing file, for relative paths. */
export function forbidden(spec: string, from: string): string | null {
  if (spec === "zustand" || spec.startsWith("zustand/")) return "zustand";
  const path = spec.startsWith("@/") ? `src/${spec.slice(2)}` : spec.startsWith(".") ? normalize(join(dirname(from), spec)) : null;
  if (!path) return null;
  const p = path.replace(/\.(ts|tsx)$/, "");
  if (p === "src/model/store") return "the model store";
  if (p === "src/stores" || p.startsWith("src/stores/")) return "a browser store";
  if (p === "src/ui" || p.startsWith("src/ui/")) return "the UI";
  return null;
}

describe("the import scanner", () => {
  it("finds every form of import", () => {
    const src = `import a from "x1";\nimport type { B } from '@/x2';\nexport { c } from "./x3";\nexport * from "../x4";\nimport "x5";\nconst d = await import("x6");\nconst e = require("x7");\nimport {\n  f,\n  g,\n} from "x8";`;
    expect(importsOf(src).map((i) => i.spec)).toEqual(["x1", "@/x2", "./x3", "../x4", "x5", "x6", "x7", "x8"]);
  });
  it("knows what is off limits, by alias and by relative path", () => {
    expect(forbidden("zustand", "src/cost/a.ts")).toBe("zustand");
    expect(forbidden("zustand/middleware", "src/cost/a.ts")).toBe("zustand");
    expect(forbidden("@/model/store", "src/cost/a.ts")).toBe("the model store");
    expect(forbidden("./store", "src/model/designs.ts")).toBe("the model store");
    expect(forbidden("../model/store", "src/cost/a.ts")).toBe("the model store");
    expect(forbidden("@/stores/inventory", "src/cost/a.ts")).toBe("a browser store");
    expect(forbidden("../stores/kit", "src/cost/a.ts")).toBe("a browser store");
    expect(forbidden("@/ui/derive", "src/cost/a.ts")).toBe("the UI");
    expect(forbidden("../ui/ext/Slot", "src/cost/a.ts")).toBe("the UI");
    expect(forbidden("@/model/project", "src/cost/a.ts")).toBeNull();
    expect(forbidden("./store", "src/chat/rules.ts")).toBeNull(); // src/chat/store is its own exception, checked by file
    expect(forbidden("zod", "src/cost/a.ts")).toBeNull();
    expect(forbidden("@/model/v1/tabs", "src/feasibility/types.ts")).toBeNull();
  });
});

describe("pure folders", () => {
  const folders = Object.entries(PURE_FOLDERS);
  it.each(folders)("%s imports no store, no UI and no zustand", (folder, impure) => {
    const bad: string[] = [];
    for (const file of filesIn(folder)) {
      if (impure.includes(file)) continue;
      for (const { spec, line } of importsOf(readFileSync(file, "utf8"))) {
        const why = forbidden(spec, file);
        if (!why) continue;
        if (EXCEPTIONS[file]?.test(line)) continue;
        bad.push(`${file} imports ${why}: ${line}`);
      }
    }
    expect(bad).toEqual([]);
  });
  it("the two old exceptions are still there, each exactly one line", () => {
    for (const [file, allowed] of Object.entries(EXCEPTIONS)) {
      const hits = importsOf(readFileSync(file, "utf8")).filter((i) => forbidden(i.spec, file));
      expect(hits.map((h) => h.line), file).toHaveLength(1);
      expect(hits[0].line, file).toMatch(allowed);
    }
  });
  it("every impure file named above exists (a renamed file would silently lose its exemption)", () => {
    for (const impure of Object.values(PURE_FOLDERS).flat()) expect(existsSync(impure), impure).toBe(true);
  });
  it("the Worker's own code imports no browser store either", () => {
    const bad = filesIn("worker/src").flatMap((file) =>
      importsOf(readFileSync(file, "utf8"))
        .filter(({ spec }) => /(^|\/)src\/stores(\/|$)/.test(normalize(join(dirname(file), spec))) || spec.startsWith("@/stores"))
        .map((i) => `${file}: ${i.line}`),
    );
    expect(bad).toEqual([]);
  });
});
