/** Every licence of what Poiara is made with, as one text. Reads the installed packages, so it only runs while the site is built. */
import { OWN_LICENCE } from "./firmware";
import firmware from "./firmware.json";
import { FONTS, OFL } from "./fonts";
import { shippedPackages } from "./packages";

const LINE = "=".repeat(80);
const part = (title: string, ...texts: (string | undefined)[]) => [LINE, title, LINE, ...texts.filter(Boolean)].join("\n\n");

export function licencesText(): string {
  const texts: Record<string, string> = firmware.texts;
  return `${[
    part("Poiara: MIT", OWN_LICENCE),
    ...shippedPackages().map((p) => part(`In the site: ${p.name} ${p.version}: ${p.licence}`, p.text)),
    ...firmware.parts.map((p) => part(`In the robot's software: ${p.name} ${p.version}: ${p.licence}`, p.url, p.note, ...p.texts.map((t) => texts[t]))),
    ...FONTS.map((f) => part(`Typeface: ${f.name}: OFL-1.1`, f.copyright)),
    part("SIL Open Font License 1.1, for the typefaces above", OFL),
  ].join("\n\n\n")}\n`;
}
