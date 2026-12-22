/** The 3D printer a sentence names. Pure. */
import { PRINTERS } from "@/catalog/printers";

/** Only a machine whose bed is in the catalogue; a near name ("Ender 3") is another machine. */
const KNOWN: [string, RegExp][] = [
  ["bambu-a1-mini", /(?:bambu(?:\s*lab)?\s+)?\ba1[\s-]*mini\b/i],
  ["bambu-a1", /\bbambu(?:\s*lab)?(?:'?s)?\s+a1\b(?![\s-]*mini)/i],
  ["prusa-mk4s", /\b(?:(?:original\s+)?prusa\s+)?mk4s\b/i],
  ["creality-ender-3-v3-se", /\b(?:creality\s+)?ender[\s-]*3\s*v3\s*se\b/i],
];
const BRAND = /\b(?:bambu(?:\s*lab)?|prusa|creality|ender|anycubic|elegoo|voron|ultimaker|sovol|flashforge|qidi|artillery)\b(?:[\s-]+(?:lab|original|core|one|mini|max|plus|pro|neptune|kobra|adventurer|sidewinder|k1c?|[a-z]?\d\w*(?:\.\d+)?|v\d|se|ke|x\d\w*|p\d\w*))*/i;
const AROUND = String.raw`(?:\b(?:(?:i|we)(?:\s+(?:have|own|use|got)|'ve\s+got|\s+will\s+use|'ll\s+use)|(?:print(?:ed|ing)?\s+)?(?:on|with|using)|my\s+printer\s+is)\s+)?(?:\b(?:a|an|my|the)\s+)?`;

const NOT_MINE = new RegExp(String.raw`\b(?:(?:i|we)\s+)?(?:(?:do|did|have)(?:n't|\s+not)|don’t|no\s+longer|never|not|without)\s+(?:(?:have|own|got|use|using|on|with|a|an|the|my|any)\s+)*(?:${[...KNOWN.map(([, re]) => re.source), BRAND.source].join("|")})(?:\s+(?:3d[\s-]?)?printer)?`, "gi");

export type SaidPrinter = { /** A catalogue printer, or null for one Poiara has no sizes for. */ presetId: string | null; name: string };
export function statedPrinter(sentence: string): { printer: SaidPrinter | null; rest: string } {
  // "I don't have a Bambu A1 mini" names a machine that isn't there.
  const without = sentence.replace(NOT_MINE, " , ");
  if (without !== sentence) return statedPrinter(without);
  const cut = (re: RegExp) => sentence.replace(new RegExp(`${AROUND}(?:${re.source})(?:\\s+(?:3d[\\s-]?)?printer)?`, "i"), " , ");
  for (const [presetId, re] of KNOWN) if (re.test(sentence)) return { printer: { presetId, name: PRINTERS.find((p) => p.id === presetId)!.name }, rest: cut(re) };
  const other = sentence.match(BRAND);
  return other ? { printer: { presetId: null, name: other[0].trim() }, rest: cut(BRAND) } : { printer: null, rest: sentence };
}
