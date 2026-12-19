# Poiara deployment: Design

*Date: 2026-12-19. Status: draft for approval.*

## 1. Intent and why

Poiara runs only on the owner's Mac today. This design puts it on the public internet, on Cloudflare's free plan, so anyone can:
- land on the page,
- design a bot,
- download the kit,
- install the software on their bot from the browser,
- and join the kit waitlist.

Running cost stays near zero. The only server-side bill is Claude usage, which is cents per sentence.

**Two decisions the owner made:**
- **Host on Cloudflare.**
- **Replace per-design compiling with one universal firmware plus a per-user settings file.** Every bot runs the same prebuilt firmware. What makes each bot different (features, pins, behaviour settings) is a small settings file written next to it at install time and editable later on the bot. No compile server exists in production.

## 2. Goals, non-goals, anti-goals

**Goals**
- **Public site:** the landing page at `/` and the design tool at `/make`, served from Cloudflare.
- **One Worker** handles `/api/map` (sentence → features, via Claude) and `/api/waitlist` (kit waitlist, stored in Cloudflare D1).
- **Universal firmware:** one ESP32-S3 build containing every catalog module, configured at runtime from a settings partition.
  - The browser installs the prebuilt firmware plus a generated settings file over Web Serial.
  - The build pack contains both files, plus the source.
- **CI/CD:** GitHub Actions on every push to `main`. It runs the tests, builds the firmware, builds the site and deploys to Cloudflare.
- **Local dev:** keeps working with one command, `npm run dev` for the app, and `wrangler dev` when testing the Worker and D1.

**Non-goals**
- Accounts, saved projects in the cloud, payments or kit orders.
- Compiling custom code in the cloud. Kept as a possible later premium tier on Cloudflare Containers ($5/month); not built now.
- A custom domain. The site launches on a free `*.workers.dev` address. The owner can add a domain later in the Cloudflare dashboard.
- Analytics.

**Anti-goals**
- Any secret (Claude key, Cloudflare token) in the repo or in browser code.
- A public endpoint anyone can use to run up the Claude bill without limit.
- Firmware that behaves differently from what the design tool showed. The settings file must fully determine which features run and on which pins.
- A bot that bricks or boot-loops when its settings partition is empty or corrupt. It must fall back to safe defaults and show a message.
- Breaking the local app for development.

## 3. Constraints

**Cloudflare free plan:**
- Workers: 100,000 requests a day and 10 ms CPU per request. Waiting on Claude doesn't count as CPU.
- Static assets served by the Worker are free.
- D1 has a free tier.

**The Next.js app (16, App Router, `cacheComponents`):**
- It has to ship as **static files**. Both pages are client-rendered, so a static export is expected to work.
- Route handlers can't exist in a static export, so the three API routes move out of `src/app/api` into the Worker.
- Running Next.js itself on Workers (OpenNext or vinext) is not used: its Next 16 support is still maturing.

**Firmware:**
- Arduino-ESP32 core (pinned version, currently 4.0.0), board ESP32-S3 with 8 MB flash.
- Libraries pinned: U8g2, ESP32Servo, WiFiManager, plus ArduinoJson for the settings.

**Flashing:** Web Serial (Chrome/Edge) via esptool-js, which already writes multiple images at offsets.

**Secrets:**
- `ANTHROPIC_API_KEY` is a Worker secret.
- `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` are GitHub Actions secrets.
- The owner creates these. Claude must not handle the values.

## 4. Approaches considered

| | Approach | Trade-off | Decision |
|---|---|---|---|
| **A** | **Cloudflare: static site + one Worker + D1, universal firmware prebuilt in CI** | $0; fast worldwide; one dashboard; needs a static export and the API routes moved to a Worker | **Chosen** |
| B | Vercel (site) + Google Cloud Run (compile service) | Easiest for Next.js; Vercel's free tier is non-commercial, so about $20/month once kits sell, plus compile costs | Rejected |
| C | Fly.io / Railway, one container with the whole app and the toolchain | No adapters; $5–10/month; concurrent compiles slow each other | Rejected |

**Firmware strategy:**

| | Strategy | Trade-off | Decision |
|---|---|---|---|
| **U** | **One universal firmware + runtime settings file** | One build no matter how big the catalog gets; users can change settings without recompiling; can't run truly custom code | **Chosen** |
| P | Precompile every feature combination (~40 builds today) | Simple; builds double with each new feature, and settings are frozen at compile time | Rejected |
| O | Compile on demand in Cloudflare Containers | Allows custom code; $5/month and a server to secure | Deferred (possible premium tier) |

## 5. The design

### 5.1 Architecture

```
GitHub (main) ──push──▶ GitHub Actions
                          ├─ npm test (unit) + playwright (e2e against local build)
                          ├─ firmware: arduino-cli compile universal sketch → poiara-<ver>.bin + manifest.json
                          ├─ site: next build (static export) → out/
                          └─ wrangler deploy (Worker + out/ as static assets + D1 migrations)

Browser ──▶ Cloudflare Worker (poiara.<account>.workers.dev)
             ├─ static assets: /, /make, /landing/*.json, /firmware/*, /_next/*
             ├─ POST /api/map       → Claude (secret key), rate-limited
             └─ POST /api/waitlist  → D1 (waitlist table), rate-limited
Browser ─(Web Serial)─▶ ESP32-S3: firmware @0x0 + settings @SETTINGS_OFFSET
```

### 5.2 Static site

- `next.config.ts` gets `output: "export"`, plus `images: { unoptimized: true }` if any image component is ever used. Output goes to `out/`.
- Everything that only runs on a Node server leaves `src/app`:
  - `/api/compile`: removed from the product (§5.5). `scripts/` keeps a local compile path for developers.
  - `/api/map` and `/api/waitlist`: move to the Worker (§5.3), keeping their request and response contracts. The browser code calls the same paths.
- `src/server/localGuard.ts` and the Node file store (`src/landing/waitlist.ts` upsert) are replaced by the Worker equivalents. The zod schema stays shared.
- Browser routes work as static files: `/` and `/make`. The Worker's asset config serves `make.html` for `/make`.
- `public/landing/*.json` and `public/landing/seam-fallback.png` ship as assets.

### 5.3 The Worker (`worker/`)

**Files:**
- `worker/src/index.ts`
- `worker/wrangler.jsonc`
- `worker/migrations/0001_waitlist.sql`

**Binding names:**
- `ASSETS` (static assets from `out/`)
- `DB` (D1 database `poiara`)
- `ANTHROPIC_API_KEY` (secret)
- `RATE` (Workers rate-limiting binding, if available on the free plan; otherwise a D1-backed counter)

**`POST /api/map`:**
- Same request and response as today: `{prompt}` → `MapResult`.
- Uses the existing `mapWithClaude` logic, made runtime-neutral: the Anthropic TypeScript SDK runs on Workers via fetch. Model `claude-opus-5-5`, effort low, structured output.
- Prompt is capped at 2,000 characters.
- Rate limit: 20 requests per IP per 10 minutes. When exceeded, it returns the rule-based result with `source: "rules"`, never an error the page has to handle.

**`POST /api/waitlist`:**
- Same contract as today: the zod schema, honeypot, 4 KB limit and upsert by lowercased email.
- Upsert is `INSERT … ON CONFLICT(email) DO UPDATE`. This makes it atomic and removes the file-race problem.
- Rate limit: 5 per IP per hour.

**Origin rule (both routes):**
- The request must be `application/json`.
- The `Origin` header, when present, must equal the site's own origin.
- Wrong type or origin → 415/403, same as today's guard semantics.

**D1 schema:** `waitlist(email TEXT PRIMARY KEY, has_printer INTEGER NOT NULL, kit TEXT NOT NULL, sentence TEXT, price TEXT, consent_at TEXT NOT NULL, updated_at TEXT NOT NULL)`.

**Logs:** never log the email, the prompt text or the key.

### 5.4 Universal firmware

**One sketch, `firmware/poiara/`, built from source files in the repo** (not generated per user). It includes every module: display, wifi, clock, face, buzzer, nod, reminders, button. Today's per-user generator becomes a settings generator.

**Settings partition:**
- Use a custom `partitions.csv` for 8 MB flash:
  - nvs: 20 KB
  - otadata
  - app0: about 3 MB
  - `poiara` data partition: 4 KB, at a fixed `SETTINGS_OFFSET`, chosen in the CSV and exported in the manifest
  - spiffs: the rest
- **Format:**
  - Bytes 0–3: magic `PSET`.
  - Byte 4: format version 1.
  - Bytes 5–6: JSON length (little-endian).
  - Bytes 7–10: CRC32 of the JSON.
  - Then the JSON.
  - The rest of the 4 KB is padded with `0xFF`.
- **JSON (v1):**
  - `features` (array of FeatureId)
  - `pins` (object: `sda`, `scl`, `buzzer`, `button`, `servo`; −1 means unused)
  - `tz` (POSIX string, default `UTC0`)
  - `name` (string ≤ 24 characters, shown on the setup page)
  - `nod` (`{ min: 70, max: 110, every: 0 }`; every = 0 means nod only on events)
  - `blink` (seconds, default 5)
- **Boot:** the firmware reads the partition.
  - If magic, version and CRC check out, it uses the settings.
  - Otherwise it uses safe defaults: display only, the standard pins and a "Not set up yet: install again from Poiara" message. It never crashes.
- **Runtime feature switches:** each module's `setup_x()`/`loop_x()` runs only if its feature is on. Cross-module calls check the runtime flags instead of `#if HAS_X`. Pins come from settings instead of `#define`.
- **Edit later:** the reminders web page gets a Settings section (time zone, nod range, blink speed, name). Saving rewrites the partition with a new CRC. Features and pins aren't editable there, because they follow the wiring.
- **Build:** `npm run firmware:build` (local, needs arduino-cli) and CI both produce:
  - `public/firmware/<version>/bootloader.bin`, `partitions.bin` and `app.bin`
  - `public/firmware/manifest.json` (fields as below)

  `<version>` is the short git SHA. Built firmware is git-ignored and produced in CI, not committed.

**Installing again keeps the bot's data.**
- The firmware ships as separate images: bootloader, partition table and app, each at its own offset (listed in the manifest). It does **not** ship as one merged image padded to the full flash size.
- Install writes those images plus the settings partition. The `nvs` partition, which holds Wi-Fi credentials and reminders, is never touched, so a reinstall or update keeps Wi-Fi and reminders.
- The design's settings always win: installing from Poiara rewrites the settings partition from the current design, so any time zone, nod or blink change made on the bot is replaced. The Install step says so in one line: "This replaces settings changed on the bot."
- The build pack's `FLASH.txt` lists every image and offset.

**The bot's own web page is always on.** Once Wi-Fi is connected, every bot runs the web server, whatever its features:
- **Settings section:** always shown.
- **Reminders section:** shown only when the reminders feature is on.

Without Wi-Fi (setup timed out), the bot keeps working offline, as today.

**Browser side:**
- `encodeSettings(project): Uint8Array` builds the 4 KB settings image from the project document. It is pure and unit-tested.
- Install:
  - fetch the manifest and each image;
  - check every sha256;
  - esptool `writeFlash` with `[bootloader @ manifest.offsets.bootloader, partitions @ manifest.offsets.partitions, app @ manifest.offsets.app, settings @ manifest.settingsOffset]`, then reset.
- The manifest becomes `{version, coreVersion, builtAt, images: [{name, file, offset, sha256}], settingsOffset}`.
- **Build pack** contains:
  - `firmware/bootloader.bin`, `partitions.bin` and `app.bin` (the universal images)
  - `firmware/poiara-settings.bin`
  - `firmware/FLASH.txt`, with the exact esptool command and both offsets
  - `firmware/source/` (the universal sketch)
- **Code step in `/make`:**
  - shows "Your bot's settings" (readable JSON plus a plain summary: "Features: clock, face, nod · Display on GPIO8/9 · Servo on GPIO6"),
  - links to the firmware source on GitHub,
  - shows the status "Ready to install" whenever the manifest is reachable.

  The Compile button is removed.

### 5.5 What gets removed or kept

**Removed from the product:**
- `src/app/api/compile/route.ts`
- `src/firmware/compileClient.ts`
- The per-user sketch generator.
- The Code step's compile UI.

`generateFirmware` is replaced by `encodeSettings` and the static universal sketch.

**Kept for developers:**
- `scripts/setup-toolchain.sh`
- `npm run firmware:build`
- The firmware compile tests, now compiling the universal sketch once.

**Landing hero:** the code panel behind the blueprint side shows an excerpt of the real universal sketch, read from `firmware/poiara/` by `scripts/build-landing-meshes.ts` at build time. The landing mesh drift test keeps covering it.

**ProjectDoc:** `firmware.status` keeps its values. `"ok"` now means the universal firmware manifest was fetched and its hash matched.

### 5.6 CI/CD (`.github/workflows/deploy.yml`)

- **Trigger:** push to `main`, plus manual dispatch.
- **Jobs:**
  1. **test:** `npm ci`, `npm test`.
  2. **firmware:**
     - cache the arduino-cli core and libraries, keyed by pinned versions;
     - `scripts/setup-toolchain.sh`, then `npm run firmware:build`;
     - upload `public/firmware/` as an artifact.
  3. **site:** depends on firmware. `next build` to `out/`, with the firmware artifact copied into `out/firmware/`.
  4. **e2e:** Playwright against `wrangler dev` serving `out/` with a local D1. A size check fails the build if any static file is over 24 MiB. Cloudflare's per-file limit is 25 MiB, and `replicad_single.wasm` is already 22.9 MB.
  5. **deploy:** `wrangler d1 migrations apply --remote`, then `wrangler deploy`. Uses the GitHub secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.
- If a secret is missing, the deploy job skips with a clear message. It never fails silently.

### 5.7 Owner steps (Claude does not do these)

1. Create a free Cloudflare account.
2. Create an API token with the "Edit Cloudflare Workers" template, plus D1 edit.
3. Add GitHub repo secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.
4. Run `npx wrangler secret put ANTHROPIC_API_KEY` and paste the key when prompted.
5. In the Anthropic Console, set a monthly spend limit for that key.

The plan includes a short `DEPLOY.md` with these steps.

### 5.8 Testing

**Unit:**
- `encodeSettings`: magic, version, length, CRC, padding, size exactly 4096, and round-trip through a decoder.
- Worker handlers (via `@cloudflare/vitest-pool-workers` or plain fetch-handler tests with a D1 mock):
  - origin and type rules;
  - rate-limit fallback;
  - waitlist upsert idempotence;
  - honeypot.

**Firmware:**
- CI compiles the universal sketch once.
- Native unit tests for settings parsing are out of scope; the defaults-on-corrupt path is exercised by a compile-time test of the parser built for the host (`g++`), if cheap. Otherwise this is left to the builder.

**E2E (against `wrangler dev`):**
- `/` and `/make` load from static files.
- `/api/map` returns features.
- The waitlist stores one row.
- The Install step writes the four images (mocked esptool) at the manifest's offsets and never writes the nvs range.
- The build pack contains the three firmware images, `poiara-settings.bin` and `FLASH.txt`.

**Hardware (manual, owner):** flash a real ESP32-S3 with two different settings files and confirm different features run. This becomes the first real "it works" proof.

## 6. What the owner decided

- Host on Cloudflare.
- One universal firmware plus a settings file instead of per-user compiles.
- Merge the landing page into `main` (done).

## 7. Calls made by the designer (correct any)

- Launch on a free `*.workers.dev` address; a custom domain later.
- Static export of the Next app instead of running Next on Workers.
- Settings live in a 4 KB raw data partition (magic + version + CRC + JSON) rather than in NVS, so the browser can write it with esptool without NVS tooling.
- Firmware version = short git SHA; built in CI, not committed.
- Rate limits: 20 map requests per 10 min and 5 waitlist posts per hour, per IP. An over-limit map request falls back to the rules mapper.
- Claude model stays `claude-opus-5-5` at low effort.
- The bot's settings page can edit the time zone, nod range, blink speed and name, but not features or pins.
- Reinstalls keep Wi-Fi and reminders: separate images, and nvs is never written. The design's settings win over edits made on the bot.
- Every bot runs its web page whenever Wi-Fi is connected; the reminders section only appears with the reminders feature.
- The landing hero's code panel shows an excerpt of the universal sketch.
- A CI check fails any static asset over 24 MiB.
- The firmware source link points at the public repo `github.com/pvs156/Poiara`, which is already public.

## 8. Left to the builder

- Exact partition sizes and offsets within the 8 MB layout, as long as the app fits with headroom and `SETTINGS_OFFSET` is 4 KB-aligned.
- Whether the rate limit uses the Workers rate-limiting binding or a D1 counter (pick what the free plan supports).
- How to run `mapWithClaude` in the Worker: reuse the module with a fetch-based client, or a thin port.
- Worker test harness choice.
- The CI cache keys and the Playwright-against-wrangler setup.
