import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { POST } from "@/app/api/compile/route";
import { newProject, type ProjectDoc } from "@/model/project";
import { selectParts } from "@/derive/selectParts";
import { assignPins } from "@/derive/assignPins";
import type { FeatureId } from "@/model/ids";

function project(features: FeatureId[], prompt = "desk bot"): ProjectDoc {
  const p = newProject(prompt);
  p.features = features.map((id) => ({ id, enabled: true }));
  p.parts = selectParts(features);
  p.pins = assignPins(p.parts);
  return p;
}
const post = (body: unknown, headers: Record<string, string> = {}) =>
  POST(new Request("http://localhost:3000/api/compile", { method: "POST", headers: { "content-type": "application/json", host: "localhost:3000", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) }));

describe("compile route safety", () => {
  it("refuses raw source files — firmware is generated on the server from the project", async () => {
    const r = await post({ files: { "poiara/build_opt.h": "-wrapper /bin/sh,-c,touch /tmp/pwned" } });
    expect(r.status).toBe(400);
  });
  it("refuses requests from other web pages", async () => {
    const r = await post({ project: project(["clock"]) }, { origin: "https://evil.example" });
    expect(r.status).toBe(403);
  });
  it("refuses non-JSON requests (no-cors text/plain posts)", async () => {
    const r = await post(JSON.stringify({ project: project(["clock"]) }), { "content-type": "text/plain" });
    expect(r.status).toBe(415);
  });
  it("refuses a non-local Host header", async () => {
    const r = await post({ project: project(["clock"]) }, { host: "192.168.1.20:3000" });
    expect(r.status).toBe(403);
  });
  it("refuses an invalid project", async () => {
    expect((await post({ project: { hello: 1 } })).status).toBe(400);
  });
});

describe("compile route toolchain handling", () => {
  it("reports not-compiled when the toolchain is missing", async () => {
    const prev = process.env.ARDUINO_CLI;
    process.env.ARDUINO_CLI = "/nonexistent/arduino-cli";
    try {
      const r = await (await post({ project: project(["clock"]) })).json();
      expect(r.status).toBe("not-compiled");
      expect(r.reason).toMatch(/setup-toolchain/);
    } finally {
      if (prev === undefined) delete process.env.ARDUINO_CLI;
      else process.env.ARDUINO_CLI = prev;
    }
  });
  it("does not claim the toolchain is missing when the probe is only slow", async () => {
    const prev = process.env.ARDUINO_CLI;
    const fs = await import("node:fs/promises");
    const os = await import("node:os");
    const path = await import("node:path");
    const fake = path.join(await fs.mkdtemp(path.join(os.tmpdir(), "fakecli-")), "arduino-cli");
    await fs.writeFile(fake, '#!/bin/sh\nif [ "$1" = core ]; then sleep 5; fi\necho "boom" >&2; exit 1\n', { mode: 0o755 });
    process.env.ARDUINO_CLI = fake;
    process.env.POIARA_PROBE_TIMEOUT_MS = "500";
    try {
      const r = await (await post({ project: project(["clock"]) })).json();
      expect(r.status).toBe("failed");
      expect(r.log).toContain("boom");
    } finally {
      delete process.env.POIARA_PROBE_TIMEOUT_MS;
      if (prev === undefined) delete process.env.ARDUINO_CLI;
      else process.env.ARDUINO_CLI = prev;
    }
  }, 30_000);
});

const cli = process.env.ARDUINO_CLI ?? "arduino-cli";
const hasCore = spawnSync(cli, ["core", "list"], { encoding: "utf8" }).stdout?.includes("esp32:esp32") ?? false;

describe.skipIf(!hasCore)("compile route with arduino-cli", () => {
  it("compiles the full desk bot", async () => {
    const r = await (await post({ project: project(["clock", "reminders", "face", "alarm-sound", "dismiss-button", "nod"], "ends with a backslash \\"), timeZone: "America/New_York" })).json();
    if (r.status !== "ok") console.log(r.log?.slice(-3000));
    expect(r.status).toBe("ok");
    expect(r.binBase64.length).toBeGreaterThan(100_000);
    expect(Object.keys(r.files)).toContain("poiara/config.h");
  }, 600_000);
  it("compiles a build with no screen", async () => {
    const r = await (await post({ project: project(["alarm-sound", "dismiss-button"]) })).json();
    if (r.status !== "ok") console.log(r.log?.slice(-3000));
    expect(r.status).toBe("ok");
  }, 600_000);
});
