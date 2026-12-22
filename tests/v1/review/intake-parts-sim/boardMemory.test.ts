/** A board that My Workshop says fits must also pass the shopping spec and the receiving check. */
import { describe, it, expect } from "vitest";
import { partSpec } from "@/catalog/partSpecs";
import { variantQuestions } from "@/catalog/variants";

const BOARD = "esp32s3-devkitc1" as const;
const memory = variantQuestions(BOARD).find((q) => q.id === "memory")!.choices;
const spec = partSpec(BOARD)!;

describe("the board's memory variant", () => {
  it.each(memory.filter((c) => c.fit === "fits").map((c) => c.id))("%s fits, so the shopping line and the receiving check name it", (id) => {
    expect(spec.checks.find((c) => c.id === "memory")!.text).toContain(id);
    expect(spec.mustMatch.find((l) => l.startsWith("Memory variant"))).toContain(id);
  });
  it.each(memory.filter((c) => c.fit === "does-not-fit").map((c) => c.id))("%s does not fit, so neither names it", (id) => {
    const named = (s: string) => s.match(/\bN\d+(?:R\d+)?\b/g) ?? [];
    expect(named(spec.checks.find((c) => c.id === "memory")!.text)).not.toContain(id);
    expect(named(spec.mustMatch.find((l) => l.startsWith("Memory variant"))!)).not.toContain(id);
  });
});
