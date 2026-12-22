/**
 * Compiles and runs a host-side C++ test of a firmware `*_core.h` file. Finds g++ and ArduinoJson the way
 * tests/firmware/universal.test.ts does. Without them the tests are skipped with a printed reason; with
 * POIARA_REQUIRE_HOST=1 a missing toolchain is a failure (the integrator sets it).
 *
 *   const host = hostCpp("tests/v1/g/host/behavior_host.cpp");
 *   describeHost(host, "behavior_core.h", () => { it("…", () => expect(host.run("vector", "3").stdout).toBe("…")); });
 */
import { describe, it, expect } from "vitest";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

export const FIRMWARE_DIR = "firmware/poiara";

const hasGpp = spawnSync("g++", ["--version"]).status === 0;
const hasCli = spawnSync("arduino-cli", ["version"]).status === 0;
const userDir = hasCli ? spawnSync("arduino-cli", ["config", "get", "directories.user"], { encoding: "utf8" }).stdout.trim() : "";
/** ArduinoJson's src folder, or "" when it is not installed. ARDUINOJSON_SRC overrides the search. */
export const ARDUINOJSON =
  process.env.ARDUINOJSON_SRC ??
  [join(homedir(), "Arduino/libraries/ArduinoJson/src"), userDir && join(userDir, "libraries/ArduinoJson/src"), join(homedir(), "Documents/Arduino/libraries/ArduinoJson/src")].find((d) => d && existsSync(d)) ??
  "";

export type HostRun = { stdout: string; stderr: string; status: number | null };
export type HostCpp = {
  source: string;
  /** Whether it can be compiled here. */
  available: boolean;
  /** Why not, in words, when it cannot. */
  reason: string;
  /** Runs the program with these arguments (compiling it on first use). `stdout` is trimmed. */
  run: (...args: string[]) => HostRun;
  /** Writes `bytes` to a temporary file and returns its path, for programs that read a file. */
  file: (bytes: Uint8Array | string, name?: string) => string;
};

/**
 * A host program built from one .cpp file with firmware/poiara on its include path.
 * `arduinoJson: false` is for cores that do not use it: they then need only g++.
 */
export function hostCpp(source: string, opts: { arduinoJson?: boolean; flags?: string[] } = {}): HostCpp {
  const needsJson = opts.arduinoJson !== false;
  const hasJson = !!ARDUINOJSON && existsSync(ARDUINOJSON);
  const available = hasGpp && (!needsJson || hasJson);
  const reason = available ? "" : !hasGpp ? "g++ is not installed" : "ArduinoJson is not installed (set ARDUINOJSON_SRC to its src folder)";
  let exe = "";
  const build = () => {
    if (exe) return exe;
    if (!available) throw new Error(`Cannot build ${source}: ${reason}.`);
    const out = join(mkdtempSync(join(tmpdir(), "poiara-host-")), "host");
    const built = spawnSync("g++", ["-std=c++17", "-Wall", ...(opts.flags ?? []), source, "-I", FIRMWARE_DIR, ...(needsJson ? ["-I", ARDUINOJSON] : []), "-o", out], { encoding: "utf8" });
    if (built.status !== 0) throw new Error(`${source} did not compile:\n${built.stderr}`);
    return (exe = out);
  };
  return {
    source,
    available,
    reason,
    run: (...args) => {
      const r = spawnSync(build(), args, { encoding: "utf8" });
      return { stdout: (r.stdout ?? "").trim(), stderr: r.stderr ?? "", status: r.status };
    },
    file: (bytes, name = "in.bin") => {
      const path = join(mkdtempSync(join(tmpdir(), "poiara-in-")), name);
      writeFileSync(path, bytes);
      return path;
    },
  };
}

/** True when a missing toolchain must fail the run instead of skipping. */
export const requireHost = () => process.env.POIARA_REQUIRE_HOST === "1";

/**
 * A describe block for host tests. Runs when the toolchain is here. Otherwise: skipped with the reason printed, or,
 * with POIARA_REQUIRE_HOST=1, one failing test that says what is missing.
 */
export function describeHost(host: HostCpp, name: string, fn: () => void): void {
  if (host.available) {
    describe(name, fn);
    return;
  }
  if (requireHost()) {
    describe(name, () => {
      it("needs the host C++ toolchain (POIARA_REQUIRE_HOST=1)", () => {
        expect.fail(`${host.source} cannot run: ${host.reason}.`);
      });
    });
    return;
  }
  // Straight to stderr: the test runner hides console output from files that are still being collected.
  process.stderr.write(`[host C++] skipped "${name}": ${host.reason}. Set POIARA_REQUIRE_HOST=1 to make this a failure.\n`);
  describe.skip(`${name} (skipped: ${host.reason})`, fn);
}
