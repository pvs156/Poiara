/**
 * A design with failing rows, saved to the account through the Worker's own handler and read back.
 * The Worker's files are loaded by path: their types are the Worker's, which this project's type check leaves out.
 */
import { join } from "node:path";
import { describe, it, expect } from "vitest";
import { runChecks } from "@/feasibility/registry";
import type { ProjectDoc } from "@/model/project";
import { olderWith as designWith, saved } from "../_kit/docs";
import { ctxOf } from "./_ctx";

const load = <T>(path: string): Promise<T> => import(/* @vite-ignore */ join(process.cwd(), path)) as Promise<T>;
type Db = object;
type Handler = { handleDesigns: (req: Request, env: object, now?: number) => Promise<Response> };
type Http = { call: (path: string, init: { method?: string; body?: unknown; cookie?: string }) => Request; env: (db: Db) => object; signIn: (db: Db) => Promise<{ cookie: string }> };

const good = designWith(["clock", "nod"]);
const failing: ProjectDoc = {
  ...good,
  parts: good.parts.map((l) => (l.partId === "servo-sg90" ? { ...l, qty: 25 } : l)),
  pins: good.pins.filter((p) => !(p.partId === "servo-sg90" && p.partPin === "GND")),
  // Built with the older parts, which such a bot keeps.
  installedAt: "2026-12-20T00:00:00.000Z",
  unsupported: ["flies"],
  intake: { budgetUsd: 1, wifi: "no", canSolder: "no" },
  measured: ["esp32s3-devkitc1"],
};
const rows = (doc: ProjectDoc) => runChecks(ctxOf(doc));

describe("the account's save", () => {
  it("takes a design with failing rows and gives it back unchanged, with the same report", async () => {
    const { handleDesigns } = await load<Handler>("worker/src/designs.ts");
    const { call, env, signIn } = await load<Http>("tests/worker/http.ts");
    const { fakeD1 } = await load<{ fakeD1: () => Db }>("tests/worker/d1fake.ts");
    const db = fakeD1();
    const { cookie } = await signIn(db);

    const put = await handleDesigns(call("/api/designs/d1", { method: "PUT", body: { name: "Desk bot", doc: failing, baseUpdatedAt: null }, cookie }), env(db));
    expect(put.status).toBe(200);
    const back = (await (await handleDesigns(call("/api/designs/d1", { cookie }), env(db))).json()) as { name: string; doc: ProjectDoc };
    expect(back.doc).toEqual(saved(failing));
    expect(rows(back.doc).map((c) => [c.id, c.status, c.detail])).toEqual(rows(failing).map((c) => [c.id, c.status, c.detail]));
    expect(rows(back.doc).filter((c) => c.status === "fail" && c.blocks).map((c) => c.id)).toEqual(["f.power", "f.wiring"]);
  });
});
