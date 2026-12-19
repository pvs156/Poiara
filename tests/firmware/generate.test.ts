import { describe, it, expect } from "vitest";
import { generateFirmware, posixTz } from "@/firmware/generate";
import { newProject, type ProjectDoc } from "@/model/project";
import { selectParts } from "@/derive/selectParts";
import { assignPins } from "@/derive/assignPins";
import type { FeatureId } from "@/model/ids";

function project(features: FeatureId[]): ProjectDoc {
  const p = newProject("x");
  p.features = features.map((id) => ({ id, enabled: true }));
  p.parts = selectParts(features);
  p.pins = assignPins(p.parts);
  return p;
}
const ALL: FeatureId[] = ["clock", "reminders", "face", "alarm-sound", "dismiss-button", "nod"];

describe("generateFirmware", () => {
  it("writes pins into config.h", () => {
    const f = generateFirmware(project(ALL));
    const cfg = f["poiara/config.h"];
    for (const line of ["#define PIN_BUZZER 4", "#define PIN_BUTTON 5", "#define PIN_SERVO 6", "#define PIN_SDA 8", "#define PIN_SCL 9"]) expect(cfg).toContain(line);
    expect(cfg).toContain("#define HAS_NOD 1");
  });
  it("leaves out modules for disabled features", () => {
    const f = generateFirmware(project(["clock", "face"]));
    expect(Object.keys(f)).not.toContain("poiara/mod_nod.h");
    expect(f["poiara/poiara.ino"]).not.toContain("setup_nod");
    expect(f["poiara/config.h"]).toContain("#define HAS_NOD 0");
  });
  it("includes every enabled module and calls its setup and loop", () => {
    const f = generateFirmware(project(ALL));
    for (const m of ["display", "wifi", "clock", "face", "buzzer", "button", "nod", "reminders"]) {
      expect(Object.keys(f)).toContain(`poiara/mod_${m}.h`);
      expect(f["poiara/poiara.ino"]).toContain(`setup_${m}()`);
    }
  });
  it("never puts Wi-Fi credentials in the source", () => {
    for (const src of Object.values(generateFirmware(project(ALL)))) {
      expect(src.toLowerCase()).not.toContain("password");
      expect(src).not.toMatch(/WiFi\.begin\(\s*"/);
    }
  });
  it("uses the setup network name from the spec", () => {
    expect(generateFirmware(project(ALL))["poiara/mod_wifi.h"]).toContain('"Poiara-Setup"');
  });
  it("keeps working offline when Wi-Fi isn't set up (no restart loop)", () => {
    const f = generateFirmware(project(ALL));
    expect(f["poiara/mod_wifi.h"]).not.toContain("ESP.restart");
    const main = f["poiara/poiara.ino"];
    for (const m of ["display", "face", "buzzer", "nod", "button"]) expect(main.indexOf(`setup_${m}()`)).toBeLessThan(main.indexOf("setup_wifi()"));
    expect(main.indexOf("setup_wifi()")).toBeLessThan(main.indexOf("setup_clock()"));
  });
  it("keeps the prompt comment from breaking the sketch", () => {
    const p = project(["clock"]);
    p.prompt = "ends with a backslash \\";
    expect(generateFirmware(p)["poiara/poiara.ino"].split("\n")[0]).not.toContain("\\");
  });
  it("maps time zones to POSIX strings", () => {
    expect(posixTz("America/New_York")).toBe("EST5EDT,M3.2.0,M11.1.0");
    expect(posixTz("Nowhere/Unknown")).toBe("UTC0");
  });
});
