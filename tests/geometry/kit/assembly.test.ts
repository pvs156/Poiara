/** The current bodies go together, on the real solids. Every mix and size: npm run check:assembly. */
import { beforeAll, describe, expect, it } from "vitest";
import { buildSolids, buildPieces, toMesh, type Solids } from "@/geometry/build";
import { checkAssembly } from "@/geometry/assembly/check";
import { checkFit } from "@/geometry/checks";
import { cutOpen } from "@/geometry/inside";
import { kitPlan } from "@/geometry/kit/plan";
import { assemblyIssues } from "@/geometry/kit/try";
import { piecesOf } from "@/geometry/styles";
import { STYLE_IDS, type FeatureId, type PieceName, type StyleId } from "@/model/ids";
import type { ProjectDoc } from "@/model/project";
import { orient, turnFor } from "@/print/orient";
import { designWith } from "../../v1/_kit/docs";
import { loadCad } from "../../v1/e/mesh";
import { inTheAir } from "./print";

beforeAll(loadCad, 120_000);

const VOICE: FeatureId[] = ["clock", "face", "reminders", "dismiss-button", "speech", "voice"];
const ALARM: FeatureId[] = ["clock", "face", "reminders", "dismiss-button", "alarm-sound"];
const meshes = (doc: ProjectDoc, solids: Solids) => Object.fromEntries(piecesOf(doc).map((n) => [n, toMesh(solids[n]!).positions])) as Record<PieceName, Float32Array>;

describe.each(STYLE_IDS)("%s", (styleId: StyleId) => {
  it.each([["with everything", VOICE], ["with an alarm", ALARM]] as const)("%s: every part and piece goes in, every screw is reached, nothing is loose, every wire has a way", (_what, mix) => {
    const doc = designWith([...mix], styleId);
    expect(checkFit(doc.parts, styleId, doc.shell.params)).toEqual([]);
    const solids = buildSolids(doc);
    const pieces = meshes(doc, solids);
    // The thinnest and the thickest screen, the plugs straight and sideways.
    expect(assemblyIssues(doc, pieces).map((i) => `${i.step}: ${i.message}`)).toEqual([]);
    expect(cutOpen(doc, solids).issues).toEqual([]);

    // And it prints: nothing starts in the air, and what hangs over is small, a short bridge, or named in the print settings.
    for (const name of piecesOf(doc)) {
      const air = inTheAir(orient(pieces[name], turnFor(styleId, name, true)).positions);
      // The back plate's rounded rim leaves the bed gently, over its whole edge.
      const left = air.filter((a) => !(name === "back" && a.at[2] < 2.1));
      expect(left.filter((a) => !a.held), `${name} starts in the air`).toEqual([]);
      if (name === "head" || name === "body") {
        // The settings ask for supports under these: the two flat roofs; on the Pod the recess round the screen, the feet and the button's ring, all from the bed.
        const big = left.filter((a) => a.ledge > 3.1 || a.bridge > 30);
        const named = styleId === "pod" ? big.every((a) => a.at[2] < 2.5 || a.at[1] < 1 || a.at[1] > doc.shell.params.height + 5) : big.length === 1 && big[0].area > 5000;
        expect(named, `${name}: ${JSON.stringify(big)}`).toBe(true);
      } else expect(left.filter((a) => a.ledge > 3.1 || a.bridge > 30), name).toEqual([]);
    }
  }, 600_000);
});

it("the check notices a body that is wrong: a screen that is too thick, and a head without its neck piece's holes", () => {
  const doc = designWith(ALARM, "rounded-cube");
  const solids = buildSolids(doc);
  const pieces = meshes(doc, solids);
  expect(checkAssembly(kitPlan(doc, pieces, { thick: 8 })).some((i) => i.message.includes("screen"))).toBe(true);
  // The head a little lower than the neck was made for: its screws no longer meet their holes.
  const low = pieces.head.map((v, i) => (i % 3 === 2 ? v - 3 : v));
  expect(checkAssembly(kitPlan(doc, { ...pieces, head: low })).length).toBeGreaterThan(0);
}, 300_000);

it("building the pieces says so with them, and a nodding design is not judged", async () => {
  const { pieces } = await buildPieces(designWith(ALARM, "retro-tv"));
  expect(pieces.find((p) => p.name === "body")!.assembly).toEqual([]);
  const nods = await buildPieces(designWith([...ALARM, "nod"], "retro-tv"));
  expect(nods.pieces.every((p) => p.assembly === undefined)).toBe(true);
}, 300_000);
