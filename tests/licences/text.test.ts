import { existsSync } from "node:fs";
import { expect, it } from "vitest";
import firmware from "@/licences/firmware.json";
import { FONTS } from "@/licences/fonts";
import { shippedPackages } from "@/licences/packages";
import { licencesText } from "@/licences/text";

it("the full text has every package, library and typeface with its terms", () => {
  const all = licencesText();
  for (const p of [...shippedPackages(), ...firmware.parts]) expect(all).toContain(`${p.name} ${p.version}: ${p.licence}`);
  for (const p of shippedPackages()) expect(all).toContain(p.text);
  for (const t of Object.values(firmware.texts)) expect(all).toContain(t);
  for (const f of FONTS) expect(all).toContain(f.copyright);
  expect(all).not.toMatch(/undefined|\[object/);
});
it("its address is not one Next uses for a page's own data (/<page>.txt)", () => {
  expect(existsSync("src/app/licence-texts")).toBe(false);
  expect(existsSync("src/app/licence-texts.txt/route.ts")).toBe(true);
});
