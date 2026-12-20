# Poiara Deployment (Cloudflare + Universal Firmware) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Put Poiara on Cloudflare's free plan as static pages plus one Worker. Replace per-design compiling with one prebuilt universal ESP32-S3 firmware and a 4 KB settings image written at install time.

**Architecture:**
- **Pages:** the Next app ships as a static export (`out/`).
- **One Worker** serves those files and two routes:
  - `/api/map`: Claude, with the rules fallback.
  - `/api/waitlist`: D1.
- **Firmware:** CI builds one universal firmware with arduino-cli (bootloader, partition table and app images, plus a manifest). The browser builds the settings image from the project and installs all four images over Web Serial. It never touches `nvs`.

**Tech Stack:**
- Next.js 16 static export, React 19, TypeScript strict, zod 4.
- Cloudflare Workers + D1 + static assets, managed with wrangler.
- `@anthropic-ai/sdk` on Workers.
- Arduino-ESP32 core 4.0.0 (FQBN `esp32:esp32:esp32s3`), plus ArduinoJson.
- esptool-js, vitest, Playwright, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-19-poiara-deploy-design.md`

## Global Constraints

**Secrets**
- No secret in the repo or in browser code.
- `ANTHROPIC_API_KEY` is a Worker secret. `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` are GitHub secrets. The owner creates all three.
- Logs never contain the email, the prompt text or the key.

**Claude**
- Model `claude-opus-5-5`, effort low, structured output, and `fallbacks: "default"` with beta `server-side-fallback-2026-07-01`. This is unchanged from `src/ai/mapPrompt.ts`.

**Worker routes**
- `/api/map` caps the prompt at 2,000 characters.
- Rate limits are per IP: map 20 per 10 minutes, waitlist 5 per hour.
- An over-limit map request returns the rules result (200, `source: "rules"`).
- Requests must be `application/json`, or the Worker returns 415.
- An `Origin` header, when present, must equal the site's own origin, or the Worker returns 403.
- Waitlist bodies are capped at 4096 bytes.

**D1**
- `waitlist(email TEXT PRIMARY KEY, has_printer INTEGER NOT NULL, kit TEXT NOT NULL, sentence TEXT, price TEXT, consent_at TEXT NOT NULL, updated_at TEXT NOT NULL)`.
- Upsert by lowercased email with `INSERT … ON CONFLICT(email) DO UPDATE`.

**Settings image**
- Exactly 4096 bytes:
  - Bytes 0–3: ASCII `PSET`.
  - Byte 4: version `1`.
  - Bytes 5–6: JSON length, little-endian.
  - Bytes 7–10: CRC32 (IEEE) of the JSON.
  - Then the JSON.
  - `0xFF` padding to the end.
- JSON v1 has six keys:
  - `features: FeatureId[]`
  - `pins: {sda, scl, buzzer, button, servo}`, where −1 means unused
  - `tz` (POSIX string, default `UTC0`)
  - `name` (24 characters or fewer)
  - `nod: {min: 70, max: 110, every: 0}`
  - `blink: 5`

**Partitions (8 MB)**
- `nvs` at 0x9000 (0x5000).
- `otadata` at 0xE000 (0x2000).
- `app0` at 0x10000 (0x300000).
- `poiara` (data, subtype 0x40) at **0x310000** (0x1000).
- `spiffs` at 0x311000 (0x4EF000).

**Image offsets (ESP32-S3)**
- Bootloader 0x0, partition table 0x8000, app 0x10000, settings 0x310000.
- Install never writes inside `nvs` or `otadata`.

**Manifest**
- `public/firmware/manifest.json` has the shape `{version, coreVersion, builtAt, images: [{name, file, offset, sha256}], settingsOffset, sourceFiles: string[]}`.
- `version` is the short git SHA.
- Images go in `public/firmware/<version>/`, which is git-ignored.

**Copy**
- The Install step says: "This replaces settings changed on the bot."
- The Code step shows "Your bot's settings", a plain summary line (for example "Features: clock, face, nod · Display on GPIO8/9 · Servo on GPIO6"), a link to `https://github.com/pvs156/Poiara/tree/main/firmware/poiara`, and the status "Ready to install" when the manifest loads.

**Limits and repo hygiene**
- Fail CI if any file under `out/` is over 24 MiB.
- No `Co-Authored-By` or "Generated with" lines in commits, and no personal or client names anywhere in the repo.

## Review Focus

1. **A bot with an empty, older-version or truncated settings partition.** The firmware must fall back to defaults and show "Not set up yet: install again from Poiara". Pinned by the host parser test in Task 2.
2. **An image's sha256 doesn't match the manifest** (for example a stale cache during a deploy). Install must refuse before writing anything and say "The firmware files changed while downloading. Reload the page and try again." Pinned in Task 4.
3. **A design with no display, or with no parts at all.** The settings must still encode, with pins −1 and features `[]`, and stay within 4096 bytes. Pinned in Task 1.
4. **The map route when the key is missing, Claude throws, or the rate limit is hit.** It must always return 200 with a rules result. Pinned in Task 6.
5. **The same email twice in different case, or D1 throws.** Duplicates must produce one row; a D1 failure must return 500 JSON `{error:"unavailable"}` and log nothing personal. Pinned in Task 6.

---

### Task 1: Settings image and partition table helpers

**Files:**
- Create: `src/firmware/settings.ts`, `src/firmware/partitions.ts`
- Test: `tests/firmware/settings.test.ts`, `tests/firmware/partitions.test.ts`

**Interfaces:**
- Produces:
  - `SETTINGS_SIZE = 4096`, `SETTINGS_OFFSET = 0x310000`, `NVS_RANGE = { start: 0x9000, end: 0x10000 }` (covers nvs and otadata, end-exclusive).
  - `type BotSettings = { features: FeatureId[]; pins: { sda: number; scl: number; buzzer: number; button: number; servo: number }; tz: string; name: string; nod: { min: number; max: number; every: number }; blink: number }`.
  - `settingsFor(project: ProjectDoc, opts?: { timeZone?: string }): BotSettings`.
  - `encodeSettings(s: BotSettings): Uint8Array`.
  - `decodeSettings(bytes: Uint8Array): BotSettings | null`.
  - `crc32(bytes: Uint8Array): number`.
  - `posixTz(iana?: string): string` (moved from `generate.ts`, unchanged).
  - `settingsSummary(s: BotSettings): string`.
  - `type PartitionEntry = { name: string; type: number; subtype: number; offset: number; size: number }`.
  - `parsePartitionTable(bin: Uint8Array): PartitionEntry[]` (32-byte entries, magic `0x50AA` little-endian, stops at the MD5 entry `0xEBEB` or at `0xFF`).

- [ ] **Step 1: Write the failing tests**

```ts
// tests/firmware/settings.test.ts
it("encodes exactly 4096 bytes with header, CRC and 0xFF padding", () => {
  const s = settingsFor(project(["clock", "face", "nod"]), { timeZone: "Europe/London" });
  const b = encodeSettings(s);
  expect(b.length).toBe(4096);
  expect(new TextDecoder().decode(b.slice(0, 4))).toBe("PSET");
  expect(b[4]).toBe(1);
  const len = b[5] | (b[6] << 8);
  const json = b.slice(11, 11 + len);
  expect(new DataView(b.buffer).getUint32(7, true)).toBe(crc32(json));
  expect([...b.slice(11 + len)].every((x) => x === 0xff)).toBe(true);
  expect(decodeSettings(b)).toEqual(s);
});
it("uses the design's pins and the bot's time zone", () => {
  const s = settingsFor(project(["clock", "face", "nod"]), { timeZone: "Europe/London" });
  expect(s.tz).toBe("GMT0BST,M3.5.0/1,M10.5.0");
  expect(s.pins.servo).toBeGreaterThan(0);
  expect(s.nod).toEqual({ min: 70, max: 110, every: 0 });
  expect(s.blink).toBe(5);
});
it("encodes a design with no parts: pins -1, no features", () => {
  const p = newProject("nothing");
  const s = settingsFor(p);
  expect(s.features).toEqual([]);
  expect(Object.values(s.pins).every((v) => v === -1)).toBe(true);
  expect(decodeSettings(encodeSettings(s))).toEqual(s);
});
it("rejects a corrupt image", () => {
  const b = encodeSettings(settingsFor(project(["clock"])));
  b[20] ^= 0xff;
  expect(decodeSettings(b)).toBeNull();
  expect(decodeSettings(new Uint8Array(4096).fill(0xff))).toBeNull();
});
it("trims the name to 24 characters", () => {
  expect(settingsFor(project(["clock"], "x".repeat(60))).name.length).toBeLessThanOrEqual(24);
});
it("summarises in plain words", () => {
  expect(settingsSummary(settingsFor(project(["clock", "face", "nod"])))).toMatch(/^Features: clock, face, nod · Display on GPIO\d+\/\d+ · Servo on GPIO\d+$/);
});
// tests/firmware/partitions.test.ts: build a table with a helper writing 32-byte entries (magic AA 50) and assert parsePartitionTable returns the five rows above, poiara at 0x310000 size 0x1000.
```

Use the `project(features, prompt?)` helper pattern from `tests/firmware/compile.test.ts` (`newProject`, `selectParts`, `assignPins`).

- [ ] **Step 2: Run** `npx vitest run tests/firmware/settings.test.ts tests/firmware/partitions.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement both modules.**
  - `features` is the enabled feature ids in catalog order.
  - `name` is the prompt trimmed to 24 characters, or "Poiara" if the prompt is empty.
  - Pins come from `project.pins`: SDA/SCL from `oled-1.3-sh1106`, `+` from the buzzer, `A` from the button, `Signal` from the servo.
  - CRC32 is table-based IEEE.
- [ ] **Step 4: Run the same command.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(firmware): settings image and partition table helpers`.

### Task 2: The universal sketch

**Files:**
- Create: `firmware/poiara/poiara.ino`, `firmware/poiara/settings.h`, `firmware/poiara/settings_core.h`, `firmware/poiara/mod_{display,wifi,clock,face,buzzer,nod,reminders,button,web}.h`, `firmware/poiara/partitions.csv`
- Create: `tests/firmware/universal.test.ts`, `tests/firmware/host/settings_host.cpp`
- Delete: `src/firmware/modules.ts`, `src/firmware/generate.ts` (and `tests/firmware/generate.test.ts`). Rewrite `tests/firmware/compile.test.ts` as described below.

**Interfaces:**
- Consumes: the settings format and offsets from Task 1 (the firmware's C++ constants must equal `SETTINGS_OFFSET` and the header layout).
- Produces: the sketch folder `firmware/poiara/`, which Tasks 3 and 8 read.

**Behaviour:**
- **Module sources** are moved from `src/firmware/modules.ts` into the `.h` files.
- **Feature switches:**
  - Replace every `#if HAS_X` with a runtime `if (S.has(Feature::X))`.
  - Replace every `PIN_X` with `S.pins.x`.
  - Replace `POIARA_TZ` with `S.tz`.
- **`settings_core.h`** is plain C++ with no Arduino includes, so the host can compile it. It holds:
  - `struct Settings` with the JSON v1 fields;
  - `bool parseSettingsHeader(const uint8_t* b, size_t n, uint16_t* len)`, which checks magic, version 1, `len <= 4096-11` and the CRC;
  - `Settings defaults()`: display only, SDA 8, SCL 9, everything else −1, tz `UTC0`, name `Poiara`, nod 70/110/0, blink 5.
- **`settings.h`** reads the `poiara` partition with `esp_partition_find_first(ESP_PARTITION_TYPE_DATA, (esp_partition_subtype_t)0x40, "poiara")`, then:
  - parses the JSON with ArduinoJson;
  - on any failure uses `defaults()` and sets `S.unset = true`; the display then shows "Not set up yet: install again from Poiara";
  - `saveSettings()` rewrites the partition (erase the sector, then write) with a new CRC.
- **`mod_web.h`** runs whenever Wi-Fi is connected:
  - The **Settings** section edits tz, nod min/max/every, blink and name.
  - The **Reminders** section moves here from `mod_reminders.h`, which keeps only the reminder logic. It renders only when `S.has(Feature::Reminders)`.
- **`setup()`** calls each module's setup only when its feature is on (display whenever `S.pins.sda >= 0`), in the old `SETUP_ORDER`. Then `setup_web()` runs after Wi-Fi.

- [ ] **Step 1: Write the failing tests** (`tests/firmware/universal.test.ts`):

```ts
it("has no compile-time feature flags or pin defines", () => {
  for (const f of readdirSync("firmware/poiara").filter((n) => n.endsWith(".h") || n.endsWith(".ino")))
    expect(readFileSync(`firmware/poiara/${f}`, "utf8")).not.toMatch(/#if HAS_|#define PIN_|POIARA_TZ/);
});
it("puts the settings partition where the browser writes it", () => {
  const csv = readFileSync("firmware/poiara/partitions.csv", "utf8");
  expect(csv).toMatch(/^poiara,\s*data,\s*0x40,\s*0x310000,\s*0x1000/m);
  expect(csv).toMatch(/^nvs,\s*data,\s*nvs,\s*0x9000,\s*0x5000/m);
});
it.skipIf(!hasGpp)("the C++ parser accepts what encodeSettings writes and rejects corrupt, empty, short and wrong-version images", () => {
  // write 5 fixtures to a temp dir: good, crc-flipped, all-0xFF, len=5000, version=2
  // g++ -std=c++17 tests/firmware/host/settings_host.cpp -I firmware/poiara -o <tmp>/host ; run <tmp>/host <file> for each
  // expect stdout: "ok features=3" for good; "defaults" for the other four
});
```

  Then rewrite `tests/firmware/compile.test.ts`: `it.skipIf(!hasCli)("the universal sketch compiles once", …)` runs `arduino-cli compile --fqbn esp32:esp32:esp32s3:FlashSize=8M,PartitionScheme=custom firmware/poiara` with a 600 s timeout and expects exit code 0.

- [ ] **Step 2: Run** `npx vitest run tests/firmware`. Expected: FAIL, because the folder is missing.
- [ ] **Step 3: Write the sketch, the CSV and the host harness.** `settings_host.cpp` reads the file and prints `ok features=<n>` or `defaults`. Add `ArduinoJson` to `scripts/setup-toolchain.sh`, and pin versions: `esp32:esp32@4.0.0`, plus the U8g2, ESP32Servo, WiFiManager and ArduinoJson versions current on the day.
- [ ] **Step 4: Run** `npx vitest run tests/firmware`. Expected: PASS. The compile test passes where arduino-cli exists and is skipped elsewhere; the host test passes where g++ exists.
- [ ] **Step 5: Commit** `feat(firmware): universal sketch with runtime settings`.

### Task 3: Firmware build script and manifest

**Files:**
- Create: `scripts/build-firmware.ts`, `src/firmware/manifest.ts`
- Test: `tests/firmware/manifest.test.ts`
- Modify: `package.json` (add the script `"firmware:build": "tsx scripts/build-firmware.ts"`), `.gitignore` (add `/public/firmware/`)

**Interfaces:**
- Consumes: `parsePartitionTable`, `SETTINGS_OFFSET`, `NVS_RANGE` (Task 1).
- Produces:
  - `type FirmwareImage = { name: "bootloader" | "partitions" | "app"; file: string; offset: number; sha256: string }`
  - `type FirmwareManifest = { version: string; coreVersion: string; builtAt: string; images: FirmwareImage[]; settingsOffset: number; sourceFiles: string[] }`
  - `makeManifest(input: { version: string; coreVersion: string; builtAt: string; images: { name: FirmwareImage["name"]; bytes: Uint8Array; offset: number }[]; partitionTable: Uint8Array; sourceFiles: string[] }): Promise<FirmwareManifest>`. It throws if:
    - the table has no `poiara` entry at `SETTINGS_OFFSET`;
    - any image overlaps `NVS_RANGE`;
    - the app is over 0x300000 bytes.
  - `FirmwareManifestSchema` (zod), used by Task 4.

- [ ] **Step 1: Write the failing test.**
  - A happy path gives three images with hex sha256 values (64 characters) and `settingsOffset === 0x310000`.
  - A table without `poiara` throws `/settings partition/`.
  - An app image at offset 0x9000 throws `/nvs/`.
  - A 0x300001-byte app throws `/too big/`.
- [ ] **Step 2: Run** `npx vitest run tests/firmware/manifest.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement `makeManifest`** (sha256 via `crypto.subtle.digest`). Then write the build script:
  - run `arduino-cli compile --fqbn esp32:esp32:esp32s3:FlashSize=8M,PartitionScheme=custom --output-dir .firmware-build firmware/poiara`;
  - read `poiara.ino.bootloader.bin`, `poiara.ino.partitions.bin` and `poiara.ino.bin`;
  - get `version` from `git rev-parse --short HEAD`;
  - get `coreVersion` from `arduino-cli core list --format json`;
  - write the images to `public/firmware/<version>/`;
  - copy the `firmware/poiara/*` sources to `public/firmware/<version>/source/`;
  - write `public/firmware/manifest.json` with `file` paths relative to `/firmware/`.
- [ ] **Step 4: Run** `npx vitest run tests/firmware/manifest.test.ts`. Expected: PASS. Then, if arduino-cli is installed, run `npm run firmware:build`. Expected: `public/firmware/manifest.json` lists three images.
- [ ] **Step 5: Commit** `feat(firmware): build script writes images and manifest`.

### Task 4: Installer

**Files:**
- Modify: `src/flash/flasher.ts`
- Create: `src/firmware/install.ts`
- Test: `tests/flash/flasher.test.ts` (rewrite), `tests/firmware/install.test.ts`

**Interfaces:**
- Consumes: `FirmwareManifestSchema`, `FirmwareManifest` (Task 3), `encodeSettings`, `settingsFor`, `NVS_RANGE` (Task 1).
- Produces:
  - `flash(images: { data: Uint8Array; address: number }[], onProgress: (pct: number) => void, deps?: Deps): Promise<void>` (replaces the single-bin signature). Progress is over the total bytes.
  - `loadManifest(fetchFn?: typeof fetch): Promise<FirmwareManifest | null>`. Returns null on any failure.
  - `fetchImages(m: FirmwareManifest, fetchFn?): Promise<{ data: Uint8Array; address: number; name: string }[]>`. Verifies each sha256 and throws `FlashError("…", "The firmware files changed while downloading. Reload the page and try again.")` on mismatch.
  - `installFirmware(project: ProjectDoc, onProgress, opts?: { fetchFn?; deps?: Deps; timeZone?: string }): Promise<void>`. It loads the manifest, fetches the images, appends `{ data: encodeSettings(settingsFor(project, {timeZone})), address: m.settingsOffset }`, asserts that no image overlaps `NVS_RANGE`, then calls `flash`.
  - A test seam: when `globalThis.__poiaraTestLoader` (a `LoaderLike` factory) is set, `defaultDeps` uses it and a fake port. This is for e2e only and is documented in a comment.

- [ ] **Step 1: Write the failing tests.**
  - `flash` passes all four `fileArray` entries at their addresses.
  - `installFirmware` writes exactly the offsets 0x0, 0x8000, 0x10000 and 0x310000.
  - The settings image decodes to the project's settings.
  - A tampered image (one byte flipped) rejects with the reload hint, and `writeFlash` is never called.
  - A manifest whose app offset is 0xA000 rejects before connecting.
  - `loadManifest` returns null on a 404 or bad JSON.
- [ ] **Step 2: Run** `npx vitest run tests/flash tests/firmware/install.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the same command.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(flash): install universal firmware plus settings, never touching nvs`.

### Task 5: App without the compiler

**Files:**
- Modify: `src/ui/steps/Code.tsx`, `src/ui/guide/GuidePlayer.tsx`, `src/ui/steps/Export.tsx`, `src/export/buildPack.ts`, `src/ui/state.ts` (remove `firmwareBin`), `src/ui/Studio.tsx` (remove `reconcileFirmwareOnLoad`), `src/model/project.ts` (keep the `firmware.status` enum; `files` becomes optional, default `{}`)
- Delete: `src/firmware/compileClient.ts`, `src/app/api/compile/route.ts`, `tests/firmware/compileClient.test.ts`
- Create: `src/firmware/useFirmware.ts`
- Test: `tests/export/buildPack.test.ts`, `tests/e2e/flow.spec.ts`, `tests/e2e/guide.spec.ts`, `tests/e2e/acceptance.spec.ts`

**Interfaces:**
- Consumes: `loadManifest`, `fetchImages`, `installFirmware` (Task 4); `settingsFor`, `encodeSettings`, `settingsSummary` (Task 1).
- Produces:
  - `useFirmware(): { manifest: FirmwareManifest | null; state: "loading" | "ready" | "missing" }`. It loads once per page and sets `project.firmware.status` to `"ok"` when the manifest and images verify, `"not-compiled"` otherwise.
  - `buildPack(p, pieces, firmware: { images: { name: string; data: Uint8Array; address: number }[]; source: Record<string, string> } | null, stills)`.

**Behaviour:**
- **Code step:**
  - The h1 stays "Code".
  - The lede becomes "Every Poiara bot runs the same tested firmware. Your design only changes its settings."
  - The badge reads "Ready to install" or "Firmware not available right now".
  - `<h2>Your bot's settings</h2>` is followed by the summary line and the JSON in a `<pre>`.
  - A link "See the firmware source" points to the GitHub tree URL.
  - There is no Compile button.
- **Guide install:**
  - It calls `installFirmware`.
  - The panel shows "This replaces settings changed on the bot." above the button.
  - "Download firmware" downloads the build pack's firmware folder as `poiara-firmware.zip` (images, settings and `FLASH.txt`).
- **Build pack:**
  - It adds `firmware/bootloader.bin`, `firmware/partitions.bin`, `firmware/app.bin`, `firmware/poiara-settings.bin` and `firmware/FLASH.txt`, plus `firmware/source/<file>` for each source file.
  - When `firmware` is null, it writes `firmware/NOT-AVAILABLE.txt`: "The firmware couldn't be downloaded when this pack was made. Open Poiara and download the pack again."
  - `FLASH.txt` contains exactly one command: `esptool.py --chip esp32s3 write_flash 0x0 bootloader.bin 0x8000 partitions.bin 0x10000 app.bin 0x310000 poiara-settings.bin`. A note says it keeps Wi-Fi and reminders.

- [ ] **Step 1: Write the failing tests.**
  - **Unit (`buildPack.test.ts`):**
    - The zip lists all five firmware files and a source file.
    - `FLASH.txt` contains the exact command line.
    - The null-firmware case writes `NOT-AVAILABLE.txt`.
  - **e2e:**
    - In `flow.spec.ts`, the Code step shows "Your bot's settings" and the summary regex, and has no button named "Compile".
    - In `guide.spec.ts`, with `window.__poiaraTestLoader` recording calls, clicking "Install on my bot" records addresses `[0x0, 0x8000, 0x10000, 0x310000]`, and the panel shows "This replaces settings changed on the bot."
    - In `acceptance.spec.ts`, the pack contains `firmware/app.bin` and `firmware/FLASH.txt`. The `hasCli` branching goes; firmware comes from the manifest, so the test runs after `npm run firmware:build` or is skipped when `public/firmware/manifest.json` is absent.
- [ ] **Step 2: Run** `npx vitest run tests/export && npx playwright test flow guide`. Expected: FAIL.
- [ ] **Step 3: Implement.** `useFirmware` stores the manifest in a module-level promise, so the Code step, the guide and Export share one fetch.
- [ ] **Step 4: Run the same commands.** Expected: PASS. Also run `npx tsc --noEmit -p .`; expect no errors and no remaining imports of `generate`, `modules` or `compileClient` (check with `grep -rn`).
- [ ] **Step 5: Commit** `feat(app): install the universal firmware; settings replace compiling`.

### Task 6: The Worker

**Files:**
- Create: `worker/wrangler.jsonc`, `worker/src/index.ts`, `worker/src/guard.ts`, `worker/src/rate.ts`, `worker/src/map.ts`, `worker/src/waitlist.ts`, `worker/migrations/0001_waitlist.sql`, `worker/migrations/0002_rate.sql`, `worker/tsconfig.json`
- Create: `src/landing/waitlistSchema.ts` (move `WaitlistSchema` and its types here from `src/landing/waitlist.ts`, so the Worker bundle has no `node:fs`)
- Test: `tests/worker/d1fake.ts`, `tests/worker/worker.test.ts`
- Modify: `package.json` (devDependencies `wrangler`, `@cloudflare/workers-types`; scripts `"worker:dev": "mkdir -p out && wrangler dev -c worker/wrangler.jsonc --port 8787"` and `"worker:migrate:local": "wrangler d1 migrations apply poiara --local -c worker/wrangler.jsonc"`), `vitest.config.ts` (include `tests/worker`)

**Interfaces:**
- Consumes: `mapWithClaude`, `mapPromptRules`, `MessagesLike` from `src/ai/mapPrompt.ts`; `WaitlistSchema` from `src/landing/waitlistSchema.ts`.
- Produces:
  - `type Env = { ASSETS: Fetcher; DB: D1Database; ANTHROPIC_API_KEY?: string }`
  - `export default { fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> }`
  - `guardJson(req, maxBytes): Promise<{ ok: true; body: unknown } | { ok: false; response: Response }>`. It checks content-type → 415, `Origin` present and unequal to `new URL(req.url).origin` → 403, size → 413, and bad JSON → 400.
  - `allow(db: D1Database, key: string, limit: number, windowSec: number, now?: number): Promise<boolean>`
  - `handleMap(req, env, deps?: { messages?: MessagesLike; now?: number })`
  - `handleWaitlist(req, env, now?)`

**Config and storage:**
- `wrangler.jsonc`:
  - `name: "poiara"`, `main: "src/index.ts"`, `compatibility_date: "2026-12-01"`, `compatibility_flags: ["nodejs_compat"]`.
  - `assets: { directory: "../out", binding: "ASSETS", html_handling: "auto-trailing-slash", not_found_handling: "404-page", run_worker_first: ["/api/*"] }`.
  - `d1_databases: [{ binding: "DB", database_name: "poiara", database_id: "REPLACE_AFTER_wrangler_d1_create", migrations_dir: "migrations" }]`.
- **Rate limiting** uses a D1 table, `rate(key TEXT PRIMARY KEY, window INTEGER NOT NULL, count INTEGER NOT NULL)`, keyed `map:<ip>` / `waitlist:<ip>` with fixed windows. The IP comes from `CF-Connecting-IP`.
- `tests/worker/d1fake.ts` wraps `node:sqlite` `DatabaseSync` in `prepare(sql).bind(...).run()/first()/all()` and applies the migration files.

- [ ] **Step 1: Write the failing tests** (`tests/worker/worker.test.ts`), one per line:
  - `text/plain` → 415; a foreign `Origin` → 403; no `Origin` (curl) → accepted.
  - Map with no key → 200 with `source: "rules"`. A fake `messages` that throws → 200 rules. A fake returning a valid structured result → `source: "claude"`. The prompt passed to the fake is at most 2000 characters.
  - The 21st map request from one IP within 10 minutes → 200 rules, and the fake is not called. The next window allows it again.
  - Waitlist valid → 200 and one row. The same email in different case → still one row, with updated fields. The honeypot `website` set → 200 and no row. The 6th post in an hour → 429 `{error:"slow down"}`. A body over 4096 bytes → 413. A DB that throws → 500 `{error:"unavailable"}`, and the `console` spy saw no email.
  - Any other path → `env.ASSETS.fetch` is called.
- [ ] **Step 2: Run** `npx vitest run tests/worker`. Expected: FAIL.
- [ ] **Step 3: Implement.** `handleMap` builds `new Anthropic({ apiKey: env.ANTHROPIC_API_KEY }).beta.messages` only when the key is set.
- [ ] **Step 4: Run** `npx vitest run tests/worker`. Expected: PASS. Then run `npx wrangler deploy --dry-run -c worker/wrangler.jsonc --outdir .wrangler-dry`; expect the bundle to build.
- [ ] **Step 5: Commit** `feat(worker): map and waitlist routes on Cloudflare with D1`.

### Task 7: Static export and local development

**Files:**
- Modify: `next.config.ts`, `playwright.config.ts`, `package.json`, `tests/e2e/landing.spec.ts` (waitlist storage checks)
- Delete: `src/app/api/map/route.ts`, `src/app/api/waitlist/route.ts`, `src/server/localGuard.ts`, the file-store parts of `src/landing/waitlist.ts` (`upsertWaitlist`, `DEFAULT_WAITLIST_FILE`) and their tests in `tests/landing/waitlist.test.ts` (the schema tests stay, pointed at `waitlistSchema.ts`)

**Interfaces:**
- Consumes: the Worker (Task 6), via `npm run worker:dev` on port 8787.

**Changes:**
- **`next.config.ts`:**
  - `output: "export"` and `images: { unoptimized: true }` when `NODE_ENV === "production"`.
  - In development only, `rewrites()` maps `/api/:path*` to `http://127.0.0.1:8787/api/:path*`.
  - Keep `devIndicators: false`.
  - If `next build` rejects `cacheComponents` or `partialPrefetching` with `output: "export"`, remove them, and record a ruling.
- **`playwright.config.ts`:**
  - By default, `webServer` is an array: `npm run worker:dev` (port 8787), then `npx next dev -H 127.0.0.1 -p 3123`.
  - With `E2E_STATIC=1`, it's a single server, `npx wrangler dev -c worker/wrangler.jsonc --port 3123`, which serves `out/`.
  - `baseURL` stays `http://localhost:3123`.
- **Waitlist tests** read rows with `npx wrangler d1 execute poiara --local -c worker/wrangler.jsonc --json --command "SELECT count(*) AS n FROM waitlist WHERE email = '<email>'"`, instead of `data/waitlist.jsonl`.

- [ ] **Step 1: Write the failing tests.**
  - `tests/build/static.test.ts` is `it.skipIf(!process.env.STATIC_BUILD_TEST)` and runs `npm run build`, then asserts:
    - `out/index.html` and `out/make.html` exist;
    - no `out/api` folder exists;
    - `out/index.html` contains "Print something".
  - Add to `tests/e2e/flow.spec.ts`: `request.post("/api/map", { data: { prompt: "a clock that nods" } })` returns 200 JSON whose `features` includes `"clock"`. This proves the route is served by the Worker, not the browser's rules fallback.
- [ ] **Step 2: Run** `STATIC_BUILD_TEST=1 npx vitest run tests/build`. Expected: FAIL, because `out/` has no export.
- [ ] **Step 3: Implement** the config and deletions above. Run `npm run worker:migrate:local` once before the e2e suite (add it to the webServer command: `npm run worker:migrate:local && npm run worker:dev`).
- [ ] **Step 4: Run** `STATIC_BUILD_TEST=1 npx vitest run tests/build`. Expected: PASS. Then run `npx playwright test landing flow`. Expected: PASS, with the waitlist rows read from D1. Then run `npm run build && E2E_STATIC=1 npx playwright test landing`. Expected: PASS against static files.
- [ ] **Step 5: Commit** `feat: static export; API served by the Worker in dev and prod`.

### Task 8: Landing code panel from the universal sketch

**Files:**
- Modify: `src/landing/buildLandingMesh.ts`, `public/landing/*.json` (regenerated), `tests/landing/meshes.test.ts`

**Interfaces:**
- Consumes: `firmware/poiara/poiara.ino` and `firmware/poiara/mod_nod.h` (Task 2).

**Behaviour:** `LandingMesh.firmware` becomes the contents of `poiara.ino` followed by `mod_nod.h`, read with `readFileSync` (node-only script). The drift hash covers that text.

- [ ] **Step 1: Update the test.** The firmware text contains `S.has(` and not `#if HAS_`, and the drift hash matches a fresh build.
- [ ] **Step 2: Run** `npx vitest run tests/landing/meshes.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement**, then run `npm run landing:meshes`.
- [ ] **Step 4: Run** `npx vitest run tests/landing`. Expected: PASS. The "Code shows the bot's real firmware" e2e test changes its expected text from `void setup` to `void setup()`, which is present in `poiara.ino`.
- [ ] **Step 5: Commit** `feat(landing): code panel shows the universal firmware`.

### Task 9: CI/CD, asset size check, owner steps

**Files:**
- Create: `.github/workflows/deploy.yml`, `scripts/check-asset-sizes.ts`, `DEPLOY.md`
- Test: `tests/build/assetSizes.test.ts`

**Interfaces:**
- Produces: `oversized(dir: string, limitBytes: number): { file: string; bytes: number }[]` (recursive) and the CLI `tsx scripts/check-asset-sizes.ts out 25165824`, which exits 1 and lists the offenders.

**Workflow** (on push to `main`, plus `workflow_dispatch`):
- **`test`:** `npm ci`, `npm test`.
- **`firmware`:**
  - cache `~/.arduino15` and `~/Arduino/libraries`, keyed by the hash of `scripts/setup-toolchain.sh`;
  - run `bash scripts/setup-toolchain.sh`, then `npm run firmware:build`;
  - upload `public/firmware` as the artifact `firmware`.
- **`site`** (needs firmware):
  - download the artifact into `public/firmware`;
  - `npm run build`, then `tsx scripts/check-asset-sizes.ts out 25165824`;
  - upload `out` as the artifact `site`.
- **`e2e`** (needs site):
  - download `site` into `out`;
  - `npx playwright install --with-deps chromium`;
  - `npm run worker:migrate:local`;
  - `E2E_STATIC=1 npx playwright test`.
- **`deploy`** (needs e2e, on main only):
  - a first step checks `secrets.CLOUDFLARE_API_TOKEN` and `secrets.CLOUDFLARE_ACCOUNT_ID`, prints "Cloudflare secrets not set: skipping deploy. See DEPLOY.md." as a `::notice::`, and sets an output `skip=true` when either is empty;
  - otherwise download `site` into `out`, run `npx wrangler d1 migrations apply poiara --remote -c worker/wrangler.jsonc`, then `npx wrangler deploy -c worker/wrangler.jsonc`.

**`DEPLOY.md`:** the five owner steps from spec §5.7, verbatim, plus:
- run `npx wrangler d1 create poiara` and paste the id into `worker/wrangler.jsonc`;
- the site appears at `https://poiara.<your-subdomain>.workers.dev`.

- [ ] **Step 1: Write the failing test.**
  - A temp dir with a 10-byte file and a 30-byte file, with a limit of 20 → one offender.
  - The repo's own `public/replicad_single.wasm` is under 25165824 bytes.
- [ ] **Step 2: Run** `npx vitest run tests/build/assetSizes.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the script, the workflow and `DEPLOY.md`. Validate the workflow with `npx --yes action-validator .github/workflows/deploy.yml` if it's available; otherwise parse it with a YAML loader in a one-off node command.
- [ ] **Step 4: Run** `npx vitest run tests/build/assetSizes.test.ts && npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `ci: build firmware and site, test, deploy to Cloudflare when secrets exist`.

---

**Not in this plan (owner, by hand):**
- Creating the Cloudflare account, token and D1 database.
- Setting the GitHub and Worker secrets and the Anthropic spend limit.
- Flashing a real ESP32-S3 with two different settings images to prove that different features run.
