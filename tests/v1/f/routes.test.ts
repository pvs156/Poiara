/** What the Check report says about the wires' way through the body. */
import { describe, expect, it } from "vitest";
import { runChecks } from "@/feasibility/registry";
import type { WiringIssue, WiringPlan } from "@/geometry/wiring";
import { olderWith as designWith } from "../_kit/docs";
import { ctxOf } from "./_ctx";

const doc = designWith(["clock"]);
const plan = (longest: number, issues: WiringIssue[] = []): WiringPlan => ({ routes: [{ key: "a", partId: "ips-2.4-st7789", partPin: "VCC", boardPin: "HUB-3V3", color: "red", path: [], length: longest }], issues });
const said = (wires?: WiringPlan) => runChecks(ctxOf(doc, wires ? { wires } : {})).filter((c) => c.id.startsWith("f.wire-"));

describe("the wires' way through the body", () => {
  it("is left out of the report until it has been worked out", () => expect(said()).toEqual([]));
  it("passes when every wire has a way", () => expect(said(plan(180))).toMatchObject([{ id: "f.wire-room", status: "pass" }]));
  it("fails, in the planner's words, when a wire has none", () => {
    const issue: WiringIssue = { code: "no-path", key: "a", partId: "ips-2.4-st7789", message: "There is no way through." };
    expect(said(plan(180, [issue]))[0]).toMatchObject({ status: "fail", detail: "There is no way through." });
  });
  it("asks for 30 cm wires when the usual ones are too short", () => expect(said(plan(210))[1]).toMatchObject({ status: "fail", detail: "This body is too big for 20 cm jumper wires: buy 30 cm ones." }));
  it("never promises a wire nobody sells", () => expect(said(plan(400))[1].detail).toMatch(/Make it smaller/));
});
