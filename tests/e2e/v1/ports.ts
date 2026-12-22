/**
 * Each stream's private ports for end-to-end tests, so ten worktrees can run at once. playwright.v1.config.ts reads
 * POIARA_STREAM and takes its ports from here. Never 3123 or 8787 (the shared dev ports), and never 3150.
 */
export const V1_PORTS = {
  a: { web: 3161, worker: 9261 },
  b: { web: 3162, worker: 9262 },
  c: { web: 3163, worker: 9263 },
  d1: { web: 3164, worker: 9264 },
  d2: { web: 3165, worker: 9265 },
  e: { web: 3166, worker: 9266 },
  f: { web: 3167, worker: 9267 },
  g: { web: 3168, worker: 9268 },
  h: { web: 3169, worker: 9269 },
  i: { web: 3170, worker: 9270 },
  /** The foundation's own checks, and the integrator's runs on feat/v1-p0. */
  foundation: { web: 3160, worker: 9260 },
} as const;
export type V1PortOwner = keyof typeof V1_PORTS;

/** The ports for POIARA_STREAM. Throws, naming the valid ids, when it is missing or unknown. */
export function portsFor(stream: string | undefined): { stream: V1PortOwner; web: number; worker: number; inspector: number } {
  if (!stream || !(stream in V1_PORTS)) throw new Error(`Set POIARA_STREAM to your stream id (${Object.keys(V1_PORTS).join(", ")}): it picks your private ports. Got "${stream ?? ""}".`);
  const p = V1_PORTS[stream as V1PortOwner];
  return { stream: stream as V1PortOwner, web: p.web, worker: p.worker, inspector: p.worker + 100 };
}
