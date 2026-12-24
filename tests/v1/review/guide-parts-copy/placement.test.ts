/** The buzzer and amplifier steps say where the part goes, and it is where the design puts it. */
import { describe, it, expect } from "vitest";
import { extrasFor } from "@/catalog/extras";
import { toolsFor } from "@/commission/tools";
import { placementsIn } from "@/geometry/fit";
import { shownDone, stepFingerprint } from "@/guide/progress";
import { buildGuide, type GuideStep } from "@/guide/steps";
import type { PartId } from "@/model/ids";
import type { ProjectDoc } from "@/model/project";
import { olderWith as designWith } from "../../_kit/docs";

const step = (doc: ProjectDoc, partId: PartId): GuideStep => buildGuide(doc).find((s) => s.id === `wire-${partId}`)!;
const BUZZER = "buzzer-passive-12mm" as const;
const AMP = "amp-max98357a" as const;
const bodies = ["pod", "rounded-cube", "retro-tv"] as const;

/** Which side wall the part is against, seen from the front of the bot, in the body as it is and as built bots have it. */
function walls(doc: ProjectDoc, partId: PartId): string[] {
  return (["zones", "legacy"] as const).map((layout) => {
    const b = placementsIn(doc.shell.styleId, doc.parts, doc.shell.params, layout).find((x) => x.partId === partId)!.box;
    const inner = doc.shell.params.width / 2 - 5;
    return b.max[0] > inner ? "right" : b.min[0] < -inner ? "left" : "neither";
  });
}

describe.each(bodies)("%s", (styleId) => {
  it("the buzzer goes behind its sound holes in the left wall, and something holds it", () => {
    const doc = designWith(["clock", "alarm-sound"], styleId);
    expect(walls(doc, BUZZER)).toEqual(["left", "left"]);
    const text = step(doc, BUZZER).instructions.join("\n");
    expect(text).toMatch(/left wall, behind the nine small holes/);
    expect(text).toMatch(/hot glue or .*double-sided tape/);
    expect(toolsFor(step(doc, BUZZER))).toContain("Hot glue or double-sided tape");
  });
  it("the amplifier goes against the right wall, next to the speaker, and something holds it", () => {
    const doc = designWith(["clock", "speech"], styleId);
    expect(walls(doc, AMP)).toEqual(["right", "right"]);
    expect(walls(doc, "speaker-28mm")).toEqual(["right", "right"]);
    const text = step(doc, AMP).instructions.join("\n");
    expect(text).toMatch(/amplifier board .*right wall, next to the speaker/);
    expect(toolsFor(step(doc, AMP))).toContain("Hot glue or double-sided tape");
  });
});

it("a buzzer on a bot from before the power hub puts glue or tape on the cost list too", () => {
  const doc = designWith(["clock", "alarm-sound", "nod"], "rounded-cube");
  const old: ProjectDoc = { ...doc, parts: doc.parts.filter((l) => !["power-hub", "usbc-power-in", "adapter-usbc-5v3a"].includes(l.partId)) };
  expect(extrasFor(old).map((x) => x.id)).toContain("glue-or-tape");
});

it("a tick made before the placement lines were added still counts", () => {
  for (const [doc, id] of [[designWith(["clock", "alarm-sound"], "pod"), BUZZER], [designWith(["clock", "speech"], "pod"), AMP]] as const) {
    const now = step(doc, id);
    const before: GuideStep = {
      ...now,
      instructions: now.instructions.filter((l) => !/(left|right) wall/.test(l)),
      needs: now.needs.filter((n) => !/glue/.test(n)),
    };
    expect(stepFingerprint(before)).not.toBe(stepFingerprint(now));
    const ticked = { ...doc, guide: { ...doc.guide, completed: [now.id], stamps: { [now.id]: stepFingerprint(before) } } };
    expect([...shownDone(ticked, buildGuide(ticked))]).toEqual([now.id]);
  }
});
