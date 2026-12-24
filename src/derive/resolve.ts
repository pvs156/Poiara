/** Which features a design ends up with: what was asked for, what that needs, and what was ruled out. The one place that decides. Pure. */
import { FEATURES } from "@/catalog/features";
import { FEATURE_IDS, type FeatureId, type PartId } from "@/model/ids";
import type { ExclusionId } from "@/model/v1/brief";

export const EXCLUSIONS: Record<ExclusionId, { /** "no sound" */ name: string; features: FeatureId[]; parts: PartId[]; /** "Allow sound" */ allow: string }> = {
  sound: { name: "no sound", features: ["alarm-sound", "speech", "voice"], parts: ["buzzer-ps1240", "buzzer-passive-12mm", "amp-max98357a", "speaker-28mm"], allow: "Allow sound" },
  buzzer: { name: "no buzzer", features: ["alarm-sound"], parts: ["buzzer-ps1240", "buzzer-passive-12mm"], allow: "Allow the buzzer" },
  voice: { name: "no voice", features: ["speech", "voice"], parts: ["amp-max98357a", "speaker-28mm", "mic-inmp441"], allow: "Allow voice" },
  motion: { name: "no motion", features: ["nod"], parts: ["servo-sg90"], allow: "Allow motion" },
  button: { name: "no button", features: ["dismiss-button", "voice"], parts: ["button-adafruit-4431", "button-tact-12mm"], allow: "Allow a button" },
};

/** The exclusion that rules this feature out itself, or null. */
export const ruledOutBy = (id: FeatureId, excluded: readonly ExclusionId[]): ExclusionId | null => excluded.find((x) => EXCLUSIONS[x].features.includes(id)) ?? null;

export type Dropped = { id: FeatureId; by: ExclusionId; /** What it needs that is ruled out, when it is not ruled out itself. */ needs?: FeatureId };
export type Resolved = { features: FeatureId[]; dropped: Dropped[] };

/** Why this feature can't be had with these exclusions, or null. A default it can do without is no reason. */
function blocker(id: FeatureId, excluded: readonly ExclusionId[]): Dropped | null {
  const by = ruledOutBy(id, excluded);
  if (by) return { id, by };
  const { dependsOn = [], canDoWithout = [] } = FEATURES[id];
  for (const needs of dependsOn) {
    if (canDoWithout.includes(needs)) continue;
    const under = blocker(needs, excluded);
    if (under) return { id, by: under.by, needs };
  }
  return null;
}

/** The wanted features with everything they need, without anything that is ruled out. Catalogue order. */
export function resolveFeatures(wanted: readonly FeatureId[], excluded: readonly ExclusionId[] = []): Resolved {
  const dropped: Dropped[] = [];
  const out = new Set<FeatureId>();
  const add = (id: FeatureId) => {
    if (out.has(id) || blocker(id, excluded)) return;
    out.add(id);
    for (const d of FEATURES[id].dependsOn ?? []) add(d);
  };
  for (const id of new Set(wanted)) {
    const why = blocker(id, excluded);
    if (why) dropped.push(why);
    else add(id);
  }
  return { features: FEATURE_IDS.filter((id) => out.has(id)), dropped };
}

/** "Alarm sound isn't added: you asked for no sound." */
export function droppedText({ id, by, needs }: Dropped): string {
  return `${FEATURES[id].name} ${needs ? `needs ${FEATURES[needs].name}, and you asked for ${EXCLUSIONS[by].name}` : `is left out: you asked for ${EXCLUSIONS[by].name}`}.`;
}
