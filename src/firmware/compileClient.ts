import type { ProjectDoc } from "@/model/project";
import { generateFirmware } from "./generate";
import { useProject } from "@/model/store";
import { useModel } from "@/ui/state";

/** Everything the firmware depends on; a compile result only applies to the design it was made for. */
export function firmwareKey(p: ProjectDoc): string {
  return JSON.stringify([p.prompt, p.features, p.parts, p.pins]);
}

/** After a reload the compiled image (kept in memory only) is gone, so a saved "ok" would be a lie. */
export function reconcileFirmwareOnLoad() {
  const { project, set } = useProject.getState();
  if (project.firmware.status === "ok" && !useModel.getState().firmwareBin)
    set({ firmware: { ...project.firmware, status: "not-compiled", log: "Compile again to install — the compiled file isn't kept after the page reloads." } });
}

/** Compile the current project on the local server and record the result, if the design hasn't changed meanwhile. */
export async function compileCurrent(): Promise<ProjectDoc["firmware"]> {
  const project = useProject.getState().project;
  const key = firmwareKey(project);
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  let firmware: ProjectDoc["firmware"];
  let bin: Uint8Array | undefined;
  try {
    const res = await fetch("/api/compile", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ project, timeZone }) });
    const r = (await res.json()) as { status?: "ok" | "failed" | "not-compiled"; log?: string; reason?: string; binBase64?: string; error?: string; files?: Record<string, string> };
    const files = r.files ?? generateFirmware(project, { timeZone });
    firmware = { status: r.status ?? "not-compiled", files, log: r.reason ?? r.error ?? r.log ?? "" };
    bin = r.status === "ok" && r.binBase64 ? Uint8Array.from(atob(r.binBase64), (c) => c.charCodeAt(0)) : undefined;
  } catch (e) {
    firmware = { status: "not-compiled", files: generateFirmware(project, { timeZone }), log: `Could not reach the compile service: ${e instanceof Error ? e.message : String(e)}` };
  }
  if (firmwareKey(useProject.getState().project) !== key) return useProject.getState().project.firmware;
  useModel.getState().set({ firmwareBin: bin });
  useProject.getState().set({ firmware });
  return firmware;
}
