// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { compileCurrent, firmwareKey, reconcileFirmwareOnLoad } from "@/firmware/compileClient";
import { useProject } from "@/model/store";
import { useModel } from "@/ui/state";
import { newProject } from "@/model/project";
import { selectParts } from "@/derive/selectParts";
import { assignPins } from "@/derive/assignPins";

function seed() {
  const p = newProject("desk bot");
  p.features = [{ id: "clock", enabled: true }];
  p.parts = selectParts(["clock"]);
  p.pins = assignPins(p.parts);
  useProject.getState().replace(p);
  useModel.getState().set({ firmwareBin: undefined });
}

describe("compileCurrent", () => {
  beforeEach(seed);
  it("ignores a result for a design that changed while compiling", async () => {
    let release!: () => void;
    vi.stubGlobal("fetch", () => new Promise((res) => (release = () => res(new Response(JSON.stringify({ status: "ok", log: "", binBase64: "AAEC", files: {} }))))));
    const pending = compileCurrent();
    useProject.getState().set({ features: [{ id: "face", enabled: true }] });
    release();
    await pending;
    expect(useProject.getState().project.firmware.status).not.toBe("ok");
    expect(useModel.getState().firmwareBin).toBeUndefined();
    vi.unstubAllGlobals();
  });
  it("sends the project, not source code", async () => {
    let sent: Record<string, unknown> = {};
    vi.stubGlobal("fetch", async (_u: string, init: RequestInit) => {
      sent = JSON.parse(String(init.body));
      return new Response(JSON.stringify({ status: "ok", log: "", binBase64: "AAEC", files: { "poiara/config.h": "x" } }));
    });
    const fw = await compileCurrent();
    expect(Object.keys(sent).sort()).toEqual(["project", "timeZone"]);
    expect(fw.status).toBe("ok");
    expect(useModel.getState().firmwareBin).toEqual(new Uint8Array([0, 1, 2]));
    vi.unstubAllGlobals();
  });
});

describe("reconcileFirmwareOnLoad", () => {
  beforeEach(seed);
  it("drops a saved 'ok' when the compiled image is gone after a reload", () => {
    useProject.getState().set({ firmware: { status: "ok", files: { a: "b" }, log: "" } });
    reconcileFirmwareOnLoad();
    expect(useProject.getState().project.firmware.status).toBe("not-compiled");
  });
  it("keys change when pins change", () => {
    const a = firmwareKey(useProject.getState().project);
    useProject.getState().set({ pins: [] });
    expect(firmwareKey(useProject.getState().project)).not.toBe(a);
  });
});
