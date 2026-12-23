/** What Poiara already said it can't do is "Left out", not a problem with the design. Colours have names. */
import { describe, expect, it } from "vitest";
import { statusOf, statusText } from "@/check/status";
import type { Check } from "@/feasibility/types";
import { colourName } from "@/landing/tones";
import { PLASTICS } from "@/model/plastics";
import { designWith } from "../../v1/_kit/docs";

const doc = designWith(["clock"]);
const row = (id: string, status: Check["status"]): Check => ({ id, group: "requirements", label: "Waving", status, detail: "It can't." });
const request = (...checks: Check[]) => statusOf(checks, doc).lines[0].state;

describe("left out", () => {
  it("is its own answer, unless something is really wrong or still open", () => {
    expect(request(row("f.unsupported.0", "fail"))).toBe("left-out");
    expect(request(row("f.unsupported.0", "fail"), row("f.rule.r1", "fail"))).toBe("problem");
    expect(request(row("f.unsupported.0", "fail"), row("f.feature.nod", "unknown"))).toBe("unknown");
    expect(statusText(statusOf([row("f.unsupported.0", "fail")], doc))[0]).toBe("[LEFT OUT] What you asked for: Left out: Waving.");
  });
});
describe("a colour in words", () => {
  it("is the plastic it is nearest to", () => {
    for (const [name, hex] of Object.entries(PLASTICS)) expect(colourName(hex)).toBe(name);
    expect(colourName("#3fa34d")).toBe("green");
  });
});
