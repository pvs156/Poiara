/**
 * Builds the universal firmware and writes what the site serves:
 *   public/firmware/<version>/{bootloader,partitions,app}.bin, …/source/*, and public/firmware/manifest.json.
 * Needs arduino-cli (scripts/setup-toolchain.sh). Usage: npm run firmware:build
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync, copyFileSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { CHIP, MIN_FLASH_BYTES, SETTINGS_FORMAT, makeManifest } from "../src/firmware/manifest";
import { ReleaseNotesSchema } from "../src/firmware/releases";

const FQBN = "esp32:esp32:esp32s3:FlashSize=8M,PartitionScheme=custom,PSRAM=opi";
const SKETCH = "firmware/poiara";
const BUILD = ".firmware-build";

async function main() {
  // Read first: notes that don't parse stop the build before the long part.
  const { notes } = ReleaseNotesSchema.parse(JSON.parse(readFileSync("firmware/release-notes.json", "utf8")));
  rmSync(BUILD, { recursive: true, force: true });
  const version = execFileSync("git", ["rev-parse", "--short", "HEAD"], { encoding: "utf8" }).trim();
  // The version goes into the start-up line the bot prints at boot.
  const flags = `compiler.cpp.extra_flags=-DPOIARA_VERSION="${version}"`;
  execFileSync("arduino-cli", ["compile", "--fqbn", FQBN, "--build-property", flags, "--output-dir", BUILD, SKETCH], { stdio: "inherit" });
  const cores = JSON.parse(execFileSync("arduino-cli", ["core", "list", "--format", "json"], { encoding: "utf8" })) as { platforms?: { id: string; installed_version?: string }[] } | { id: string; installed?: string }[];
  const list = Array.isArray(cores) ? cores.map((c) => ({ id: c.id, v: c.installed })) : (cores.platforms ?? []).map((c) => ({ id: c.id, v: c.installed_version }));
  const coreVersion = list.find((c) => c.id === "esp32:esp32")?.v ?? "unknown";

  const read = (f: string) => new Uint8Array(readFileSync(join(BUILD, f)));
  const partitions = read("poiara.ino.partitions.bin");
  const images = [
    { name: "bootloader" as const, bytes: read("poiara.ino.bootloader.bin"), offset: 0x0 },
    { name: "partitions" as const, bytes: partitions, offset: 0x8000 },
    { name: "app" as const, bytes: read("poiara.ino.bin"), offset: 0x10000 },
  ];
  const sourceFiles = readdirSync(SKETCH).filter((f) => /\.(ino|h|csv)$/.test(f)).sort();
  const manifest = await makeManifest({ version, coreVersion, builtAt: new Date().toISOString(), images, partitionTable: partitions, sourceFiles, chip: CHIP, minFlashBytes: MIN_FLASH_BYTES, settingsFormat: SETTINGS_FORMAT, notes });

  const out = join("public/firmware", version);
  rmSync("public/firmware", { recursive: true, force: true });
  mkdirSync(join(out, "source"), { recursive: true });
  for (const i of images) writeFileSync(join(out, `${i.name}.bin`), i.bytes);
  for (const f of sourceFiles) copyFileSync(join(SKETCH, f), join(out, "source", f));
  writeFileSync("public/firmware/manifest.json", JSON.stringify(manifest, null, 2) + "\n");
  console.log(`firmware ${version}: app ${images[2].bytes.length} bytes → public/firmware/`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
