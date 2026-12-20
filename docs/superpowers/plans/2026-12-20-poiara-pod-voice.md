# Poiara Pod and Voice (Track B+C) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add the Pod as a third standard body (one piece, big colour screen, no nod), and add a speaker and a microphone to every body, for spoken reminders and push-to-talk voice commands, without splitting the universal firmware.

**Architecture:**
- **Catalog and derivation:** four new parts, two new features (`speech`, `voice`) and a third style `pod`. The style decides the display part and which features are unavailable. `selectParts` and `assignPins` stay pure; the pin pool grows, with fixed preferred pins for SPI and I²S.
- **Geometry:** the Pod has its own CAD builder (`body` + `back` only). The cube and TV body gain side-wall cutouts for the speaker and microphone.
- **Settings and firmware:** the settings image stays version 1 and gains optional fields. The firmware reads them at run time: a screen interface with an OLED (U8g2) and a colour (LovyanGFX) backend, I²S audio out and in, a speech cache in SPIFFS, push-to-talk, and a start-up line on the serial port.
- **Worker:** `POST /api/bots` issues device keys (hash in D1); `POST /api/voice` and `POST /api/tts` use the Workers AI binding `AI` and Claude, with per-bot and site-wide limits.
- **Install** reads the bot's settings partition back first and reuses its device key.

**Tech Stack:** Next 16 static export, React 19, TypeScript strict, zod 4, replicad, vitest, Playwright; Cloudflare Workers + D1 + Workers AI; `@anthropic-ai/sdk`; Arduino-ESP32 core 4.0.0 (ESP_I2S, NetworkClientSecure, SPIFFS), U8g2, LovyanGFX, ArduinoJson; esptool-js 0.7.1 (`readFlash`).

**Spec:** `docs/superpowers/specs/2026-12-20-poiara-feedback-round-design.md` (this plan covers §5.2, §5.3 and the firmware start-up line from §5.1).

## Global Constraints

**Branch and merge order**
- Branch `feat/pod-voice`. Merge order is A, then B+C, then D. Start from `main` after track A has merged (so `Part` has `search` and `aliSearch` and `buyLinks(part, country)` exists). If A hasn't merged yet, branch from `feat/logs-region` and rebase onto `main` before merging.
- Files this track owns: `firmware/poiara/*`, `src/geometry/styles/*` (plus the new `src/geometry/buildPod.ts`), `src/firmware/settings.ts`, the new parts and features, `worker/src/voice.ts`, `tts.ts`, `bots.ts` (plus the new `worker/src/intent.ts` and `worker/src/ai.ts`), migration `0004`.
- Shared files only gain entries: `src/catalog/parts.ts`, `worker/src/index.ts`, `package.json`. Track A also edits `src/derive/selectParts.ts` and `src/guide/steps.ts`: keep its `bomRows(parts, country)` and kit-step `buy` changes when rebasing.
- Don't touch: `src/ui/guide/BotLog.tsx`, region code, `worker/src/auth*.ts`, `designs.ts`, `src/model/store.ts`.

**Contracts (fixed by the spec)**
- New parts carry `search: string` and `aliSearch: string`, and no `buyLinks`.
- D1: `bots(id TEXT PRIMARY KEY, key_hash TEXT UNIQUE, name TEXT, created_at TEXT, last_seen TEXT)`, in `worker/migrations/0004_bots.sql`.
- Start: branch `feat/pod-voice` from `feat/logs-region` once track A's Task 1 (Part `search`/`aliSearch`) is committed, then rebase on `main` after A merges.
- `POST /api/bots` returns `{ id, key }`.

**Pod (style id `pod`, name "Pod")**
- Body 90 wide × 80 deep × 92 tall, on 6 mm feet. Feet occupy z 0–6; the body occupies z 6–98.
- Window: the screen's visible area as the through-opening, in a recessed bezel 2 mm wider on every side. Centred left to right; the centre is at `6 + 0.58 × height` (59.36 mm at the default).
- Feet: two 22 mm discs with a 30 mm gap between them (centres at x = ±26, y = 0).
- Microphone hole 6 mm and speaker grille 24 mm, both on the right side (+x).
- One button does both jobs: a press shorter than 0.4 s dismisses or greets, a hold of 0.4 s or longer talks.
- No `head`, `neck` or `pin` pieces, and no servo. Nod is unavailable, with the copy "The Pod doesn't have a neck. Pick the Rounded cube or Retro TV to nod."

**Parts**
- `ips-1.69-st7789`: 240×280, SPI, 3.3 V, driven by LovyanGFX with run-time configuration.
- `amp-max98357a`, `speaker-28mm` (8 Ω) and `mic-inmp441`.
- With the amplifier fitted, the buzzer is dropped from the parts list, and chimes and the alarm play through the speaker.

**Pins**
- Never use strapping pins (0, 3, 45, 46), the USB pins (19, 20), flash/PSRAM (26–37), or the UART0 console (43, 44), which carries the start-up line.

**Settings image**
- Still version 1, 4096 bytes, same header. These optional fields are new; a missing field means "not fitted":
  - `body` (style id);
  - `display` (`"oled-1.3"` or `"ips-1.69"`);
  - `pins.tft {sck, mosi, cs, dc, rst, bl}`, `pins.amp {bclk, lrc, din}` and `pins.mic {sck, ws, sd}`;
  - `server` (the site's origin) and `device` (the bot's key).
- Older firmware ignores unknown fields.

**Start-up line** (printed at boot at 115200 baud, exact text)
- Normal boot: `Poiara <version> · body <style> · features: <a, b> · display on <pins>`.
- Unset bot: `Poiara <version> · Not set up yet: install again from Poiara`.

**Device keys**
- A key is 32 random bytes, base64url (43 characters). D1 stores only its SHA-256 hex.
- The key lives only in the bot's settings partition: never in the project, localStorage, the exported project, the build pack or synced designs.

**Worker**
- The Workers AI binding is `AI`.
- Voice: 30 requests a day per bot and 300 a day site-wide. TTS: 50 a day per bot.
- New bots: 5 a day per visitor and 100 a day site-wide.
- `/api/tts` text is 200 characters or fewer.
- Voice audio is 16 kHz mono 16-bit WAV, 8 s at most (`44 + 256000` bytes).
- Audio and transcripts are never stored or logged.
- The canned clip is `/voice/cant-talk.wav`, saying "I can't talk right now, try again tomorrow."
- Claude: model `claude-opus-5-5`, effort low, structured output, `fallbacks: "default"`, beta `server-side-fallback-2026-07-01` (as in `src/ai/mapPrompt.ts`).

**Voice commands (exactly five):** "Remind me at 3 to stretch", "What time is it?", "What's my next reminder?", "Cancel that", "Say hi" (nods; smiles on the Pod).

**Firmware**
- Still one universal build. FQBN `esp32:esp32:esp32s3:FlashSize=8M,PartitionScheme=custom,PSRAM=opi`, everywhere it's written (build script, compile test, CI).
- Install never writes `nvs`, `otadata` or `spiffs`.
- HTTPS validates certificates with the core's CA bundle; `setInsecure` is never used.

**Repo hygiene:** no secrets, no `Co-Authored-By` or "Generated with" lines in commits, and no personal or client names in the repo.

## Review Focus

1. **The bot's own Settings page saves the settings.** `save_settings()` must keep `body`, `display`, `pins.tft/amp/mic`, `server` and `device`; otherwise the first save on the bot loses the colour screen and voice. Pinned by the host round-trip test in Task 8.
2. **A reinstall where voice is now off, or where the partition is blank, corrupt or can't be read.** A key that's present is always kept, even when voice is off. `/api/bots` is called only when no key is found and speech or voice is on. A read failure never aborts the install. Pinned in Task 13.
3. **Switching a design to the Pod while nod is ticked**, or a description that maps to the Pod with nod. Nod and the servo are dropped, the display becomes the colour screen and the pins are reassigned. Switching back doesn't silently re-tick nod. Pinned in Task 6.
4. **Workers AI over its daily allowance, or throwing**, in speech-to-text or TTS. Voice must answer with the canned clip (status 503, JSON with `audioUrl`), never a bare 500. TTS answers 503 so the bot plays the chime only. Pinned in Task 12.
5. **Ambiguous or invalid times:** "remind me at 3" (am or pm?), "at 12", a Claude reply of hour 25. The time must resolve to the next future `HH:MM` after the bot's local time; an invalid time becomes `unknown` with "Sorry, I didn't catch the time." Pinned in Task 12.

---

### Task 1: New parts and features

**Files:**
- Modify: `src/model/ids.ts`, `src/catalog/parts.ts`, `src/catalog/features.ts`, `src/derive/selectParts.ts`
- Test: `tests/catalog/parts.test.ts`, `tests/catalog/features.test.ts` (new), `tests/derive/selectParts.test.ts`

**Interfaces:**
- Consumes: `Part` with `search`/`aliSearch` (track A).
- Produces:
  - `PART_IDS` gains `"ips-1.69-st7789"`, `"amp-max98357a"`, `"speaker-28mm"`, `"mic-inmp441"` (after `servo-sg90`).
  - `FEATURE_IDS` gains `"speech"`, `"voice"`, appended in that order. The firmware's feature enum depends on this order.
  - `selectParts(features)` drops `buzzer-passive-12mm` whenever `amp-max98357a` is in the list. (Task 6 adds a `styleId` parameter.)

**Parts (sizes are datasheet values; the comment says to verify with calipers):**

| id | name | category | size | pins (name:kind) | V | price | search / aliSearch | cutouts |
|---|---|---|---|---|---|---|---|---|
| `ips-1.69-st7789` | `1.69" IPS colour screen (ST7789, 240×280)` | display | [31.5, 39, 4.5]; `extra: {viewW: 27.97, viewH: 32.63}` | VCC:power, GND:gnd, SCL:gpio, SDA:gpio, RES:gpio, DC:gpio, CS:gpio, BLK:gpio | 3.3 | 8 | "1.69 inch IPS LCD ST7789 240x280 SPI" / "1.69 inch ST7789 240x280" | front rect 27.97×32.63 |
| `amp-max98357a` | `MAX98357A I²S amplifier board` | audio | [17.8, 19.4, 3] | VIN:power, GND:gnd, BCLK:gpio, LRC:gpio, DIN:gpio | 5 | 6 | "MAX98357A I2S amplifier breakout" / "MAX98357A I2S" | none |
| `speaker-28mm` | `28 mm 8 Ω speaker` | audio | [28, 28, 5] | none (wires go to the amplifier's terminals) | 5 | 2 | "28mm 8 ohm 1W speaker" / "28mm 8ohm speaker" | right circle 24 |
| `mic-inmp441` | `INMP441 I²S microphone board` | input | [14, 14, 3] | VDD:power, GND:gnd, L/R:gnd, SCK:gpio, WS:gpio, SD:gpio | 3.3 | 4 | "INMP441 I2S microphone module" / "INMP441" | right circle 6 |

Wire colours: TFT SCL yellow, SDA blue, CS/DC/RES/BLK green; amp BCLK/LRC/DIN purple; mic SCK/WS/SD white.

**Features:**
- `speech`: name "Speaks out loud"; description "Says your reminders and answers out loud through a small speaker."; `needs: ["amp-max98357a", "speaker-28mm"]`; module `speech`; keywords `speak, speaks, speaking, talk, talks, loud, speaker, say, says`.
- `voice`: name "Voice commands"; description "Hold the button and ask for a reminder, the time or your next reminder."; `needs: ["mic-inmp441", "button-tact-12mm"]`; `dependsOn: ["speech", "reminders"]`; module `voice`; keywords `voice, listen, listens, ask, command, commands, hear, microphone, mic`.

- [ ] **Step 1: Write the failing tests.**

```ts
// tests/catalog/parts.test.ts (add)
it("new parts carry store search words and no fixed links", () => {
  for (const id of ["ips-1.69-st7789", "amp-max98357a", "speaker-28mm", "mic-inmp441"] as const) {
    const p = getPart(id);
    expect(p.search.length).toBeGreaterThan(0);
    expect(p.aliSearch.length).toBeGreaterThan(0);
    expect("buyLinks" in p).toBe(false);
  }
  expect(getPart("ips-1.69-st7789").extra).toMatchObject({ viewW: 27.97, viewH: 32.63 });
  expect(getPart("mic-inmp441").pins.map((p) => p.name)).toEqual(["VDD", "GND", "L/R", "SCK", "WS", "SD"]);
});
// tests/catalog/features.test.ts
it("voice pulls in speech, reminders and the button", () => {
  expect(withDependencies(["voice"])).toEqual(expect.arrayContaining(["voice", "speech", "reminders", "clock", "dismiss-button"]));
});
it("rules map spoken words to the new features", () => {
  expect(mapPromptRules("a bot that speaks my reminders out loud").features).toContain("speech");
  expect(mapPromptRules("a clock I can ask with my voice").features).toContain("voice");
});
// tests/derive/selectParts.test.ts (add)
it("the speaker replaces the buzzer", () => {
  const ids = selectParts(["reminders", "speech"]).map((p) => p.partId);
  expect(ids).toEqual(expect.arrayContaining(["amp-max98357a", "speaker-28mm"]));
  expect(ids).not.toContain("buzzer-passive-12mm");
});
it("voice adds the microphone and exactly one button", () => {
  const ids = selectParts(withDependencies(["voice"])).map((p) => p.partId);
  expect(ids.filter((x) => x === "button-tact-12mm")).toHaveLength(1);
  expect(ids).toContain("mic-inmp441");
});
```

- [ ] **Step 2: Run** `npx vitest run tests/catalog tests/derive/selectParts.test.ts`. Expected: FAIL, unknown part `ips-1.69-st7789`.
- [ ] **Step 3: Add the ids, parts and features from the tables above, and drop the buzzer in `selectParts` when the amplifier is in the list.**
- [ ] **Step 4: Run the same command.** Expected: PASS. Then `npx vitest run`. Expected: PASS (existing desk-bot tests are unchanged, because they don't tick speech).
- [ ] **Step 5: Commit** `feat(catalog): speaker, microphone and colour screen parts; speech and voice features`.

### Task 2: Pins for SPI and I²S

**Files:**
- Modify: `src/derive/assignPins.ts`
- Test: `tests/derive/assignPins.test.ts`

**Interfaces:**
- Consumes: the Task 1 parts.
- Produces:
  - `FORBIDDEN_GPIO` adds 43 and 44.
  - `SIGNAL_POOL: string[]`, exported: today's 12 pins, then `GPIO12, GPIO13, GPIO14, GPIO21, GPIO39, GPIO40, GPIO41, GPIO42, GPIO47`. GPIO38 and GPIO48 are left out (the RGB LED on DevKitC-1 revisions).
  - `PREFERRED` becomes per pin, keyed `"<partId>:<pin>"`:
    - buzzer `+` GPIO4, button `A` GPIO5, servo `Signal` GPIO6;
    - TFT: SCL GPIO12, SDA GPIO11, CS GPIO10, DC GPIO13, RES GPIO14, BLK GPIO21;
    - amplifier: BCLK GPIO15, LRC GPIO16, DIN GPIO17;
    - microphone: SCK GPIO39, WS GPIO40, SD GPIO41.
  - All preferred pins are reserved before any free pin is handed out.

- [ ] **Step 1: Write the failing tests.**

```ts
const POD_ALL = selectParts(withDependencies(["clock", "face", "reminders", "speech", "voice"])).map((l) =>
  l.partId === "oled-1.3-sh1106" ? { ...l, partId: "ips-1.69-st7789" as const } : l);
it("a fully loaded pod gets fixed SPI and I²S pins", () => {
  const a = assignPins(POD_ALL);
  const at = (part: string, pin: string) => a.find((x) => x.partId === part && x.partPin === pin)?.boardPin;
  expect([at("ips-1.69-st7789", "SCL"), at("ips-1.69-st7789", "SDA"), at("ips-1.69-st7789", "CS")]).toEqual(["GPIO12", "GPIO11", "GPIO10"]);
  expect([at("amp-max98357a", "BCLK"), at("amp-max98357a", "LRC"), at("amp-max98357a", "DIN")]).toEqual(["GPIO15", "GPIO16", "GPIO17"]);
  expect([at("mic-inmp441", "SCK"), at("mic-inmp441", "WS"), at("mic-inmp441", "SD")]).toEqual(["GPIO39", "GPIO40", "GPIO41"]);
  expect(at("mic-inmp441", "L/R")).toBe("GND");
  expect(at("amp-max98357a", "VIN")).toBe("5V");
});
it("never doubles a GPIO and never uses forbidden pins, fully loaded cube with servo and voice", () => {
  const a = assignPins(selectParts(withDependencies(["clock", "face", "nod", "voice"])));
  const g = a.filter((x) => x.boardPin.startsWith("GPIO") && !["GPIO8", "GPIO9"].includes(x.boardPin));
  expect(new Set(g.map((x) => x.boardPin)).size).toBe(g.length);
  for (const x of g) expect(FORBIDDEN_GPIO).not.toContain(Number(x.boardPin.slice(4)));
  expect(FORBIDDEN_GPIO).toEqual(expect.arrayContaining([43, 44]));
});
it("SIGNAL_POOL has no forbidden pin and no RGB LED pin", () => {
  for (const p of SIGNAL_POOL) expect([...FORBIDDEN_GPIO, 38, 48]).not.toContain(Number(p.slice(4)));
  expect(SIGNAL_POOL.length).toBeGreaterThanOrEqual(15);
});
```

  The existing "matches the fixed desk-bot map" test must still pass unchanged.

- [ ] **Step 2: Run** `npx vitest run tests/derive/assignPins.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** A pin whose preferred GPIO isn't in `availableSignalPins` falls back to the first free pool pin, as today.
- [ ] **Step 4: Run the same command.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(pins): bigger safe pool and fixed SPI/I2S pins`.

### Task 3: Settings fields, summary and start-up line (browser side)

**Files:**
- Modify: `src/firmware/settings.ts`
- Test: `tests/firmware/settings.test.ts`

**Interfaces:**
- Consumes: the parts and pins from Tasks 1–2; `StyleId`.
- Produces:
  - `BotSettings` gains optional fields:
    - `body?: StyleId` and `display?: "oled-1.3" | "ips-1.69"`;
    - `pins.tft?: {sck, mosi, cs, dc, rst, bl}`, `pins.amp?: {bclk, lrc, din}` and `pins.mic?: {sck, ws, sd}` (numbers);
    - `server?: string` and `device?: string`.
  - `settingsFor(project, opts?: { timeZone?: string; server?: string; device?: string }): BotSettings`.
    - `body` is always `project.shell.styleId`.
    - `display` is set only when a display part is fitted.
    - Each pin group appears only when its part is fitted. The TFT group maps SCL→sck, SDA→mosi, CS, DC, RES→rst, BLK→bl.
    - `server` and `device` appear only when given.
  - `settingsSummary` adds `Screen on GPIO<sck>/<mosi>/<cs>`, `Speaker on GPIO<bclk>/<lrc>/<din>` and `Microphone on GPIO<sck>/<ws>/<sd>`. It never prints the device key.
  - `startupLine(s: BotSettings | null, version: string): string`, the exact Global Constraints text:
    - features are comma-space separated, or `none`;
    - the display segment is `display on GPIO8/9` for the OLED, `display on GPIO12/11/10/13/14/21` (sck/mosi/cs/dc/rst/bl) for the colour screen, and `no display` without one;
    - `body` falls back to `unknown`.

- [ ] **Step 1: Write the failing tests.**

```ts
it("a pod with voice encodes the new fields and decodes them back", () => {
  const s = settingsFor(podProject(["clock", "face", "speech", "voice"]), { timeZone: "UTC", server: "https://poiara.example.workers.dev", device: "k".repeat(43) });
  expect(s.body).toBe("pod");
  expect(s.display).toBe("ips-1.69");
  expect(s.pins.tft).toEqual({ sck: 12, mosi: 11, cs: 10, dc: 13, rst: 14, bl: 21 });
  expect(s.pins.amp).toEqual({ bclk: 15, lrc: 16, din: 17 });
  expect(s.pins.mic).toEqual({ sck: 39, ws: 40, sd: 41 });
  expect(s.pins.sda).toBe(-1);
  expect(decodeSettings(encodeSettings(s))).toEqual(s);
});
it("old settings without the new fields still decode, as not fitted", () => {
  const old = { features: ["clock"], pins: { sda: 8, scl: 9, buzzer: -1, button: -1, servo: -1 }, tz: "UTC0", name: "x", nod: { min: 70, max: 110, every: 0 }, blink: 5 };
  const d = decodeSettings(rawImage(old))!; // rawImage writes the v1 header around arbitrary JSON
  expect(d.display).toBeUndefined();
  expect(d.pins.amp).toBeUndefined();
});
it("a cube without voice has no amp, mic, tft, server or device keys", () => {
  const s = settingsFor(project(["clock", "face", "nod"]));
  expect(s.display).toBe("oled-1.3");
  expect(Object.keys(s.pins).sort()).toEqual(["button", "buzzer", "scl", "sda", "servo"]);
  expect("device" in s || "server" in s).toBe(false);
});
it("the start-up line reads the same as the firmware's", () => {
  const s = settingsFor(project(["clock", "face", "nod"]));
  expect(startupLine(s, "abc1234")).toBe("Poiara abc1234 · body rounded-cube · features: clock, face, nod · display on GPIO8/9");
  expect(startupLine(null, "abc1234")).toBe("Poiara abc1234 · Not set up yet: install again from Poiara");
});
it("the summary never shows the device key", () => {
  const s = settingsFor(podProject(["speech", "voice"]), { device: "SECRETKEY".padEnd(43, "x") });
  expect(settingsSummary(s)).not.toContain("SECRETKEY");
  expect(settingsSummary(s)).toMatch(/Speaker on GPIO15\/16\/17/);
});
```

  `podProject(features)` sets `shell.styleId = "pod"` and swaps the OLED line for `ips-1.69-st7789` by hand, as Task 2 does. Task 6 replaces this with `selectParts(features, "pod")`.

- [ ] **Step 2: Run** `npx vitest run tests/firmware/settings.test.ts`. Expected: FAIL. (`"pod"` isn't a `StyleId` until Task 4; cast it with `as never` in the helper and remove the cast in Task 6.)
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the same command.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(settings): optional screen, audio, server and device fields; start-up line`.

### Task 4: The Pod style and fit checks

**Files:**
- Modify: `src/model/ids.ts` (`STYLE_IDS` gains `"pod"`), `src/geometry/styles/index.ts`, `src/geometry/checks.ts`, `src/geometry/types.ts`
- Create: `src/geometry/styles/pod.ts`
- Modify tests: `tests/geometry/layout.test.ts`, `tests/geometry/nod.test.ts`, `tests/geometry/printability.test.ts`, `tests/geometry/build.test.ts` (existing `describe.each(STYLE_IDS)` blocks that tick nod become `describe.each(NODDING_STYLES)`)
- Until Task 14, also iterate `NODDING_STYLES` instead of `STYLE_IDS` in `tests/landing/meshes.test.ts`, `scripts/build-landing-meshes.ts` and the StoryHero body switch. That keeps the landing page and its drift test green before the Pod has a hero mesh; Task 14 switches them back.

**Interfaces:**
- Produces:
  - `StyleDef` gains:
    - `pieces: PieceName[]`; `nods: boolean`;
    - `display: PartId`;
    - `unavailable: Partial<Record<FeatureId, string>>`;
    - `topZ(p: ShellParams): number`, the highest point including antennas or the stub.
  - `pieceBoxes` returns `Partial<Record<PieceName, AABB>>`.
  - The cube and TV: `pieces` are `["body", "head", "neck", "back", "pin"]`, `nods: true`, `display: "oled-1.3-sh1106"`, `unavailable: {}`.
  - `NODDING_STYLES: StyleId[]` (`["rounded-cube", "retro-tv"]`); `allowedFeatures(styleId, ids: FeatureId[]): FeatureId[]`.
  - `POD` constants in `styles/pod.ts`: `{ foot: 6, footD: 22, footGap: 30, stubD: 20, stubH: 8, micD: 6, grilleD: 24, grilleHoleD: 2.5, lip: 2, windowAt: 0.58, logo: 7, logoDepth: 0.6, micAt: [22, 34], grilleAt: [-12, 34] }`.
    - `micAt` and `grilleAt` are `(y, z above the feet)` on the right wall.
    - `stubD` is 20, not the spec's 16: a 12×12 switch has a 17 mm diagonal (see the report).
  - `STYLES.pod`:
    - `name: "Pod"`, `blurb: "One soft block with a big colour screen. No neck, no nod."`;
    - `defaults: { width: 90, depth: 80, height: 92, cornerRadius: 18, headHeight: 0, neckGap: 0, faceScale: 1, color: "#e9603f" }`;
    - `buttonOn: "body"` (in the stub), `pieces: ["body", "back"]`, `nods: false`, `display: "ips-1.69-st7789"`;
    - `unavailable: { nod: "The Pod doesn't have a neck. Pick the Rounded cube or Retro TV to nod." }`.
  - Layouts for all three styles place the voice parts:
    - **Pod:** board flat at `z = foot + W + BOARD_LIFT`, USB end at the back plate. Screen behind the window. Speaker against the right wall, centred on `grilleAt`. Microphone behind its hole at `micAt`. Amplifier against the right wall below the microphone. Button in the stub.
    - **Cube and TV:** speaker, microphone and amplifier against the body's right wall, clear of the hinge post (x ≥ 20) and the TV's body button.
  - `minimums("pod", parts)` returns width, depth and height only. `checkFit` skips the nod sweep when `!style.nods`.

- [ ] **Step 1: Write the failing tests** (in `tests/geometry/layout.test.ts`).

```ts
const podParts = (f: FeatureId[]) => selectParts(f).map((l) => (l.partId === "oled-1.3-sh1106" ? { ...l, partId: "ips-1.69-st7789" as const } : l));
const POD_FULL = podParts(withDependencies(["clock", "face", "reminders", "speech", "voice"]));
describe("pod", () => {
  const s = STYLES.pod;
  it("defaults fit a fully loaded pod with no issues", () => expect(checkFit(POD_FULL, "pod", s.defaults)).toEqual([]));
  it("is 90 × 80 × 92 on 6 mm feet, with only body and back", () => {
    expect(s.pieces).toEqual(["body", "back"]);
    const b = s.pieceBoxes(s.defaults).body!;
    expect([b.max[0] - b.min[0], b.max[1] - b.min[1]]).toEqual([90, 80]);
    expect(b.min[2]).toBe(0);
    expect(s.topZ(s.defaults)).toBeCloseTo(6 + 92 + 8, 5);
  });
  it("puts the screen's centre at 58% of the body height", () => {
    const scr = s.layout(POD_FULL, s.defaults).find((p) => p.partId === "ips-1.69-st7789")!.box;
    expect((scr.min[2] + scr.max[2]) / 2).toBeCloseTo(6 + 0.58 * 92, 1);
    expect((scr.min[0] + scr.max[0]) / 2).toBeCloseTo(0, 5);
  });
  it("speaker and microphone sit against the right wall, with no overlaps", () => {
    const pl = s.layout(POD_FULL, s.defaults);
    for (const id of ["speaker-28mm", "mic-inmp441", "amp-max98357a"]) expect(pl.find((p) => p.partId === id)!.box.max[0]).toBeCloseTo(45 - WALL - CLEAR, 5);
    for (let i = 0; i < pl.length; i++) for (let j = i + 1; j < pl.length; j++) expect(aabbOverlap(pl[i].box, pl[j].box, CLEAR), `${pl[i].partId} vs ${pl[j].partId}`).toBe(false);
  });
  it("every piece fits a 220 mm bed", () => {
    for (const b of Object.values(s.pieceBoxes(s.defaults))) for (let k = 0; k < 3; k++) expect(b!.max[k] - b!.min[k]).toBeLessThanOrEqual(220);
  });
  it("nod is unavailable with the spec's words", () => {
    expect(allowedFeatures("pod", ["clock", "nod"])).toEqual(["clock"]);
    expect(s.unavailable.nod).toBe("The Pod doesn't have a neck. Pick the Rounded cube or Retro TV to nod.");
  });
  it("a body too short for the screen names the height slider", () => {
    const i = checkFit(POD_FULL, "pod", { ...s.defaults, height: 40 }).find((x) => x.param === "height");
    expect(i?.code).toBe("too-small");
  });
});
it.each(NODDING_STYLES)("%s fits the speaker and microphone with the full desk bot", (id) => {
  const parts = selectParts(withDependencies(["clock", "face", "nod", "voice"]));
  expect(checkFit(parts, id, STYLES[id].defaults)).toEqual([]);
});
```

- [ ] **Step 2: Run** `npx vitest run tests/geometry/layout.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `styles/pod.ts`, the `StyleDef` additions, and the voice-part placements for the cube and the TV. Update the type of every `pieceBoxes` consumer (`checks.ts`, `Studio.tsx`, `GuidePlayer.tsx`, `StoryHero.tsx`) to the `Partial` record. `Studio.tsx` and `GuidePlayer.tsx` replace `headBottomZ + headHeight + antennas` with `style.topZ(p)`.
- [ ] **Step 4: Run** `npx vitest run tests/geometry && npx tsc --noEmit -p .`. Expected: PASS, no type errors.
- [ ] **Step 5: Commit** `feat(geometry): the Pod body style, voice parts in every layout`.

### Task 5: Pod CAD and voice cutouts

**Files:**
- Create: `src/geometry/buildPod.ts`
- Modify: `src/geometry/build.ts`
- Test: `tests/geometry/pod.test.ts` (new), `tests/geometry/printability.test.ts`

**Interfaces:**
- Consumes: `STYLES.pod`, `POD`, the layouts (Task 4).
- Produces:
  - `buildPodBody(project): Shape3D` and `buildPodBack(project): Shape3D`.
  - `buildPieces(project)` builds only `STYLES[styleId].pieces` (plus the existing no-servo rule for `pin`). `solids` becomes `Partial<Record<PieceName, Shape3D>>`.

**Pod body, front shell, printed face-down (front on the bed) so it needs no supports:**
- The front face stays flat. The top, bottom and side panels bulge outward by at most 1.5 mm.
- The logo is debossed 0.6 mm into the front face, so the face still lies flat.
- Two seams, 0.8 mm wide and 0.5 mm deep: around the front edge, and at the back-plate join.
- Window: a through-opening of `viewW × viewH` inside a 2 mm-deep recess of `(viewW + 4) × (viewH + 4)`. Behind it, side rails and a bottom ledge hold the screen against the front wall.
- The board rails match the other styles.
- Feet are fused under the floor, and the stub is fused on the roof. The stub has a 12.4 mm square pocket open into the body, with the switch body 1 mm below the stub top.
- The speaker grille is 19 holes of 2.5 mm in a hex pattern inside a 24 mm circle. The microphone hole is 6 mm. Both are on the right wall.
- Back-plate screw bosses use `bossPositions(p, false)` with z shifted by `foot`.

**Cube and TV body:** when the speaker is fitted, the same 19-hole grille goes in the right wall, centred on the speaker's placement; with the microphone, a 6 mm hole is centred on its placement.

- [ ] **Step 1: Write the failing tests** (`tests/geometry/pod.test.ts`, after `initCad`).

```ts
// podDesign(features): newProject with shell { styleId: "pod", params: STYLES.pod.defaults } and podParts(withDependencies(features)) from Task 4
const p = podDesign(["clock", "face", "reminders", "speech", "voice"]);
it("builds only the body and the back", async () => {
  expect((await buildPieces(p)).pieces.map((x) => x.name)).toEqual(["body", "back"]);
});
it("cuts the window to the visible area, in a 2 mm bezel lip", async () => {
  const { solids } = await buildPieces(p);
  const zc = 6 + 0.58 * 92, front = -40;
  expect(probeSolid(solids.body!, [0, front + 1, zc], 2)).toBe(0);                    // through-opening
  expect(probeSolid(solids.body!, [27.97 / 2 + 1, front + 0.5, zc], 0.8)).toBe(0);    // recess, outside the opening
  expect(probeSolid(solids.body!, [27.97 / 2 + 1, front + 2.5, zc], 0.8)).toBeGreaterThan(0); // the lip behind the recess
  expect(probeSolid(solids.body!, [27.97 / 2 + 3, front + 0.5, zc], 0.8)).toBeGreaterThan(0); // the wall outside the recess
});
it("opens the grille and the microphone hole on the right wall", async () => {
  const { solids } = await buildPieces(p);
  expect(probeSolid(solids.body!, [44, -12, 6 + 34], 1.5)).toBe(0);
  expect(probeSolid(solids.body!, [44, 22, 6 + 34], 2)).toBe(0);
});
it("stands on two feet, prints face-down on a flat front", async () => {
  const { solids } = await buildPieces(p);
  expect(probeSolid(solids.body!, [26, 0, 3], 2)).toBeGreaterThan(0);
  expect(probeSolid(solids.body!, [-26, 0, 3], 2)).toBeGreaterThan(0);
  expect(probeSolid(solids.body!, [0, 0, 3], 2)).toBe(0);
  for (const [x, z] of [[-35, 20], [35, 20], [-35, 90], [35, 90]]) expect(probeSolid(solids.body!, [x, -39.75, z], 0.5)).toBeGreaterThan(0); // front plane is solid at its corners
  expect(probeSolid(solids.body!, [0, -40.5, 50], 0.8)).toBe(0); // nothing proud of the front plane (logo is debossed)
});
it("has the button stub on top", async () => {
  const { solids } = await buildPieces(p);
  expect(probeSolid(solids.body!, [0, 0, 98 + 4], 2)).toBe(0);  // pocket
  expect(probeSolid(solids.body!, [9.2, 0, 98 + 4], 1)).toBeGreaterThan(0); // stub wall
});
// tests/geometry/printability.test.ts (add, for each NODDING_STYLE with voice parts)
it("cuts the speaker grille and the microphone hole where the parts sit", async () => { /* probe the speaker centre (right wall x) and the mic centre from the layout: 0 */ });
```

- [ ] **Step 2: Run** `npx vitest run tests/geometry/pod.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Keep `buildBody`/`buildHead`/`buildNeck` for the two-piece styles; `build.ts` dispatches on `style.pieces.includes("head")`.
- [ ] **Step 4: Run** `npx vitest run tests/geometry`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(geometry): pod front shell and back plate; speaker and mic cutouts on every body`.

### Task 6: The body choice drives parts, features and the app

**Files:**
- Modify: `src/derive/selectParts.ts` (`selectParts(features, styleId)`), `src/ui/steps/apply.ts`, `src/ui/steps/Features.tsx`, `src/ui/steps/Shape.tsx`, `src/ui/derive.ts`, `src/ai/mapPrompt.ts`
- Test: `tests/derive/selectParts.test.ts`, `tests/ui/apply.test.ts` (new), `tests/ai/mapPrompt.test.ts`, `tests/e2e/flow.spec.ts`

**Interfaces:**
- Consumes: `STYLES[id].display`, `.unavailable`, `.nods`, `allowedFeatures` (Task 4).
- Produces:
  - `selectParts(features: FeatureId[], styleId: StyleId = "rounded-cube"): PartLine[]`. It first drops unavailable features, then replaces `oled-1.3-sh1106` with `STYLES[styleId].display`.
  - `applyFeatures(enabled)` and `applyStyle(styleId)` both recompute features, parts and pins through one helper, `rederive(enabled: FeatureId[], styleId: StyleId)`. Neither keeps a feature the body can't do.
  - **Features step:** an unavailable feature renders a disabled checkbox, with `<small className="unavailable">` showing the style's message.
  - **Shape step:** "Head height", "Neck gap" and "Face size" are hidden when `!style.nods`.
  - `mapPrompt.ts`:
    - `SYSTEM` lists `pod (one soft block with a big colour screen; it cannot nod)`;
    - the rules style picks `pod` for the word `pod`;
    - a result whose style can't do a feature moves it to `unsupported` with the style's message.

- [ ] **Step 1: Write the failing tests.**

```ts
// selectParts
it("the pod gets the colour screen and no servo", () => {
  const ids = selectParts(["clock", "face", "nod"], "pod").map((p) => p.partId);
  expect(ids).toContain("ips-1.69-st7789");
  expect(ids).not.toContain("oled-1.3-sh1106");
  expect(ids).not.toContain("servo-sg90");
});
// tests/ui/apply.test.ts (zustand store, reset before each)
it("switching to the pod with nod ticked drops nod, the servo and the OLED, and reassigns pins", () => {
  applyFeatures(["clock", "face", "nod"]);
  applyStyle("pod");
  const p = useProject.getState().project;
  expect(p.features.map((f) => f.id)).toEqual(["clock", "face"]);
  expect(p.parts.map((x) => x.partId)).toContain("ips-1.69-st7789");
  expect(p.pins.some((x) => x.partId === "servo-sg90" || x.partId === "oled-1.3-sh1106")).toBe(false);
  applyStyle("rounded-cube");
  expect(useProject.getState().project.features.map((f) => f.id)).not.toContain("nod");
});
// mapPrompt
it("a pod with nod keeps nod out and says why", async () => {
  const r = await mapWithClaude("x", fakeClaude({ features: ["clock", "nod"], unsupported: [], styleId: "pod" }));
  expect(r.features).not.toContain("nod");
  expect(r.unsupported).toContain("The Pod doesn't have a neck. Pick the Rounded cube or Retro TV to nod.");
});
// tests/e2e/flow.spec.ts
test("the Pod is a body you can pick, and it can't nod", async ({ page }) => {
  // describe "a clock with a face", go to Shape, click the "Pod" style card → aria-pressed="true"
  // Features: getByRole("checkbox", { name: "Nodding head" }) is disabled; the page shows the exact unavailable message
  // Parts: the table lists '1.69" IPS colour screen (ST7789, 240×280)' and no "1.3\" I²C OLED"
  // Shape: no "Neck gap" field
});
```

- [ ] **Step 2: Run** `npx vitest run tests/derive tests/ui tests/ai && npx playwright test flow`. Expected: FAIL.
- [ ] **Step 3: Implement.** Replace the Task 3 test helper's hand swap with `selectParts(features, "pod")`, and remove its cast. `heroProject` keeps working through the default `styleId`; Task 14 changes it.
- [ ] **Step 4: Run the same commands, then `npx vitest run`.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(app): the body picks the screen; features the body can't do are unavailable`.

### Task 7: Guide steps for the Pod and the voice parts

**Files:**
- Modify: `src/guide/steps.ts`, `src/guide/troubleshoot.ts`
- Test: `tests/guide/steps.test.ts`

**Interfaces:**
- Consumes: `STYLES[id].pieces`, `.nods`; the new parts.
- Produces: `buildGuide(p)` with these steps.
  - **New step ids:** `display` ("Mount the screen" on the Pod), `wire-amp-max98357a` ("Wire the speaker"), `wire-mic-inmp441` ("Wire the microphone").
  - **Scene pieces** come from `STYLES[styleId].pieces`.
  - **The Pod's prep step** drops the neck sentence and says "Check the back plate sits flush in the back opening."
  - **The colour screen's wiring warning:** "On this screen SCL and SDA are the SPI clock and data, not I²C. VCC goes to 3V3."
  - **The speaker step:**
    - adds "Screw the speaker's two wires into the amplifier's + and − terminals.";
    - adds "Press the speaker into the round grille on the right side, cone facing out. A dab of hot glue holds it.";
    - warns: "VIN goes to 5V; the speaker sounds weak on 3V3."
  - **The microphone step:** "Fit the microphone behind the small hole on the right side, its sound hole facing the hole. L/R goes to GND."
  - **`testsFor`** adds:
    - with speech: "Did it play a chime when it started?";
    - with voice: "Hold the button and ask “What time is it?”. Did it answer?" Its fixes include "Check the bot is on Wi-Fi" and "Install again while you're online, so the bot gets its voice key."

- [ ] **Step 1: Write the failing tests.**

```ts
it("the pod has its own steps: no neck or servo, screen before the back plate", () => {
  const steps = buildGuide(podProject(["clock", "reminders", "face", "speech", "voice"]));
  expect(steps.map((s) => s.title)).toEqual([
    "Check your kit", "Prepare the printed pieces", "Mount the ESP32 board", "Mount the screen", "Wire the screen",
    "Wire the speaker", "Wire the microphone", "Wire the button", "Install the software", "Connect to Wi-Fi", "Close the shell", "Test it",
  ]);
  expect(steps.some((s) => /neck|servo|hinge/i.test(s.instructions.join(" ")))).toBe(false);
  for (const s of steps) for (const piece of s.scene.pieces) expect(["body", "back"]).toContain(piece);
  expect(steps.find((s) => s.id === "wire-ips-1.69-st7789")!.warning).toMatch(/SPI clock and data, not I²C/);
});
it("a cube with voice wires the speaker and microphone and has no buzzer step", () => {
  const titles = buildGuide(project(["clock", "face", "nod", "voice"])).map((s) => s.title);
  expect(titles).toEqual(expect.arrayContaining(["Wire the speaker", "Wire the microphone"]));
  expect(titles).not.toContain("Wire the buzzer");
});
it("voice adds the ask-the-time check", () => {
  expect(testsFor(project(["voice"])).map((t) => t.question)).toContain("Hold the button and ask “What time is it?”. Did it answer?");
});
```

  The existing desk-bot section and title tests stay unchanged. Use the field name `testsFor` already returns; `question` above stands for it.

- [ ] **Step 2: Run** `npx vitest run tests/guide`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the same command.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(guide): pod build steps; speaker and microphone wiring and checks`.

### Task 8: Firmware settings core, host round-trip and start-up line

**Files:**
- Modify: `firmware/poiara/settings_core.h`, `firmware/poiara/settings.h`, `firmware/poiara/poiara.ino`, `tests/firmware/host/settings_host.cpp`, `tests/firmware/universal.test.ts`, `scripts/build-firmware.ts`, `scripts/setup-toolchain.sh`, `.github/workflows/deploy.yml` (FQBN only)
- Regenerate: `public/landing/*.json` (the mesh hash covers `poiara.ino`)

**Interfaces:**
- Consumes: the Task 3 format and `startupLine`.
- Produces (plain C++ in `settings_core.h`, ArduinoJson only, no Arduino.h):
  - The `Feature` enum appends `F_SPEECH, F_VOICE`; `FEATURE_NAMES` appends `"speech", "voice"`.
  - `enum Display : uint8_t { D_NONE, D_OLED, D_IPS }`.
  - `struct TftPins { int sck, mosi, cs, dc, rst, bl; }`, `struct AmpPins { int bclk, lrc, din; }`, `struct MicPins { int sck, ws, sd; }`. A missing group is all −1.
  - `Settings` gains `char body[16]`, `Display display`, `TftPins tft`, `AmpPins amp`, `MicPins mic`, `char server[96]`, `char device[48]`.
  - `bool settingsFromJson(const char* json, size_t len, Settings* out)`. When `display` is absent but `sda >= 0`, the display is `D_OLED`, so older images still work.
  - `size_t settingsToJson(const Settings& s, char* out, size_t cap)`. It writes back exactly the fields that are fitted.
  - `void startupLine(const Settings* s, const char* version, char* out, size_t cap)`, where `s == nullptr` means unset.
- `settings.h`: `load_settings()` and `save_settings()` call these, and nothing else touches JSON.
- `poiara.ino`:
  - `#ifndef POIARA_VERSION` / `#define POIARA_VERSION "dev"`;
  - `setup()` prints the start-up line with `Serial.println` right after `load_settings()`.
- `build-firmware.ts`:
  - passes `--build-property "compiler.cpp.extra_flags=-DPOIARA_VERSION=\"<short sha>\""`;
  - uses the FQBN with `PSRAM=opi`.
- `setup-toolchain.sh` adds `LovyanGFX@<version current on the day>`.

- [ ] **Step 1: Write the failing tests** (`tests/firmware/universal.test.ts`).
  - The host build adds `-I ${ARDUINOJSON_SRC ?? ~/Arduino/libraries/ArduinoJson/src}`. It's skipped when g++ or that folder is missing.
  - `settings_host <in> [<out>]` prints `ok <startup line>` or `unset <startup line>`. With `<out>`, it re-encodes through `settingsToJson`, which is the path `save_settings()` takes.

```ts
it.skipIf(!hasHost)("the C++ start-up line matches startupLine() for cube, pod and unset images", () => {
  for (const s of [settingsFor(project(["clock", "face", "nod"])), settingsFor(podProject(["clock", "face", "speech", "voice"]), { device: "d".repeat(43), server: "https://x.workers.dev" })])
    expect(runHost(encodeSettings(s))).toBe(`ok ${startupLine(s, "dev")}`);
  expect(runHost(new Uint8Array(4096).fill(0xff))).toBe(`unset ${startupLine(null, "dev")}`);
});
it.skipIf(!hasHost)("saving on the bot keeps every field: C++ re-encode decodes to the same settings", () => {
  const s = settingsFor(podProject(["clock", "face", "speech", "voice"]), { timeZone: "Europe/London", device: "d".repeat(43), server: "https://x.workers.dev" });
  expect(decodeSettings(runHostRoundTrip(encodeSettings(s)))).toEqual(s);
});
it.skipIf(!hasHost)("an old image with no display field still drives the OLED", () => { /* raw v1 JSON with sda 8: line ends "display on GPIO8/9" */ });
it("the version is compiled in and the FQBN enables PSRAM", () => {
  expect(readFileSync(join(DIR, "poiara.ino"), "utf8")).toMatch(/#ifndef POIARA_VERSION/);
  expect(readFileSync("scripts/build-firmware.ts", "utf8")).toMatch(/PSRAM=opi[\s\S]*POIARA_VERSION|POIARA_VERSION[\s\S]*PSRAM=opi/);
});
```

  `hasHost` means g++ exists and the ArduinoJson folder exists. `runHost(bytes)` writes a temp file and returns trimmed stdout. `runHostRoundTrip(bytes)` passes an output path and returns its bytes. Keep the five existing corrupt, blank, long and v2 cases, now expecting `unset …` instead of `defaults sda=8`.

- [ ] **Step 2: Run** `npx vitest run tests/firmware`. Expected: FAIL.
- [ ] **Step 3: Implement**, then run `npm run landing:meshes` (the drift hash covers `poiara.ino`).
- [ ] **Step 4: Run** `npx vitest run tests/firmware tests/landing`. Expected: PASS; the compile test passes where arduino-cli exists.
- [ ] **Step 5: Commit** `feat(firmware): settings v1 optional fields, round-trip-safe saves, start-up line`.

### Task 9: Firmware screen, sound and the two-job button

**Files:**
- Create: `firmware/poiara/screen.h`, `firmware/poiara/mod_tft.h`, `firmware/poiara/mod_audio.h`, `firmware/poiara/mod_mic.h` (empty stubs)
- Modify: `firmware/poiara/mod_display.h`, `mod_face.h`, `mod_button.h`, `mod_buzzer.h`, `mod_nod.h`, `poiara.ino`
- Test: `tests/firmware/universal.test.ts`

**Interfaces:**
- Consumes: `S.display`, `S.tft`, `S.amp` (Task 8).
- Produces:
  - **`screen.h`:** `struct Screen { virtual int w(); virtual int h(); virtual bool color(); virtual void clear(); virtual void fillRoundRect(int x, int y, int w, int h, int r, uint16_t c); virtual void fillRect(...); virtual void fillCircle(...); virtual void text(int x, int y, const char* s, uint8_t size); virtual void flush(); }` and `Screen* screen` (null without a display).
  - **`mod_display.h`:** an `OledScreen` over U8g2 when `S.display == D_OLED`.
  - **`mod_tft.h`:** a `TftScreen` over an `LGFX_Sprite`. The `lgfx::Panel_ST7789` and `Bus_SPI` are configured at run time from `S.tft`: 240×280, `offset_y 20`, SPI2, 40 MHz.
  - **`mod_face.h`:** `draw_face(Screen&, int y0, int h, bool happy)`. It scales to the screen, adds coral cheeks (`0xFB8A`-ish RGB565 of `#e9603f`) when `screen->color()`, and draws a smile while `happy`.
  - **`face_smile()`** sets a 1.4 s happy window; it's the Pod's gesture.
  - **`mod_audio.h`:** `setup_audio()` (ESP_I2S `I2SClass` TX, `setPins(bclk, lrc, din)`, 16 kHz, 16-bit, mono), `play_wav(const uint8_t*, size_t)`, `play_file(const char* path)`, `tone_ms(int hz, int ms)` and `chime()`.
  - **`beep()`** routes to `tone_ms` when audio is on, otherwise to the buzzer. The alarm loop plays through the speaker when it's fitted.
  - **`gesture()`:** `nod_once()` when nod is on, otherwise `face_smile()`.
  - **`mod_button.h`:**
    - a press released before 400 ms calls `on_button()` (dismiss the alert, or `gesture()`);
    - at 400 ms with `S.has(F_VOICE)`, `talk_start()` is called, and `talk_stop()` on release (this task creates `mod_mic.h` with empty `talk_start()`/`talk_stop()`; Task 10 fills them in).
- At boot, a chime plays when audio is set up.

- [ ] **Step 1: Write the failing tests** (static checks plus the compile test).

```ts
it("one face module draws on either screen", () => {
  const face = readFileSync(join(DIR, "mod_face.h"), "utf8");
  expect(face).toMatch(/Screen&/);
  expect(face).not.toMatch(/u8g2\./);
  expect(readFileSync(join(DIR, "mod_tft.h"), "utf8")).toMatch(/Panel_ST7789/);
  expect(readFileSync(join(DIR, "mod_tft.h"), "utf8")).not.toMatch(/TFT_eSPI|#define\s+TFT_/);
});
it("the button tells a press from a 0.4 s hold", () => {
  expect(readFileSync(join(DIR, "mod_button.h"), "utf8")).toMatch(/\b400\b/);
});
it("the speaker replaces the buzzer for chimes", () => {
  expect(readFileSync(join(DIR, "mod_buzzer.h"), "utf8")).toMatch(/audioOn/);
});
```

- [ ] **Step 2: Run** `npx vitest run tests/firmware/universal.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Keep `mod_display.h`'s status and alert screens working through `Screen`.
- [ ] **Step 4: Run the same command.** Expected: PASS, and the compile test passes where arduino-cli exists. If `poiara.ino` or `mod_nod.h` changed, run `npm run landing:meshes` and `npx vitest run tests/landing`.
- [ ] **Step 5: Commit** `feat(firmware): colour screen via LovyanGFX, one face module, speaker chimes, press-or-hold button`.

### Task 10: Firmware voice and spoken reminders

**Files:**
- Create: `firmware/poiara/net.h`, `firmware/poiara/mod_voice.h`, `firmware/poiara/mod_speech.h`
- Modify: `firmware/poiara/mod_mic.h`, `firmware/poiara/mod_reminders.h`, `mod_web.h`, `poiara.ino`
- Test: `tests/firmware/universal.test.ts`

**Interfaces:**
- Consumes: `S.server`, `S.device`, `S.mic`, `play_wav`, `play_file`, `chime` (Task 9); the worker routes (Task 12).
- Produces:
  - **`net.h`:** `bool post_bot(const char* path, const char* type, const uint8_t* body, size_t n, const char* extraHeaders, uint8_t** out, size_t* outLen, int* status)`. It uses `NetworkClientSecure` with the core's CA bundle, `Authorization: Bot <S.device>`, and a 15 s timeout; replies go to PSRAM.
  - **`mod_mic.h`:** `talk_start()` and `talk_stop()`. The recording is I²S RX (`I2SClass`, pins from `S.mic`, 16 kHz, 16-bit, mono, left slot) into a PSRAM buffer, capped at 8 s, then given a 44-byte WAV header.
  - **`mod_voice.h`:** `voice_send(const uint8_t* wav, size_t n)`.
    - It posts to `/api/voice` with headers `X-Poiara-Time: HH:MM` (local time) and `X-Poiara-Next: <base64url of "HH:MM text">` (omitted when there's no reminder).
    - It parses `{intent, args, say, audio?, audioUrl?}`, then plays `audio` (base64 WAV) or fetches `audioUrl` once and caches it as `/cant.wav`.
    - It performs the intent: `remind` → `reminder_add(h, m, text, false)`; `cancel_last` → `reminder_cancel_last()`; `say_hi` → `gesture()`; `time` and `next_reminder` → speak only. It shows `say` on the screen.
    - With no Wi-Fi, server or key, it shows "Voice needs Wi-Fi and an install from Poiara."
  - **`mod_speech.h`:**
    - `speech_path(const char* text)` returns `/t/<crc32 hex>.wav`.
    - `speech_fetch(const char* text)` POSTs `/api/tts` and writes SPIFFS. On failure it does nothing, and the reminder falls back to chime-only.
    - `speech_play(const char* text)` plays the chime, then the cached file if it exists.
    - `SPIFFS.begin(true)` runs only when speech is on.
  - **`mod_reminders.h`:**
    - `reminder_add(h, m, text, repeat)` is used by the web form and voice, and calls `speech_fetch` when speech is on;
    - `reminder_cancel_last()` removes the most recently added reminder;
    - `alert_start` calls `speech_play` when speech is on.
- When voice is on, `setup_clock()` and `setup_reminders()` also run (voice depends on reminders in the catalog anyway).

- [ ] **Step 1: Write the failing tests** (static checks; the compile test runs too).

```ts
it("voice uses the bot key, validates TLS and never keeps audio", () => {
  const net = readFileSync(join(DIR, "net.h"), "utf8");
  expect(net).toMatch(/Authorization/);
  expect(net).toMatch(/Bot /);
  expect(net).not.toMatch(/setInsecure/);
  expect(net).toMatch(/setCACertBundle|CACertBundle/);
  const mic = readFileSync(join(DIR, "mod_mic.h"), "utf8");
  expect(mic).toMatch(/16000/);
  expect(mic).toMatch(/8\s*\*\s*16000|MAX_TALK_MS\s*=\s*8000/);
  expect(mic).not.toMatch(/SPIFFS\.open/); // recordings never touch flash
});
it("spoken reminders are cached in SPIFFS, which Install never writes", () => {
  expect(readFileSync(join(DIR, "mod_speech.h"), "utf8")).toMatch(/SPIFFS/);
  expect(readFileSync(join(DIR, "partitions.csv"), "utf8")).toMatch(/^spiffs,\s*data,\s*spiffs,\s*0x311000/m);
});
it("only the five voice intents are handled", () => {
  const v = readFileSync(join(DIR, "mod_voice.h"), "utf8");
  for (const i of ["remind", "time", "next_reminder", "cancel_last", "say_hi"]) expect(v).toContain(`"${i}"`);
});
```

- [ ] **Step 2: Run** `npx vitest run tests/firmware/universal.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** If `poiara.ino` changed, regenerate the landing meshes as in Task 8.
- [ ] **Step 4: Run** `npx vitest run tests/firmware tests/landing`. Expected: PASS, and the compile test passes where arduino-cli exists (the app image stays under 0x300000; `makeManifest` enforces it).
- [ ] **Step 5: Commit** `feat(firmware): push-to-talk voice and spoken reminders cached on the bot`.

### Task 11: Device keys: `POST /api/bots`

**Files:**
- Create: `worker/src/bots.ts`, `worker/migrations/0004_bots.sql`
- Modify: `worker/src/index.ts` (one route), `worker/src/env.ts`
- Test: `tests/worker/bots.test.ts`

**Interfaces:**
- Consumes: `guardJson`, `allow`, `visitorKey`, `clientIp` (existing).
- Produces:
  - `BOTS_LIMIT = { perVisitor: 5, site: 100 }`, both per day.
  - `hashKey(key: string): Promise<string>`, SHA-256 hex.
  - `handleBots(req, env, deps?: { now?: number; random?: (n: number) => Uint8Array }): Promise<Response>`. The body is `{ name?: string }` (trimmed to 24). It returns 200 `{ id, key }`, with `id = crypto.randomUUID()` and `key` 43 base64url characters. Over a limit, it returns 429 `{ error: "slow down" }`; when D1 throws, 500 `{ error: "unavailable" }`.
  - `botFromAuth(req, db, now?): Promise<{ id: string } | null>`. It reads `Authorization: Bot <key>`, looks the hash up, and sets `last_seen`.
  - The migration is the contract's table, verbatim, written as `CREATE TABLE IF NOT EXISTS bots(...)`: track D's `0005` also creates it if missing, so a local database that ran D's branch first must not fail on `0004`.

- [ ] **Step 1: Write the failing tests.**

```ts
it("issues a 43-character key and stores only its hash", async () => {
  const db = fakeD1();
  const r = await handleBots(req("/api/bots", {}), env(db));
  const { id, key } = await r.json();
  expect(key).toMatch(/^[A-Za-z0-9_-]{43}$/);
  const row = db.raw.prepare("SELECT * FROM bots WHERE id = ?").get(id) as Record<string, string>;
  expect(row.key_hash).toBe(await hashKey(key));
  expect(JSON.stringify(row)).not.toContain(key);
});
it("allows 5 new bots per visitor per day, then 429", async () => { /* 6th from 1.2.3.4 → 429 {error:"slow down"}; a 7th from 5.6.7.8 → 200 */ });
it("caps new bots at 100 a day site-wide", async () => { /* 101 calls from distinct ips → last is 429 */ });
it("finds a bot by its key and refuses a wrong one", async () => {
  const { key } = await (await handleBots(req("/api/bots", {}), env(db))).json();
  expect(await botFromAuth(new Request(ORIGIN, { headers: { authorization: `Bot ${key}` } }), db as never)).not.toBeNull();
  expect(await botFromAuth(new Request(ORIGIN, { headers: { authorization: "Bot nope" } }), db as never)).toBeNull();
  expect(await botFromAuth(new Request(ORIGIN), db as never)).toBeNull();
});
it("refuses another site's origin", async () => { /* origin evil → 403 */ });
```

- [ ] **Step 2: Run** `npx vitest run tests/worker/bots.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx vitest run tests/worker`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(worker): device keys for bots, stored as hashes`.

### Task 12: Voice and speech routes

**Files:**
- Create: `worker/src/ai.ts`, `worker/src/intent.ts`, `worker/src/voice.ts`, `worker/src/tts.ts`, `scripts/make-canned-voice.ts`
- Modify: `worker/src/index.ts` (two routes), `worker/src/env.ts` (`AI?: AiLike`), `worker/wrangler.jsonc` (`"ai": { "binding": "AI" }`), `.github/workflows/deploy.yml` (one step), `DEPLOY.md` (one paragraph)
- Test: `tests/worker/voice.test.ts`, `tests/worker/intent.test.ts`

**Interfaces:**
- Consumes: `botFromAuth` (Task 11), `allow`, `MessagesLike` (`src/ai/mapPrompt.ts`).
- Produces:
  - **`ai.ts`:**
    - `type AiLike = { run(model: string, input: unknown): Promise<unknown> }`;
    - `STT_MODEL = "@cf/openai/whisper-large-v3-turbo"` and `TTS_MODEL = "@cf/deepgram/aura-1"`;
    - `transcribe(ai, wav: Uint8Array): Promise<string>`, whose input is `{ audio: base64 }`;
    - `speak(ai, text): Promise<Uint8Array>`, whose input is `{ text, encoding: "linear16", container: "wav", sample_rate: 16000 }`. It accepts a `ReadableStream`, a `Uint8Array` or `{ audio: base64 }`, and checks the result starts with `RIFF`.
  - **`intent.ts`:**
    - `type Intent = { intent: "remind"; args: { time: string; text: string } } | { intent: "time" | "next_reminder" | "cancel_last" | "say_hi" | "unknown"; args: Record<string, never> }`.
    - `resolveTime(h: number, m: number, ampm: "am" | "pm" | null, now: string): string | null`. It returns `null` when h > 23 or m > 59. With no am/pm and h ≤ 12, it picks whichever of `h:mm` and `h+12:mm` comes next after `now` (12 means 12:00 or 00:00).
    - `intentRules(transcript, now): Intent` handles "remind me at <h>[:mm] [am|pm] to <text>", "what time", "next reminder", "cancel", and "say hi"/"hello"; anything else is `unknown`.
    - `interpretCommand(transcript, now, messages: MessagesLike | null): Promise<Intent>`. It uses Claude with the Global Constraints parameters and the schema `{intent: enum(6), hour: integer|null, minute: integer|null, ampm: "am"|"pm"|null, text: string|null}`, normalised through `resolveTime`. On any failure it falls back to the rules.
    - `sayFor(i: Intent, ctx: { now: string; next: string | null }): string`. Exact copy:
      - remind: "Okay, I'll remind you at 3:00 PM to stretch."
      - time: "It's 2:05 PM."
      - next_reminder: "Your next reminder is at 3:00 PM: stretch." or "You have no reminders."
      - cancel_last: "Okay, I've cancelled your last reminder."
      - say_hi: "Hi there!"
      - unknown: "Sorry, I can only do reminders and the time." When the time didn't resolve: "Sorry, I didn't catch the time."
  - **`voice.ts`:** `handleVoice(req, env, deps?: { messages?: MessagesLike; now?: number })`, constants `VOICE_LIMIT = { perBot: 30, site: 300 }` and `MAX_WAV = 44 + 8 * 16000 * 2`. The checks run in this order:
    1. POST only (405);
    2. `content-type: audio/wav` (415);
    3. `botFromAuth` (401 `{error:"unknown bot"}`);
    4. size (413 `{error:"too long"}`);
    5. a WAV header that is PCM, mono, 16000 Hz, 16-bit (400 `{error:"16 kHz mono WAV only"}`);
    6. limits (429 + `CANNED`);
    7. STT, intent and TTS (an AI throw gives 503 + `CANNED`; a TTS throw after the intent gives 200 without `audio`);
    8. 200 `{ intent, args, say, audio }`.
    - `X-Poiara-Time` is required (400 without it); `X-Poiara-Next` is optional.
  - `CANNED = { intent: "unknown", args: {}, say: "I can't talk right now, try again tomorrow.", audioUrl: "/voice/cant-talk.wav" }`.
  - **`tts.ts`:** `handleTts(req, env, deps?)` with `TTS_LIMIT = 50`/bot/day.
    - It uses `guardJson` (4 KB) and requires the bot key (401).
    - `text` must be a string of 1 to 200 characters (400).
    - Over the limit it returns 429 `{error:"limit"}`; an AI throw gives 503 `{error:"unavailable"}`; otherwise 200 `audio/wav`.
  - **`scripts/make-canned-voice.ts <out>`:** calls `https://api.cloudflare.com/client/v4/accounts/$CLOUDFLARE_ACCOUNT_ID/ai/run/@cf/deepgram/aura-1` with the canned text and writes the WAV.
    - Export `cannedRequest(accountId)` for the test.
    - The deploy job runs it into `out/voice/cant-talk.wav` before `wrangler deploy`. When the call fails (a token without Workers AI permission), it prints a `::notice::` and continues; the bot then shows the text and plays a chime.
    - `DEPLOY.md` says the token needs "Workers AI: Read".

- [ ] **Step 1: Write the failing tests.**

```ts
// tests/worker/intent.test.ts
it.each([
  ["remind me at 3 to stretch", "14:05", { intent: "remind", args: { time: "15:00", text: "stretch" } }],
  ["remind me at 3 to stretch", "16:00", { intent: "remind", args: { time: "03:00", text: "stretch" } }],
  ["remind me at 7:30 am to call mum", "08:00", { intent: "remind", args: { time: "07:30", text: "call mum" } }],
  ["what time is it", "10:00", { intent: "time", args: {} }],
  ["what's my next reminder", "10:00", { intent: "next_reminder", args: {} }],
  ["cancel that", "10:00", { intent: "cancel_last", args: {} }],
  ["say hi", "10:00", { intent: "say_hi", args: {} }],
  ["play some jazz", "10:00", { intent: "unknown", args: {} }],
])("rules: %s at %s", (t, now, want) => expect(intentRules(t, now)).toEqual(want));
it("an impossible hour from Claude becomes unknown with the didn't-catch line", async () => {
  const i = await interpretCommand("remind me at 25 to x", "10:00", fakeClaude({ intent: "remind", hour: 25, minute: 0, ampm: null, text: "x" }));
  expect(i.intent).toBe("unknown");
  expect(sayFor(i, { now: "10:00", next: null })).toBe("Sorry, I didn't catch the time.");
});
it("12 without am/pm resolves to the next noon or midnight", () => {
  expect(resolveTime(12, 0, null, "09:00")).toBe("12:00");
  expect(resolveTime(12, 0, null, "13:00")).toBe("00:00");
});
// tests/worker/voice.test.ts helpers:
// - wav({seconds, rate = 16000}) builds a PCM WAV;
// - voiceReq(body, key?) posts audio/wav with "Authorization: Bot <key>" and "X-Poiara-Time: 14:05" (the key comes from handleBots);
// - envWithAi(ai) is env() plus AI;
// - fakeClaude(obj) is a MessagesLike that returns obj as structured text, the same pattern as CLAUDE_OK in worker.test.ts.
// The fake AI's run() returns {text} for STT_MODEL and a small RIFF for TTS_MODEL.
it("answers the five commands with say and audio", async () => { /* for each transcript: 200, body.intent as expected, base64 audio decodes to "RIFF…" */ });
it("refuses a bad key with 401 and a non-WAV body with 415", async () => {});
it("refuses audio over 8 s with 413 and the wrong format with 400", async () => {
  expect((await handleVoice(voiceReq(wav({ seconds: 8.1 })), e)).status).toBe(413);
  expect((await handleVoice(voiceReq(wav({ rate: 44100, seconds: 1 })), e)).status).toBe(400);
});
it("the 31st request from one bot gets the canned clip", async () => {
  // 30 × 200, then 429 with body { say: "I can't talk right now, try again tomorrow.", audioUrl: "/voice/cant-talk.wav" }; AI.run not called on the 31st
});
it("caps voice at 300 a day site-wide", async () => {});
it("Workers AI failing gives the canned clip, never a bare 500", async () => {
  const r = await handleVoice(voiceReq(wav({ seconds: 1 })), envWithAi({ run: async () => { throw new Error("4006: daily free allocation exceeded"); } }));
  expect(r.status).toBe(503);
  expect(await r.json()).toMatchObject({ audioUrl: "/voice/cant-talk.wav" });
});
it("never logs the transcript", async () => { /* spies on console.log/info/warn/error: no call contains "stretch" */ });
it("tts: ≤200 characters, 50 a day, wav back", async () => { /* 201 chars → 400; 51st → 429 {error:"limit"}; ok → 200 content-type audio/wav */ });
it("tts: AI failure is 503 so the bot falls back to the chime", async () => {});
it("the canned clip request names the aura model and the exact sentence", () => {
  const r = cannedRequest("acc");
  expect(r.url).toBe("https://api.cloudflare.com/client/v4/accounts/acc/ai/run/@cf/deepgram/aura-1");
  expect(JSON.parse(r.body).text).toBe("I can't talk right now, try again tomorrow.");
});
```

- [ ] **Step 2: Run** `npx vitest run tests/worker`. Expected: FAIL.
- [ ] **Step 3: Implement.** Then check that `npm run worker:dev` still starts with no Cloudflare login, because the e2e suite and CI depend on it. If wrangler refuses to start because of the `ai` binding, move the binding into `env.production` in `wrangler.jsonc`, and add `--env production` to the deploy job's `wrangler deploy`. Record which way it went in `DEPLOY.md`.
- [ ] **Step 4: Run** `npx vitest run tests/worker && npx wrangler deploy --dry-run -c worker/wrangler.jsonc --outdir .wrangler-dry`. Expected: PASS, and the bundle builds.
- [ ] **Step 5: Commit** `feat(worker): voice commands and speech with Workers AI and Claude, per-bot limits`.

### Task 13: Install reads the bot's key back

**Files:**
- Modify: `src/flash/flasher.ts`, `src/firmware/install.ts`, `src/ui/guide/GuidePlayer.tsx` (Install panel note only)
- Test: `tests/flash/flasher.test.ts`, `tests/firmware/install.test.ts`, `tests/e2e/guide.spec.ts`

**Interfaces:**
- Consumes: `SETTINGS_OFFSET`, `SETTINGS_SIZE`, `decodeSettings`, `settingsFor` with `{ server, device }` (Task 3); `POST /api/bots` (Task 11).
- Produces:
  - `LoaderLike.readFlash(addr: number, size: number): Promise<Uint8Array>` (esptool-js `ESPLoader.readFlash`). The `__poiaraTestLoader` seam must implement it.
  - `type FlashIO = { readFlash(addr: number, size: number): Promise<Uint8Array> }`.
  - `flash(images: FlashImage[] | ((io: FlashIO) => Promise<FlashImage[]>), onProgress, deps?)`: when given a function, it's called after `main()` and before `writeFlash`.
  - `wantsDevice(p: ProjectDoc): boolean`, true when speech or voice is enabled.
  - `requestDeviceKey(fetchFn, name: string): Promise<{ id: string; key: string } | null>`.
  - `type InstallResult = { device: "kept" | "new" | "none" }`.
  - `installFirmware(project, onProgress, opts?: { fetchFn?; deps?; timeZone?; origin?: string }): Promise<InstallResult>`:
    - read the settings partition; a read error counts as blank;
    - keep its `device` if present, whatever the design;
    - otherwise, if `wantsDevice`, request one; a failure gives `"none"`;
    - encode with `server: origin ?? location.origin` when there's a device;
    - then write.
  - **GuidePlayer:** when the result is `"none"` and `wantsDevice(project)`, show "Voice needs one more step: install again while you're online."

- [ ] **Step 1: Write the failing tests.**

```ts
it("reads the settings partition before writing, on the same connection", async () => { /* recorder logs ["main","read 0x310000 4096","write"] in that order */ });
it("keeps the bot's existing key on reinstall and never asks for a new one", async () => {
  const old = encodeSettings({ ...settingsFor(project(["clock"])), device: "K".repeat(43) });
  const calls: string[] = [];
  const res = await installFirmware(project(["clock", "speech"]), () => {}, { fetchFn: server(m, calls), deps: recorder({ flash: old }).deps, origin: ORIGIN });
  expect(res.device).toBe("kept");
  expect(calls).not.toContain("/api/bots");
  expect(decodeSettings(written(0x310000))!.device).toBe("K".repeat(43));
});
it("keeps an existing key even when voice is now off", async () => { /* design ["clock"], partition has device → written settings still have it, device "kept" */ });
it("asks for a key only when speech or voice is on and none is found", async () => {
  // blank partition + ["clock"] → no /api/bots call, device "none", written settings have no device
  // blank partition + ["voice"] → one /api/bots call, device "new", written settings have that key and server ORIGIN
});
it("a failed read or a failed key request never stops the install", async () => {
  // readFlash throws → install completes; /api/bots 429 → device "none", writes still at [0x0, 0x8000, 0x10000, 0x310000]
});
it("the key never reaches the project or localStorage", async () => {
  // after a "new" install: JSON.stringify(project) and every localStorage value don't contain the key
});
// tests/e2e/guide.spec.ts: the __poiaraTestLoader fake gains readFlash (returns 4096 × 0xFF); the install still records [0x0, 0x8000, 0x10000, 0x310000]
```

- [ ] **Step 2: Run** `npx vitest run tests/flash tests/firmware/install.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the same command, then** `npx playwright test guide`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(install): reuse the bot's device key; ask for one only when needed`.

### Task 14: The Pod on the landing page

**Files:**
- Modify: `src/landing/meshData.ts`, `src/landing/buildLandingMesh.ts`, `src/landing/StoryHero.tsx`
- Create: `public/landing/pod.json` (by `npm run landing:meshes`; the other two are regenerated too)
- Test: `tests/landing/meshes.test.ts`, `tests/e2e/landing.spec.ts`

**Interfaces:**
- Consumes: `STYLES.pod`, `allowedFeatures`, `selectParts(features, styleId)`, `buildPieces` (Partial solids).
- Produces:
  - `heroProject(styleId)` uses `allowedFeatures(styleId, HERO_FEATURES)` and `selectParts(…, styleId)`. Its params are `HERO_PARAMS` for the cube and the TV, and `{ ...STYLES.pod.defaults, color: "#e9603f" }` for the Pod.
  - `heroPieces(styleId): HeroPieceName[]` is `["body", "head", "neck", "back"]` for the nodding styles and `["body", "back"]` for the Pod.
  - `LandingMesh.pieces: Partial<Record<HeroPieceName, …>>`.
  - **StoryHero:**
    - the body switch lists Pod (from `STYLE_IDS`);
    - the face texture goes on the display placement (category `display`), whichever part it is;
    - when `!STYLES[style].nods`, a gesture leaves the pivot still and sets the face's `happy` for `NOD_MS`;
    - the root's `data-gesture` is set to `"smile"` or `"nod"` when a gesture starts;
    - the "pieces" fact counts the mesh's pieces;
    - `TAGGED` adds the colour screen, labelled `1.69" colour screen`.

- [ ] **Step 1: Write the failing tests.**

```ts
// meshes.test.ts: describe.each(STYLE_IDS) "prebuilt mesh %s"
expect(Object.keys(committed.pieces).sort()).toEqual([...heroPieces(s)].sort());
// for "pod" that is ["back", "body"]
it.each(STYLE_IDS)("fit every part in %s", (s) => expect(checkFit(heroProject(s).parts, s, heroProject(s).shell.params)).toEqual([]));
it("the pod hero has no servo and uses the colour screen", () => {
  const ids = heroProject("pod").parts.map((p) => p.partId);
  expect(ids).toContain("ips-1.69-st7789");
  expect(ids).not.toContain("servo-sg90");
});
// the "same place for every style" test iterates NODDING_STYLES only
// tests/e2e/landing.spec.ts
test("the Pod smiles instead of nodding", async ({ page }) => {
  // click Body → "Pod": aria-pressed="true"; hover the hero button; the story root gets data-gesture="smile"
  // then Body → "Rounded cube", hover: data-gesture="nod"
});
```

- [ ] **Step 2: Run** `npx vitest run tests/landing`. Expected: FAIL (`public/landing/pod.json` is missing).
- [ ] **Step 3: Implement**, then run `npm run landing:meshes`. Expected: three files, each well under the 24 MiB asset limit.
- [ ] **Step 4: Run** `npx vitest run tests/landing && npx playwright test landing`. Expected: PASS. Then run the whole suite: `npx vitest run && npx playwright test`, and `npm run build && E2E_STATIC=1 npx playwright test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(landing): the Pod body, which smiles instead of nodding`.

---

**Not in this plan (owner, by hand):**
- Print a Pod and build it with the colour screen. Install, watch the log, add a reminder and hear it, and ask "What time is it?".
- Give the Cloudflare API token "Workers AI: Read" so the deploy can make the canned clip.
- Check the 1.69" module's real outline and visible-area offsets with calipers, and adjust `ips-1.69-st7789` if they differ.
