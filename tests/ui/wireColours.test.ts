import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { PARTS } from "@/catalog/parts";

test("every wire colour has a filled dot in the wire table", () => {
  const css = readFileSync("src/app/globals.css", "utf8");
  const used = new Set(["red", "black", "blue", "yellow", "orange", "green", "white", ...PARTS.flatMap((p) => Object.values(p.wireColors ?? {}))]);
  expect(used).toContain("purple");
  for (const c of used) expect(css, c).toContain(`.swatch.${c} {`);
});
