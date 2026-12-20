import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { newProject, type ProjectDoc } from "@/model/project";
import { selectParts } from "@/derive/selectParts";
import { assignPins } from "@/derive/assignPins";
import type { FeatureId } from "@/model/ids";
import { encodeSettings, settingsFor, SETTINGS_OFFSET } from "@/firmware/settings";

const DIR = "firmware/poiara";
const hasGpp = spawnSync("g++", ["--version"]).status === 0;
const hasCli = spawnSync("arduino-cli", ["version"]).status === 0;

function project(features: FeatureId[]): ProjectDoc {
  const p = newProject("desk bot");
  p.features = features.map((id) => ({ id, enabled: true }));
  p.parts = selectParts(features);
  p.pins = assignPins(p.parts);
  return p;
}

describe("universal sketch", () => {
  it("has no compile-time feature flags or pin defines", () => {
    const files = readdirSync(DIR).filter((n) => n.endsWith(".h") || n.endsWith(".ino"));
    expect(files).toEqual(expect.arrayContaining(["poiara.ino", "settings.h", "settings_core.h", ...["display", "wifi", "clock", "face", "buzzer", "nod", "reminders", "button", "web"].map((m) => `mod_${m}.h`)]));
    for (const f of files) expect(readFileSync(join(DIR, f), "utf8")).not.toMatch(/#if HAS_|#define PIN_|POIARA_TZ/);
  });

  it("puts the settings partition where the browser writes it", () => {
    const csv = readFileSync(join(DIR, "partitions.csv"), "utf8");
    expect(csv).toMatch(new RegExp(`^poiara,\\s*data,\\s*0x40,\\s*0x${SETTINGS_OFFSET.toString(16)},\\s*0x1000`, "m"));
    expect(csv).toMatch(/^nvs,\s*data,\s*nvs,\s*0x9000,\s*0x5000/m);
  });

  it.skipIf(!hasGpp)("the C++ parser accepts what encodeSettings writes and rejects corrupt, blank, long and wrong-version images", () => {
    const tmp = mkdtempSync(join(tmpdir(), "poiara-host-"));
    const exe = join(tmp, "host");
    const built = spawnSync("g++", ["-std=c++17", "tests/firmware/host/settings_host.cpp", "-I", DIR, "-o", exe], { encoding: "utf8" });
    expect(built.status, built.stderr).toBe(0);
    const good = encodeSettings(settingsFor(project(["clock", "face", "nod"])));
    const flipped = good.slice();
    flipped[20] ^= 0xff;
    const long = good.slice();
    long[5] = 0x88;
    long[6] = 0x13; // 5000
    const v2 = good.slice();
    v2[4] = 2;
    const cases: [string, Uint8Array, string][] = [
      ["good", good, "ok features=3"],
      ["flipped", flipped, "defaults sda=8"],
      ["blank", new Uint8Array(4096).fill(0xff), "defaults sda=8"],
      ["long", long, "defaults sda=8"],
      ["v2", v2, "defaults sda=8"],
    ];
    for (const [name, bytes, want] of cases) {
      const file = join(tmp, `${name}.bin`);
      writeFileSync(file, bytes);
      expect(spawnSync(exe, [file], { encoding: "utf8" }).stdout.trim(), name).toBe(want);
    }
  });

  it.skipIf(!hasCli)("compiles once for the ESP32-S3", () => {
    const r = spawnSync("arduino-cli", ["compile", "--fqbn", "esp32:esp32:esp32s3:FlashSize=8M,PartitionScheme=custom", DIR], { encoding: "utf8", timeout: 600_000 });
    expect(r.status, (r.stdout + r.stderr).slice(-3000)).toBe(0);
  }, 620_000);
});
