/** The assembly check as the app runs it, on the pieces it has just built: the thinnest and the thickest screen that fits, with the plugs either way. Pure. */
import type { PieceName } from "@/model/ids";
import type { ProjectDoc } from "@/model/project";
import { checkAssembly, type AssemblyIssue } from "../assembly/check";
import { SCREEN } from "./layout";
import { kitPlan } from "./plan";
import type { Build } from "./things";

/** Every way the parts may come that the body has to take. */
export const BUILDS: Build[] = [SCREEN.thickMin, SCREEN.thickMax].flatMap((thick) => [true, false].map((straight) => ({ thick, straight })));
/** Two of them hold both ends of each: quick enough to run after every build. */
const QUICK: Build[] = [BUILDS[0], BUILDS[3]];

export function assemblyIssues(project: ProjectDoc, pieces: Partial<Record<PieceName, ArrayLike<number>>>, builds: Build[] = BUILDS): AssemblyIssue[] {
  return builds.flatMap((b) => checkAssembly(kitPlan(project, pieces, b)));
}

export function tryAssembly(project: ProjectDoc, pieces: { name: PieceName; mesh: { positions: ArrayLike<number> } }[]): string[] {
  const byName = Object.fromEntries(pieces.map((p) => [p.name, p.mesh.positions]));
  return [...new Set(assemblyIssues(project, byName, QUICK).map((i) => i.message))];
}
