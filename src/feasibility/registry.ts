/** Runs every stream's checks, in the fixed stream order. Pure. */
import { STREAM_IDS, type StreamId } from "@/model/v1/streams";
import type { Check, CheckContext, CheckProvider } from "./types";
import { checks as a } from "./checks/a";
import { checks as b } from "./checks/b";
import { checks as c } from "./checks/c";
import { checks as d1 } from "./checks/d1";
import { checks as d2 } from "./checks/d2";
import { checks as e } from "./checks/e";
import { checks as f } from "./checks/f";
import { checks as g } from "./checks/g";
import { checks as h } from "./checks/h";
import { checks as i } from "./checks/i";

export type StreamChecks = { stream: StreamId; checks: CheckProvider[] };

/** Each stream's providers. A stream adds a check by adding a provider to its own checks/<id>.ts. */
export const PROVIDERS: StreamChecks[] = [
  { stream: "a", checks: a },
  { stream: "b", checks: b },
  { stream: "c", checks: c },
  { stream: "d1", checks: d1 },
  { stream: "d2", checks: d2 },
  { stream: "e", checks: e },
  { stream: "f", checks: f },
  { stream: "g", checks: g },
  { stream: "h", checks: h },
  { stream: "i", checks: i },
];

/**
 * The checks of these providers for this design, in stream order. A provider that throws yields one `unknown`
 * check with id "<stream>.error" (once per stream) and never stops the others.
 */
export function runChecksWith(providers: StreamChecks[], ctx: CheckContext): Check[] {
  const out: Check[] = [];
  for (const stream of STREAM_IDS) {
    let failed = false;
    for (const entry of providers.filter((p) => p.stream === stream))
      for (const provider of entry.checks) {
        try {
          out.push(...provider(ctx));
        } catch (err) {
          if (failed) continue;
          failed = true;
          out.push({
            id: `${stream}.error`,
            group: "requirements",
            label: "A check could not be run",
            status: "unknown",
            detail: `One of the checks could not be run (${err instanceof Error ? err.message : String(err)}), so its result is unknown.`,
          });
        }
      }
  }
  return out;
}

/** Every stream's checks for this design. */
export function runChecks(ctx: CheckContext): Check[] {
  return runChecksWith(PROVIDERS, ctx);
}
