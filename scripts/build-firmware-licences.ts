/**
 * Writes src/licences/firmware.json: every library inside the compiled firmware, at the versions setup-toolchain.sh
 * pins, with its licence text. Run it after changing those versions. Needs the toolchain and npm packages installed.
 * Usage: npx tsx scripts/build-firmware-licences.ts [arduinoFolder]
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const folder = process.argv[2] ?? [join(homedir(), "Documents/Arduino"), join(homedir(), "Arduino")].find((d) => existsSync(join(d, "libraries")));
if (!folder) throw new Error("No Arduino libraries found. Run scripts/setup-toolchain.sh first, or name the folder.");
const read = (f: string) => readFileSync(f, "utf8").replace(/\r/g, "").replace(/[ \t]+$/gm, "").trim();
const library = (name: string, file: string) => read(join(folder, "libraries", name, file));

const setup = readFileSync("scripts/setup-toolchain.sh", "utf8");
const pins = [...setup.matchAll(/([\w:]+)@([\d.]+)/g)].map((m) => [m[1], m[2]]);

type Part = { licence: string; url: string; note?: string; texts: string[] };
const PARTS: Record<string, Part> = {
  "esp32:esp32": {
    licence: "LGPL-2.1-or-later and Apache-2.0",
    url: "https://github.com/espressif/arduino-esp32",
    note: "The Arduino core for the ESP32 is under the LGPL. It contains Espressif's ESP-IDF, under the Apache licence, which has parts by others: they are listed at https://docs.espressif.com/projects/esp-idf/en/stable/esp32s3/COPYRIGHT.html",
    texts: ["LGPL-2.1", "Apache-2.0"],
  },
  U8g2: { licence: "BSD-2-Clause", url: "https://github.com/olikraus/u8g2", note: "Its fonts have their own terms, listed at https://github.com/olikraus/u8g2/wiki/fntgrp", texts: ["U8g2"] },
  ESP32Servo: { licence: "LGPL-2.1-or-later", url: "https://github.com/madhephaestus/ESP32Servo", note: "Copyright (c) 2017 John K. Bennett. The original Servo library is by Michael Margolis.", texts: ["LGPL-2.1"] },
  WiFiManager: { licence: "MIT", url: "https://github.com/tzapu/WiFiManager", texts: ["WiFiManager"] },
  ArduinoJson: { licence: "MIT", url: "https://github.com/bblanchon/ArduinoJson", texts: ["ArduinoJson"] },
  LovyanGFX: { licence: "BSD-2-Clause, with parts under MIT and BSD", url: "https://github.com/lovyan03/LovyanGFX", texts: ["LovyanGFX"] },
};
const TEXTS: Record<string, string> = {
  U8g2: library("U8g2", "LICENSE"),
  WiFiManager: library("WiFiManager", "LICENSE"),
  ArduinoJson: library("ArduinoJson", "LICENSE.txt"),
  LovyanGFX: library("LovyanGFX", "license.txt"),
  "Apache-2.0": read("node_modules/esptool-js/LICENSE"),
  "LGPL-2.1": read("node_modules/replicad-opencascadejs/LICENSE"),
};

const parts = pins.map(([name, version]) => {
  if (!PARTS[name]) throw new Error(`${name} is new: add its licence to PARTS in this script.`);
  return { name: name === "esp32:esp32" ? "Arduino core for the ESP32" : name, version, ...PARTS[name] };
});
writeFileSync("src/licences/firmware.json", `${JSON.stringify({ parts, texts: TEXTS }, null, 2)}\n`);
console.log(`wrote src/licences/firmware.json: ${parts.map((p) => `${p.name} ${p.version}`).join(", ")}`);
