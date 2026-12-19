import type { ProjectDoc } from "@/model/project";
import type { BuiltPiece } from "./build";

let worker: Worker | null = null;
let seq = 0;
const pending = new Map<number, { resolve: (p: BuiltPiece[]) => void; reject: (e: Error) => void }>();

function getWorker(): Worker {
  if (!worker) {
    worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (e: MessageEvent<{ id: number; ok: boolean; pieces?: BuiltPiece[]; error?: string }>) => {
      const p = pending.get(e.data.id);
      if (!p) return;
      pending.delete(e.data.id);
      if (e.data.ok) p.resolve(e.data.pieces!);
      else p.reject(new Error(e.data.error));
    };
  }
  return worker;
}

/** Build the printable pieces off the main thread. Only the latest request matters to callers. */
export function buildInWorker(project: ProjectDoc): Promise<BuiltPiece[]> {
  const id = ++seq;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    getWorker().postMessage({ id, project });
  });
}
