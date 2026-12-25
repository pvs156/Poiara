/** buildPack with contributions, proven with injected fakes in place of two streams' contributor files. */
import { describe, it, expect, vi } from "vitest";
import type { PackContext } from "@/export/contrib/types";

const seen = vi.hoisted(() => ({ ctx: [] as PackContext[] }));
// The other eight add nothing here, whatever their own files hold.
vi.mock("@/export/contrib/a", () => ({ pack: { files: () => [] } }));
vi.mock("@/export/contrib/b", () => ({ pack: { files: () => [] } }));
vi.mock("@/export/contrib/c", () => ({ pack: { files: () => [] } }));
vi.mock("@/export/contrib/d2", () => ({ pack: { files: () => [] } }));
vi.mock("@/export/contrib/e", () => ({ pack: { files: () => [] } }));
vi.mock("@/export/contrib/g", () => ({ pack: { files: () => [] } }));
vi.mock("@/export/contrib/h", () => ({ pack: { files: () => [] } }));
vi.mock("@/export/contrib/i", () => ({ pack: { files: () => [] } }));
vi.mock("@/export/contrib/d1", () => ({
  pack: { files: (ctx: PackContext) => (seen.ctx.push(ctx), [{ path: "parts/bom.csv", data: "Part,Group\nfrom the cost stream" }, { path: "parts/COSTS.txt", data: "Currency: USD" }]) },
}));
vi.mock("@/export/contrib/f", () => ({
  pack: { files: () => { throw new Error("report bug"); } },
}));

import { buildPack } from "@/export/buildPack";
import { sha256Hex } from "@/firmware/manifest";
import type { Check } from "@/feasibility/types";
import type { OwnedItem } from "@/inventory/types";
import { designWith } from "../_kit/docs";
import { FAKE_FIRMWARE, FAKE_PIECES, unpack } from "../_kit/pack";

const doc = designWith(["clock", "face"]);
const checks: Check[] = [{ id: "f.power", group: "power", label: "Power", status: "pass", detail: "Within the limit, from datasheet figures." }];
const inventory: OwnedItem[] = [{ id: "i-1", partId: "esp32s3-devkitc1", variant: {}, qty: 1, checked: true, addedAt: "t", updatedAt: "t" }];

describe("buildPack with contributors", () => {
  it("a contributor's files land in the pack, replace the core file of the same path, and are hashed in the manifest", async () => {
    const pack = await unpack(await buildPack(doc, FAKE_PIECES, FAKE_FIRMWARE, { kit: "data:image/png;base64,AA==" }, "Europe/London", "experimental", { designName: "Clocky", checks, inventory, createdAt: "2026-12-21T10:00:00.000Z" }));
    expect(await pack.text("parts/bom.csv")).toBe("Part,Group\nfrom the cost stream");
    expect(await pack.text("parts/COSTS.txt")).toBe("Currency: USD");
    const m = JSON.parse(await pack.text("MANIFEST.json")) as { files: { path: string; sha256: string }[] };
    expect(m.files.find((f) => f.path === "parts/COSTS.txt")!.sha256).toBe(await sha256Hex(new TextEncoder().encode("Currency: USD")));
    expect(m.files.find((f) => f.path === "parts/bom.csv")!.sha256).toBe(await sha256Hex(new TextEncoder().encode("Part,Group\nfrom the cost stream")));
  });
  it("the contributor is given the design, its name, the pieces, the firmware, the stills, the zone, readiness, checks, inventory and time", async () => {
    seen.ctx.length = 0;
    await buildPack(doc, FAKE_PIECES, FAKE_FIRMWARE, { kit: "still" }, "Europe/London", "experimental", { designName: "Clocky", checks, inventory, createdAt: "2026-12-21T10:00:00.000Z" });
    expect(seen.ctx).toHaveLength(1);
    expect(seen.ctx[0]).toEqual({ doc, designName: "Clocky", pieces: FAKE_PIECES, firmware: FAKE_FIRMWARE, stills: { kit: "still" }, timeZone: "Europe/London", readiness: "experimental", checks, inventory, pictures: {}, createdAt: "2026-12-21T10:00:00.000Z" });
  });
  it("without the extra argument the contributor gets no checks, no inventory, and the prompt as the name", async () => {
    seen.ctx.length = 0;
    await buildPack(doc, FAKE_PIECES, null, {});
    expect(seen.ctx[0].checks).toEqual([]);
    expect(seen.ctx[0].inventory).toEqual([]);
    expect(seen.ctx[0].designName).toBe("a desk bot");
    expect(seen.ctx[0].firmware).toBeNull();
  });
  it("a contributor that throws is named in PACK-ERRORS.txt, and the pack is still made, manifest and all", async () => {
    const pack = await unpack(await buildPack(doc, FAKE_PIECES, FAKE_FIRMWARE, {}));
    const errors = await pack.text("PACK-ERRORS.txt");
    expect(errors).toMatch(/\bf\b.*report bug/);
    expect(errors).not.toMatch(/\bd1\b/);
    expect(pack.names).toContain("guide.html");
    expect(pack.names).toContain("parts/COSTS.txt");
    const m = JSON.parse(await pack.text("MANIFEST.json")) as { files: { path: string }[] };
    expect(m.files.map((f) => f.path)).toContain("PACK-ERRORS.txt");
  });
});
