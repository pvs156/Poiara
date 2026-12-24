import type { StyleId } from "@/model/ids";
import type { LandingMesh } from "./meshData";

/** The printed pieces of a body as it comes. Browser only. */
export async function loadMesh(style: StyleId): Promise<LandingMesh> {
  const r = await fetch(`/landing/${style}.json`);
  if (!r.ok) throw new Error(`landing mesh ${style}: ${r.status}`);
  return (await r.json()) as LandingMesh;
}
