/**
 * What a printer has to lay down in the air, from the mesh as it lies on the bed: whole patches that touch nothing, ledges held
 * on one side only, and bridges held on two. Undersides of 45° or steeper print by themselves and are not listed.
 */
import { latticeSpans, PITCH } from "@/geometry/assembly/shape";

const STEPS: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]];
const W = 4096;
/** `at`: where, on the bed. `ledge`: the furthest any of it is from what holds it, bridges left out (mm). `bridge`: its longest bridge (mm). */
export type Air = { at: [number, number, number]; area: number; held: boolean; ledge: number; bridge: number };

export function inTheAir(positions: ArrayLike<number>): Air[] {
  const cols = latticeSpans({ id: "p", name: "p", kind: "piece", shells: [positions] }, 2, [0, 0]);
  // Every flat start over the bed: its column, its height.
  const starts = new Map<string, { k: number; z: number }>();
  for (const [k, s] of cols) for (let i = 0; i < s.length; i += 2) if (s[i] > 1 && s[i + 1] - s[i] > 0.05) starts.set(`${k}|${i}`, { k, z: s[i] });
  const holds = (k: number, z: number): boolean => {
    const s = cols.get(k) ?? [];
    for (let i = 0; i < s.length; i += 2) if (s[i] <= z - 0.35 && s[i + 1] >= z + 0.02) return true;
    return false;
  };
  const same = (k: number, z: number): string | null => {
    const s = cols.get(k) ?? [];
    for (let i = 0; i < s.length; i += 2) if (Math.abs(s[i] - z) < 0.35 && starts.has(`${k}|${i}`)) return `${k}|${i}`;
    return null;
  };
  const seen = new Set<string>();
  const out: Air[] = [];
  for (const [id0] of starts) {
    if (seen.has(id0)) continue;
    const patch: string[] = [id0];
    seen.add(id0);
    for (let n = 0; n < patch.length; n++) {
      const { k, z } = starts.get(patch[n])!;
      for (const [dx, dy] of STEPS) {
        const next = same(k + dx + W * dy, z);
        if (next && !seen.has(next)) seen.add(next), patch.push(next);
      }
    }
    // Steps to the nearest thing that holds, over the patch.
    const steps = new Map<string, number>();
    let edge = patch.filter((id) => STEPS.some(([dx, dy]) => holds(starts.get(id)!.k + dx + W * dy, starts.get(id)!.z)));
    const held = edge.length > 0;
    for (const id of edge) steps.set(id, 1);
    for (let n = 2; edge.length; n++) {
      const next: string[] = [];
      for (const id of edge)
        for (const [dx, dy] of STEPS) {
          const { k, z } = starts.get(id)!;
          const q = same(k + dx + W * dy, z);
          if (q && !steps.has(q)) steps.set(q, n), next.push(q);
        }
      edge = next;
    }
    let ledge = 0, bridge = 0, worst = starts.get(id0)!;
    for (const id of patch) {
      const { k, z } = starts.get(id)!;
      const near = (steps.get(id) ?? Infinity) * PITCH;
      if (near <= 1.3) continue;
      // Held at both ends of a straight line over the patch: a bridge.
      const far = STEPS.map(([dx, dy]) => {
        let zz = z;
        for (let n = 1; n < 400; n++) {
          const q = k + n * (dx + W * dy);
          if (holds(q, zz)) return n * PITCH * Math.hypot(dx, dy);
          const next = same(q, zz);
          if (!next) return Infinity;
          zz = starts.get(next)!.z;
        }
        return Infinity;
      });
      const span = Math.min(far[0] + far[1], far[2] + far[3], far[4] + far[5], far[6] + far[7]);
      if (span < Infinity) bridge = Math.max(bridge, span);
      else if (near > ledge) (ledge = near), (worst = { k, z });
    }
    // A patch one line of the lattice wide is the edge of a hole or a curved wall, not a ledge.
    const xs = patch.map((id) => starts.get(id)!.k % W), ys = patch.map((id) => Math.floor(starts.get(id)!.k / W));
    if (new Set(xs).size < 2 || new Set(ys).size < 2) continue;
    const x = (worst.k % W) - W / 2, y = Math.floor(worst.k / W) - W / 2;
    out.push({ at: [x * PITCH, y * PITCH, worst.z], area: patch.length * PITCH * PITCH, held, ledge, bridge });
  }
  return out.filter((a) => a.area > 0.8 && (!a.held || a.ledge > 1.3 || a.bridge > 5));
}
