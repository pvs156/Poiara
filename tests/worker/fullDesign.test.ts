/** A design with every stream's field, through the Worker's save and back (program design, section 10, item 12). */
import { it, expect } from "vitest";
import { handleDesigns, DESIGN_MAX_BYTES } from "../../worker/src/designs";
import { ProjectDocSchema } from "../../src/model/project";
import { designWith, saved } from "../v1/_kit/docs";
import { GOOD } from "../v1/_kit/fields";
import { fakeD1 } from "./d1fake";
import { call, env, signIn } from "./http";

const NOW = 1_800_000_000_000;

it("the Worker keeps all ten new fields, and one corrupted field costs only itself", async () => {
  const db = fakeD1();
  const { cookie } = await signIn(db, { now: NOW });
  const full = { ...designWith(["clock", "face", "reminders"]), ...GOOD };
  expect(JSON.stringify(full).length).toBeLessThan(DESIGN_MAX_BYTES);
  const roundTrip = async (id: string, doc: unknown) => {
    const put = await handleDesigns(call(`/api/designs/${id}`, { method: "PUT", body: { name: "Full", doc, baseUpdatedAt: null }, cookie }), env(db), NOW);
    expect(put.status).toBe(200);
    return ProjectDocSchema.parse(((await (await handleDesigns(call(`/api/designs/${id}`, { cookie }), env(db), NOW)).json()) as { doc: unknown }).doc);
  };
  expect(saved(await roundTrip("full", full))).toEqual(saved(full));
  for (const field of Object.keys(GOOD)) {
    const back = saved(await roundTrip(`bad-${field}`, { ...full, [field]: "garbage" })) as Record<string, unknown>;
    const rest = saved(full) as Record<string, unknown>;
    delete rest[field];
    expect(back, field).toEqual(rest);
  }
});
