import type { ProjectDoc } from "@/model/project";
import { generateFirmware } from "./generate";
import { useProject } from "@/model/store";
import { useModel } from "@/ui/state";

/** Generate firmware for the current project, compile it on the local server, and record the result. */
export async function compileCurrent(): Promise<ProjectDoc["firmware"]> {
  const project = useProject.getState().project;
  const files = generateFirmware(project, { timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone });
  let firmware: ProjectDoc["firmware"];
  try {
    const res = await fetch("/api/compile", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ files }) });
    const r = (await res.json()) as { status: "ok" | "failed" | "not-compiled"; log: string; reason?: string; binBase64?: string; error?: string };
    firmware = { status: r.status ?? "failed", files, log: r.reason ?? r.log ?? r.error ?? "" };
    useModel.getState().set({ firmwareBin: r.binBase64 ? Uint8Array.from(atob(r.binBase64), (c) => c.charCodeAt(0)) : undefined });
  } catch (e) {
    firmware = { status: "not-compiled", files, log: `Could not reach the compile service: ${e instanceof Error ? e.message : String(e)}` };
    useModel.getState().set({ firmwareBin: undefined });
  }
  useProject.getState().set({ firmware });
  return firmware;
}
