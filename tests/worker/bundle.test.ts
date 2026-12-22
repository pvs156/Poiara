import { describe, it, expect } from "vitest";
import { build } from "esbuild";
import path from "node:path";

/** workerd forbids random values and timers at load, so browser-only modules (the stores, the UI) must stay out of the Worker. */
describe("the Worker bundle", () => {
  it("pulls in no browser store or UI code", async () => {
    const root = path.resolve(__dirname, "../..");
    const r = await build({
      entryPoints: [path.join(root, "worker/src/index.ts")],
      bundle: true,
      write: false,
      metafile: true,
      platform: "neutral",
      format: "esm",
      logLevel: "silent",
      external: ["cloudflare:*", "node:*"],
      mainFields: ["module", "main"],
      alias: { "@": path.join(root, "src") },
    });
    const inputs = Object.keys(r.metafile!.inputs);
    expect(inputs.some((p) => p.includes("src/chat/"))).toBe(true);
    // src/stores/ holds the V1 browser stores (history, inventory, workshop, devices): never in the Worker either.
    expect(inputs.filter((p) => /(^|\/)src\/model\/store\b|(^|\/)src\/stores\/|(^|\/)src\/ui\/|node_modules\/zustand\//.test(p))).toEqual([]);
  }, 30_000);
});
