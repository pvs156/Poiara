import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { POST } from "@/app/api/compile/route";
import { generateFirmware } from "@/firmware/generate";
import { newProject } from "@/model/project";
import { selectParts } from "@/derive/selectParts";
import { assignPins } from "@/derive/assignPins";
import type { FeatureId } from "@/model/ids";

const post = (files: Record<string, string>) =>
  POST(new Request("http://x/api/compile", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ files }) }));

describe("compile route", () => {
  it("reports not-compiled when the toolchain is missing", async () => {
    const prev = process.env.ARDUINO_CLI;
    process.env.ARDUINO_CLI = "/nonexistent/arduino-cli";
    try {
      const r = await (await post({ "poiara/poiara.ino": "void setup(){} void loop(){}" })).json();
      expect(r.status).toBe("not-compiled");
      expect(r.reason).toMatch(/setup-toolchain/);
    } finally {
      if (prev === undefined) delete process.env.ARDUINO_CLI;
      else process.env.ARDUINO_CLI = prev;
    }
  });
  it("does not claim the toolchain is missing when the probe is only slow", async () => {
    const prev = process.env.ARDUINO_CLI;
    // A fake CLI whose `core list` hangs past the probe timeout and whose compile fails.
    const fs = await import("node:fs/promises");
    const os = await import("node:os");
    const path = await import("node:path");
    const fake = path.join(await fs.mkdtemp(path.join(os.tmpdir(), "fakecli-")), "arduino-cli");
    await fs.writeFile(fake, '#!/bin/sh\nif [ "$1" = core ]; then sleep 5; fi\necho "boom" >&2; exit 1\n', { mode: 0o755 });
    process.env.ARDUINO_CLI = fake;
    process.env.POIARA_PROBE_TIMEOUT_MS = "500";
    try {
      const r = await (await post({ "poiara/poiara.ino": "void setup(){} void loop(){}" })).json();
      expect(r.status).toBe("failed");
      expect(r.log).toContain("boom");
    } finally {
      delete process.env.POIARA_PROBE_TIMEOUT_MS;
      if (prev === undefined) delete process.env.ARDUINO_CLI;
      else process.env.ARDUINO_CLI = prev;
    }
  }, 30_000);
  it("rejects paths outside the sketch folder", async () => {
    const r = await post({ "../evil.h": "x" });
    expect(r.status).toBe(400);
  });
});

const cli = process.env.ARDUINO_CLI ?? "arduino-cli";
const hasCore = spawnSync(cli, ["core", "list"], { encoding: "utf8" }).stdout?.includes("esp32:esp32") ?? false;

describe.skipIf(!hasCore)("compile route with arduino-cli", () => {
  it("compiles the full desk bot", async () => {
    const all: FeatureId[] = ["clock", "reminders", "face", "alarm-sound", "dismiss-button", "nod"];
    const p = newProject("x");
    p.features = all.map((id) => ({ id, enabled: true }));
    p.parts = selectParts(all);
    p.pins = assignPins(p.parts);
    const r = await (await post(generateFirmware(p))).json();
    if (r.status !== "ok") console.log(r.log?.slice(-3000));
    expect(r.status).toBe("ok");
    expect(r.binBase64.length).toBeGreaterThan(100_000);
  }, 600_000);
  it("compiles a build with no screen", async () => {
    const some: FeatureId[] = ["alarm-sound", "dismiss-button"];
    const p = newProject("x");
    p.features = some.map((id) => ({ id, enabled: true }));
    p.parts = selectParts(some);
    p.pins = assignPins(p.parts);
    const r = await (await post(generateFirmware(p))).json();
    if (r.status !== "ok") console.log(r.log?.slice(-3000));
    expect(r.status).toBe("ok");
  }, 600_000);
});
