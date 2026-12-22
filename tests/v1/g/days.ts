/** Made-up days for the tests that hold the simulator against the firmware's own files: the same seed gives the same day. */
import { toHhMm } from "@/behavior/schedule";
import type { FeatureId, StyleId } from "@/model/ids";
import type { Action, Behavior, Rule } from "@/model/v1/behavior";
import type { SimEvent } from "@/model/v1/sim";

export const POD: FeatureId[] = ["clock", "reminders", "alarm-sound", "dismiss-button"];
export type Day = { behavior: Behavior; script: SimEvent[]; start: { day: number; time: string }; hours: number; features: FeatureId[]; style: StyleId };

/** A small repeatable source of numbers. */
const dice = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 2 ** 32;
};
export function anyDay(seed: number): Day {
  const roll = dice(seed);
  const pick = <T,>(xs: T[]) => xs[Math.floor(roll() * xs.length)];
  const action = (): Action => pick<Action>([{ kind: "message", text: pick(["Stretch", "Drink", "Look up"]) }, { kind: "sound", sound: "alarm" }, { kind: "sound", sound: "chime" }, { kind: "happy" }, { kind: "nod" }]);
  const days = [0, 1, 2, 3, 4, 5, 6].filter(() => roll() < 0.7);
  const rules = Array.from({ length: 1 + Math.floor(roll() * 5) }, (_, i): Rule => {
    const from = Math.floor(roll() * 1440);
    const when = pick<Rule["when"]>([{ kind: "startup" }, { kind: "button" }, { kind: "reminder" }, { kind: "at", time: toHhMm(from), days }, { kind: "every", everyMin: 15 + Math.floor(roll() * 90), from: toHhMm(from), to: toHhMm(Math.floor(roll() * 1440)), days }]);
    return { id: `r${i}`, on: roll() < 0.9, when, do: Array.from({ length: 1 + Math.floor(roll() * 3) }, action) };
  });
  const behavior: Behavior = { rules, ...(roll() < 0.6 ? { quietHours: { from: toHhMm(Math.floor(roll() * 1440)), to: toHhMm(Math.floor(roll() * 1440)) } } : {}) };
  const [features, style] = pick<[FeatureId[], StyleId]>([[POD, "pod"], [[...POD, "face", "nod"], "rounded-cube"], [["clock", "reminders", "alarm-sound", "dismiss-button", "speech"], "pod"], [["clock", "alarm-sound"], "pod"]]);
  const button = features.includes("dismiss-button");
  // At half past the minute, away from the second in which a real bot's once-a-second check comes round.
  const script = Array.from({ length: 8 }, (_, i): SimEvent => {
    const at = 60 * (10 + i * 60 + Math.floor(roll() * 50)) + 30;
    return button && roll() < 0.6 ? { at, type: "button" } : { at, type: "reminder-add", time: toHhMm(Math.floor(roll() * 1440)), text: `Note ${i}` };
  });
  return { behavior, script, start: { day: Math.floor(roll() * 7), time: toHhMm(Math.floor(roll() * 1440)) }, hours: 9, features, style };
}
