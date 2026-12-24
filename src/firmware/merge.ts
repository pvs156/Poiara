/** Which settings an install writes: the design's, with the bot's own name, time zone, blink and nod kept or not. Pure. */
import { EDITABLE_FIELDS, editableOf, fitChanges, sameValue, type Editable } from "@/devices/fields";
import type { DeviceOverrides, StoredSettings } from "@/devices/types";
import { clampNod, type BotSettings } from "./settings";

/** The four settings that can be the bot's own, from whatever was found: any value the bot could not use is left out. */
export function editableFrom(found: unknown): Partial<Editable> {
  const s = (found && typeof found === "object" ? found : {}) as Record<string, unknown>;
  const nod = s.nod as Editable["nod"] | undefined;
  return fitChanges({
    ...(typeof s.name === "string" ? { name: s.name } : {}),
    ...(typeof s.tz === "string" ? { tz: s.tz } : {}),
    ...(typeof s.blink === "number" ? { blink: s.blink } : {}),
    ...(nod && typeof nod === "object" && [nod.min, nod.max, nod.every].every((n) => typeof n === "number") ? { nod } : {}),
  });
}

/**
 * Features, pins, display, body and everything else always come from the design. Name, time zone, blink and nod come
 * from the bot when `keepBot`. Nod always ends up inside the angles the body was checked for.
 */
export function mergeSettings(design: BotSettings, found: BotSettings | StoredSettings | Partial<Editable> | null, keepBot: boolean): BotSettings {
  const s = { ...design, ...(keepBot ? editableFrom(found) : {}) };
  return { ...s, nod: clampNod(s.nod) };
}

/**
 * How the builder corrected this robot's picture (upside down, mirrored, colours). It belongs to the screen that is
 * fitted, not to the design, so every install keeps it, as long as the screen is the same model.
 */
export function withLook(written: BotSettings, found: BotSettings | StoredSettings | null): BotSettings {
  const look = found?.look;
  return typeof look === "number" && Number.isInteger(look) && look > 0 && look <= 15 && found?.display === written.display ? { ...written, look } : written;
}

/**
 * What was found on the bot that is its own: a value that differs from the one last installed on it, or that was its
 * own already. With nothing to compare with (a bot this browser did not install) every value found counts.
 */
export function changedOnBot(found: unknown, installed: unknown, before: DeviceOverrides): Partial<Editable> {
  const [has, put] = [editableFrom(found), editableFrom(installed)];
  return Object.fromEntries(
    EDITABLE_FIELDS.filter((f) => has[f] !== undefined && (before[f] !== undefined || put[f] === undefined || !sameValue(f, has[f]!, put[f]!))).map((f) => [f, has[f]]),
  );
}

/** After an install that kept the bot's values: which of them are its own from now on. `before` were its own already. */
export function ownValues(design: BotSettings, written: BotSettings, before: DeviceOverrides): DeviceOverrides {
  const [d, w] = [editableOf(design), editableOf(written)];
  return Object.fromEntries(EDITABLE_FIELDS.filter((f) => before[f] !== undefined || !sameValue(f, d[f], w[f])).map((f) => [f, w[f]]));
}
