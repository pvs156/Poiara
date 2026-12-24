/**
 * Tries to put every kind of bot together on the computer: each body, each mix of parts, at its own size, the smallest and
 * the largest that fits, with a thin and a thick screen and the pins either way. Also routes its wires and looks at what the
 * printer has to lay in the air. Run: npm run check:assembly [body] [own|small|large]
 */
import { createRequire } from "node:module";
import opencascade from "replicad-opencascadejs";
import { selectParts } from "../src/derive/selectParts";
import { assignPins } from "../src/derive/assignPins";
import { budgetIssues } from "../src/derive/budgets";
import { buildSolids, initCad, toMesh } from "../src/geometry/build";
import { kitMinimums } from "../src/geometry/kit/layout";
import { assemblyIssues } from "../src/geometry/kit/try";
import { checkFit } from "../src/geometry/checks";
import { cutOpen } from "../src/geometry/inside";
import { piecesOf, STYLES } from "../src/geometry/styles";
import { STYLE_IDS, type FeatureId, type PieceName, type StyleId } from "../src/model/ids";
import { newProject, type ProjectDoc, type ShellParams } from "../src/model/project";

/** One mix for each different set of parts. */
const SOUND: FeatureId[][] = [[], ["alarm-sound"], ["speech"], ["speech", "voice"]];
const MIXES = SOUND.flatMap((s) => [["clock", "face", ...s], ["clock", "face", "reminders", "dismiss-button", ...s]] as FeatureId[][]);
const SIZES = ["own", "small", "large"] as const;
const KEYS = ["width", "depth", "height", "headHeight"] as const;
const r1 = (v: number) => Math.ceil(v * 10) / 10;

function sized(styleId: StyleId, parts: ProjectDoc["parts"], size: (typeof SIZES)[number]): ShellParams {
  const own = { ...STYLES[styleId].defaults };
  const min = kitMinimums(styleId, parts, own);
  const at = (f: (k: (typeof KEYS)[number]) => number): ShellParams => ({ ...own, ...Object.fromEntries(KEYS.filter((k) => own[k]).map((k) => [k, r1(f(k))])) });
  const small = at((k) => min[k] ?? own[k]);
  if (size === "small") {
    // What the other checks ask on top, for the corners.
    for (const i of checkFit(parts, styleId, small)) if (i.code === "too-small" && i.param && i.min) small[i.param as "width"] = Math.max(small[i.param as "width"], i.min);
    return small;
  }
  const fits = at((k) => Math.max(own[k], min[k] ?? 0));
  if (size === "own") return fits;
  let best = fits;
  for (let s = 1.01; s < 1.7; s += 0.01) {
    const next = at((k) => fits[k] * s);
    if (checkFit(parts, styleId, next).length) break;
    best = next;
  }
  return best;
}

async function main() {
  await initCad(opencascade as never, createRequire(import.meta.url).resolve("replicad-opencascadejs/wasm"));
  let bad = 0, tried = 0;
  for (const styleId of STYLE_IDS.filter((s) => !process.argv[2] || process.argv[2] === s))
    for (const size of SIZES.filter((s) => !process.argv[3] || process.argv[3] === s))
      for (const mix of MIXES) {
        const parts = selectParts(mix, styleId);
        const doc: ProjectDoc = { ...newProject("sweep"), features: mix.map((id) => ({ id, enabled: true })), parts, pins: assignPins(parts), shell: { styleId, params: sized(styleId, parts, size) } };
        const p = doc.shell.params;
        const what = `${styleId} ${size} ${p.width}×${p.depth}×${p.height}${p.headHeight ? `+${p.headHeight}` : ""} ${mix.join(",")}`;
        const found = [...budgetIssues(parts), ...checkFit(parts, styleId, p).map((i) => i.message)];
        if (!found.length) {
          const solids = buildSolids(doc);
          const pieces = Object.fromEntries(piecesOf(doc).map((n) => [n, toMesh(solids[n]!).positions])) as Record<PieceName, Float32Array>;
          found.push(...assemblyIssues(doc, pieces).map((i) => `[${i.step}] ${i.message}`), ...cutOpen(doc, solids).issues.map((i) => `[wires] ${i.message}`));
        }
        tried++;
        if (found.length) bad++;
        console.log(`${found.length ? "FAIL" : "ok  "} ${what}${found.map((m) => `\n     ${m}`).join("")}`);
      }
  console.log(`${tried - bad} of ${tried} go together.`);
  if (bad) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
