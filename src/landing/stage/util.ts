export const TAU = Math.PI * 2;
export const clamp = (v: number, a = 0, b = 1): number => Math.min(b, Math.max(a, v));
export const smooth = (t: number): number => t * t * (3 - 2 * t);
/** 7:05, on the bot's own screen. */
export function clockText(min: number): string {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  const h = Math.floor(m / 60);
  return `${h % 12 || 12}:${String(m % 60).padStart(2, "0")}`;
}
/** A robot that was let go, `dt` seconds later: it turns on at `speed` (radians per 1/60 s), slows down and drifts back to the front. */
export function spun(turn: number, speed: number, dt: number): { turn: number; speed: number } {
  const keep = Math.pow(0.92, dt * 60);
  // The sum of all the small turns in that time.
  return { turn: (turn + (speed * (1 - keep)) / 0.08) * Math.exp(-dt * 0.9), speed: speed * keep };
}
