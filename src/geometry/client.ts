import type { ProjectDoc } from "@/model/project";
import type { BuiltPiece } from "./build";
import type { BuiltCoupon } from "./coupons";
import type { CadRequest } from "./serve";

type Answer = { pieces?: BuiltPiece[]; coupons?: BuiltCoupon[] };

let worker: Worker | null = null;
let seq = 0;
const pending = new Map<number, { resolve: (a: Answer) => void; reject: (e: Error) => void }>();

function getWorker(): Worker {
  if (!worker) {
    const w = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
    worker = w;
    w.onmessage = (e: MessageEvent<{ id: number; ok: boolean; error?: string } & Answer>) => {
      const p = pending.get(e.data.id);
      if (!p) return;
      pending.delete(e.data.id);
      if (e.data.ok) p.resolve(e.data);
      else p.reject(new Error(e.data.error));
    };
    // The worker's script couldn't load (offline, say). Every waiting request fails, and the next one tries again.
    w.onerror = () => {
      w.terminate();
      if (worker !== w) return; // already replaced: the waiting requests are the new one's
      worker = null;
      const waiting = [...pending.values()];
      pending.clear();
      for (const p of waiting) p.reject(new Error("The 3D model builder couldn't start. Check your connection and try again."));
    };
  }
  return worker;
}

function ask(req: Omit<CadRequest, "id">): Promise<Answer> {
  const id = ++seq;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    getWorker().postMessage({ id, ...req });
  });
}

/** Build the printable pieces off the main thread. Only the latest request matters to callers. */
export async function buildInWorker(project: ProjectDoc): Promise<BuiltPiece[]> {
  return (await ask({ project })).pieces!;
}

/** Cut the fit-test pieces off the main thread. Quick when this design's pieces were the last ones built. */
export async function buildCouponsInWorker(project: ProjectDoc): Promise<BuiltCoupon[]> {
  return (await ask({ project, want: "coupons" })).coupons!;
}
