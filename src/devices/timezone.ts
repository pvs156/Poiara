/** Named time zones for the picker. The robot keeps a rule string (POSIX TZ); people know zones by name. Pure. */
import { posixTz } from "@/firmware/settings";

/** For a browser that cannot list its zones. */
const FEW = ["America/Chicago", "America/Denver", "America/Los_Angeles", "America/New_York", "America/Sao_Paulo", "Asia/Dubai", "Asia/Kolkata", "Asia/Singapore", "Asia/Tokyo", "Australia/Sydney", "Europe/Berlin", "Europe/London", "Europe/Paris", "Pacific/Auckland"];

let names: string[] | null = null;
/** Every zone the browser knows, plus UTC, in order. */
export function zoneNames(): string[] {
  if (names) return names;
  let all = FEW;
  try {
    all = Intl.supportedValuesOf("timeZone");
  } catch {
    // an older browser: the short list
  }
  return (names = [...new Set([...all, "UTC"])].sort());
}

let byRule: Map<string, string> | null = null;
/** A zone with this rule: `prefer` when its rule matches, else the first by name; null when no zone has it. */
export function zoneFor(tz: string, prefer?: string): string | null {
  if (prefer && posixTz(prefer) === tz) return prefer;
  if (!byRule) {
    byRule = new Map();
    for (const n of zoneNames()) {
      const rule = posixTz(n);
      if (!byRule.has(rule)) byRule.set(rule, n);
    }
    byRule.set("UTC0", "UTC");
  }
  return byRule.get(tz) ?? null;
}

/** What to show for a robot's rule: the zone's name, or the rule itself when no zone has it. */
export const tzText = (tz: string, prefer?: string): string => zoneFor(tz, prefer) ?? tz;
