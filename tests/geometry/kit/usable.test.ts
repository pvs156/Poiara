/** What the assembly check doesn't see, on the real solids: the cable's plug goes all the way in, and the bot doesn't tip over. */
import { beforeAll, describe, expect, it } from "vitest";
import type { Shape3D } from "replicad";
import { buildSolids, toMesh, type Solids } from "@/geometry/build";
import { BOARD, BUTTON, kitLayout, STUB } from "@/geometry/kit/layout";
import { block } from "@/geometry/solids";
import { screenWindow } from "@/geometry/styles";
import { getPart } from "@/catalog/parts";
import { STYLE_IDS, type FeatureId } from "@/model/ids";
import { designWith } from "../../v1/_kit/docs";
import { loadCad } from "../../v1/e/mesh";

beforeAll(loadCad, 120_000);
const ALARM: FeatureId[] = ["clock", "face", "reminders", "dismiss-button", "alarm-sound"];
const volume = (s: Shape3D): number => {
  const v = toMesh(s).positions;
  let sum = 0;
  for (let i = 0; i < v.length; i += 9) sum += (v[i] * (v[i + 4] * v[i + 8] - v[i + 5] * v[i + 7]) - v[i + 1] * (v[i + 3] * v[i + 8] - v[i + 5] * v[i + 6]) + v[i + 2] * (v[i + 3] * v[i + 7] - v[i + 4] * v[i + 6])) / 6;
  return sum;
};

describe.each(STYLE_IDS)("%s", (styleId) => {
  const doc = designWith(ALARM, styleId);
  const k = kitLayout(styleId, doc.parts, doc.shell.params);
  let solids: Solids;
  beforeAll(() => void (solids = buildSolids(doc)), 300_000);

  it("a USB-C plug with a big moulding (12.35 × 7 mm) goes in up to the port", () => {
    const z = k.boardZ - BOARD.usbMid, port = k.boardY[1] + BOARD.usbOut;
    const plug = () => block([-6.18, port, z - 3.5], [6.18, k.hd + 20, z + 3.5]);
    for (const piece of ["back", "body"] as const) expect(volume(solids[piece]!.clone().intersect(plug()) as Shape3D), piece).toBeLessThan(0.01);
  });

  it("stands on something that reaches well to the front and the back", () => {
    const y = [solids.body!, solids.back!].flatMap((s) => {
      const v = toMesh(s).positions;
      return Array.from({ length: v.length / 3 }, (_, i) => i * 3).filter((i) => v[i + 2] < 0.05).map((i) => v[i + 1]);
    });
    expect(Math.min(...y)).toBeLessThan(-0.35 * 2 * k.hd);
    expect(Math.max(...y)).toBeGreaterThan(0.35 * 2 * k.hd);
  });
});

it("the Pod's button stands out of its ring, its window shows the whole picture, and its frame drops in", () => {
  const doc = designWith(ALARM, "pod");
  const k = kitLayout("pod", doc.parts, doc.shell.params);
  expect(k.button!.z + BUTTON.cap - (k.top + STUB.h)).toBeGreaterThanOrEqual(1.4);
  const screen = getPart("ips-2.4-ili9341");
  const win = screenWindow("pod", doc.shell.params, screen);
  expect(win.w - screen.extra!.visW).toBeGreaterThanOrEqual(1);
  expect(win.h - screen.extra!.visH).toBeGreaterThanOrEqual(1);
});
