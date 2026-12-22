import type { AnimSpec } from "../Viewer";

/** How much of a wire is drawn (0 to 1), `elapsed` ms after the step's animation started. No animation: all of it. */
export function drawnAt(spec: Pick<AnimSpec, "from" | "ms"> | undefined, elapsed: number): number {
  if (!spec || typeof spec.from !== "number") return 1;
  return Math.min(1, Math.max(0, (elapsed - spec.from) / spec.ms));
}
