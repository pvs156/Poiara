/** A picture of every step for the build pack's guide, drawn when the pack is made: most steps were never opened. */
import { buildGuide } from "@/guide/steps";
import { loadMesh } from "@/landing/loadMesh";
import { createStage, type Stage } from "@/landing/stage/stage";
import type { BuiltPiece } from "@/geometry/build";
import type { OpenedDesign } from "@/geometry/inside";
import type { ProjectDoc } from "@/model/project";
import { dataOf } from "../make/show";
import { roomOf } from "../make/room";
import { wiredKey } from "../state";
import { guideLook } from "./look";
import { pose } from "./pose";

const W = 960;
const H = 640;
/** A slow computer gives the pack fewer pictures, not a wait without end (ms). */
const EACH = 8000;
const ALL = 60_000;
const OPEN = 40_000;

const within = <T>(p: Promise<T>, ms: number): Promise<T | null> => Promise.race([p, new Promise<null>((done) => setTimeout(() => done(null), ms))]);

/**
 * Step id → picture (a data URL). `have`: the ones the guide took already, which are kept. `open`: gives the
 * design cut open, asked for only where there are 3D graphics; null leaves out the steps that look inside. Never throws: without 3D graphics there are only the ones in `have`.
 */
export async function stepPictures(doc: ProjectDoc, pieces: BuiltPiece[], open: () => Promise<OpenedDesign | null>, have: Record<string, string>, onStep?: (n: number, of: number) => void): Promise<Record<string, string>> {
  const steps = buildGuide(doc);
  const out = { ...have };
  const left = steps.map((s, i) => ({ id: s.id, look: guideLook(steps, i) })).filter(({ id }) => !out[id]);
  if (!left.length) return out;
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  // On the page, or it has no size; out of sight and out of reach.
  canvas.style.cssText = `position:fixed;left:-${W * 2}px;top:0;width:${W}px;height:${H}px;pointer-events:none`;
  document.body.append(canvas);
  let stage: Stage | null = null;
  try {
    stage = createStage(canvas, { load: loadMesh, still: true });
    stage.stopPrint();
    stage.wear(dataOf(wiredKey(doc), doc, pieces));
    const opened = await within(open(), OPEN);
    if (opened) stage.fill(opened.inside);
    const { room } = roomOf(doc.shell.params.color);
    const end = performance.now() + ALL;
    for (const [n, { id, look }] of left.entries()) {
      if (performance.now() > end) break;
      if (look.inside && !opened) continue;
      onStep?.(n + 1, left.length);
      await within(pose(stage, look, doc, { room: W / H }), EACH);
      await within(stage.set({ strands: look.strands }), EACH);
      const url = await within(stage.still(room), EACH);
      if (url) out[id] = url;
    }
  } catch {
    // no 3D graphics here: the guide has its drawings and its words
  } finally {
    stage?.end(true);
    canvas.remove();
  }
  return out;
}
