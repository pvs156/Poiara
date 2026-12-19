/// <reference lib="webworker" />
import opencascade from "replicad-opencascadejs";
import { initCad, buildPieces } from "./build";
import type { ProjectDoc } from "@/model/project";

type Req = { id: number; project: ProjectDoc };

self.onmessage = async (e: MessageEvent<Req>) => {
  const { id, project } = e.data;
  try {
    await initCad(opencascade as never, "/replicad_single.wasm");
    const { pieces } = await buildPieces(project);
    const transfer = pieces.flatMap((p) => [p.mesh.positions.buffer, p.mesh.normals.buffer, p.stl.buffer]);
    (self as unknown as Worker).postMessage({ id, ok: true, pieces }, transfer as Transferable[]);
  } catch (err) {
    (self as unknown as Worker).postMessage({ id, ok: false, error: err instanceof Error ? err.message : String(err) });
  }
};
