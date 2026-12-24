import type { ProjectDoc } from "@/model/project";
import type { BuiltPiece } from "./build";
import type { BuiltCoupon } from "./coupons";
import type { OpenedDesign } from "./inside";
import type { CadRequest } from "./serve";
import { checkRelease, UPDATED } from "@/release/check";

type Answer = { pieces?: BuiltPiece[]; coupons?: BuiltCoupon[]; opened?: OpenedDesign };
type Job = { id: number; req: Omit<CadRequest, "id">; replaceable: boolean; startedAt: number; resolve: (a: Answer) => void; reject: (e: Error) => void };

/** A newer version of the design was asked for before this one was built. */
export class SupersededError extends Error {
  constructor() {
    super("A newer design is being built instead.");
    this.name = "SupersededError";
  }
}

/** An outdated build that has run this long is stopped: starting the builder again takes about a second, a Pod many. */
const STOP_AFTER_MS = 3000;

let worker: Worker | null = null;
let seq = 0;
let active: Job | null = null;
let waiting: Job[] = [];

function getWorker(): Worker {
  if (!worker) {
    const w = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
    worker = w;
    w.onmessage = (e: MessageEvent<{ id: number; ok: boolean; error?: string } & Answer>) => {
      const job = active;
      if (worker !== w || job?.id !== e.data.id) return;
      active = null;
      if (e.data.ok) job.resolve(e.data);
      else job.reject(new Error(e.data.error));
      next();
    };
    // The worker's script couldn't load (offline, say, or it went with an older release). Every waiting request fails, and the next one tries again.
    w.onerror = () => {
      w.terminate();
      if (worker !== w) return; // already replaced: the waiting requests are the new one's
      worker = null;
      const all = [...(active ? [active] : []), ...waiting];
      active = null;
      waiting = [];
      if (all.length)
        void checkRelease().then((newer) => {
          for (const j of all) j.reject(new Error(newer ? UPDATED : "The 3D model builder couldn't start. Check your connection and try again."));
        });
    };
  }
  return worker;
}

/** The worker gets one request at a time, so one that is no longer wanted can still be dropped. */
function next() {
  if (active) return;
  const job = waiting.shift();
  if (!job) return;
  active = job;
  job.startedAt = Date.now();
  getWorker().postMessage({ id: job.id, ...job.req });
}

/** Drops the builds a newer one replaces. */
function supersede() {
  const old = waiting.filter((j) => j.replaceable);
  waiting = waiting.filter((j) => !j.replaceable);
  // Planning the wires takes seconds, and its picture is of no use any more: it is stopped right away.
  if (active?.replaceable && (active.req.want === "inside" || Date.now() - active.startedAt >= STOP_AFTER_MS)) {
    old.unshift(active);
    active = null;
    worker?.terminate();
    worker = null;
  }
  for (const j of old) j.reject(new SupersededError());
}

/** `replaceable`: a newer build drops it. `replaces`: it is that newer build. */
function ask(req: Omit<CadRequest, "id">, replaceable = false, replaces = replaceable): Promise<Answer> {
  return new Promise((resolve, reject) => {
    if (replaces) supersede();
    waiting.push({ id: ++seq, req, replaceable, startedAt: 0, resolve, reject });
    next();
  });
}

/**
 * Build the printable pieces off the main thread. Only the latest design matters: an older one still waiting, or
 * running for a while, is dropped with a SupersededError. `keep`: a build of its own (the empty chat's preview),
 * which is never dropped and drops nothing.
 */
export async function buildInWorker(project: ProjectDoc, { keep = false } = {}): Promise<BuiltPiece[]> {
  return (await ask({ project }, !keep)).pieces!;
}

/** Cut the fit-test pieces off the main thread. Quick when this design's pieces were the last ones built. */
export async function buildCouponsInWorker(project: ProjectDoc): Promise<BuiltCoupon[]> {
  return (await ask({ project, want: "coupons" })).coupons!;
}

/** Cut the design open and plan its wires, off the main thread: seconds. Dropped (SupersededError) when a newer design is built. */
export async function openInWorker(project: ProjectDoc): Promise<OpenedDesign> {
  return (await ask({ project, want: "inside" }, true, false)).opened!;
}
