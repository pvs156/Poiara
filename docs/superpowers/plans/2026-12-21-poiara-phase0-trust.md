# Phase 0 Trust Fixes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix every place an independent review found Poiara telling a builder something untrue or losing what they did, and label every untested design honestly.

**Architecture:** Each fix is small and local:
- **Firmware:** the audio length and the servo range.
- **Export:** pieces and print settings come from the real built pieces.
- **Troubleshooting:** step references resolve through this design's guide.
- **Guide progress:** stamped by a fingerprint of each step's content; test answers persisted.
- **Readiness:** one pure function shown in the header, Export, guide and pack.
- **Voice:** disclosure copy in the catalogue and guide.

**Tech Stack:** Next 16 static export, React 19, TypeScript, zod 4, zustand, Arduino ESP32 core with host-compiled C++ tests, vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-21-poiara-phase0-trust-design.md`, including its section "Calls made after the builder check".

## Global Constraints

**Branch and repo rules:**
- Branch `feat/phase0-trust`, from `feat/auto-placement`.
- Never push or merge.
- No person or client names, and no Co-Authored-By or "Generated with Claude" lines.
- Never run `npm install` with scripts.

**Readiness copy (verbatim):**
- Experimental: "Experimental — this combination hasn't been built and tested yet. The parts, print and wiring come from datasheets; check fit as you go."
- Invalid: "Not ready — fix the issues on the Bot tab first."
- Draft: "Draft — describe your bot to start."
- Tested: "Tested — this combination has been built and checked."

**Tested rule:**
- `TESTED_CONFIGS: { styleId: StyleId; features: FeatureId[]; parts: PartId[] }[]` starts empty.
- A design matches only if its body style, sorted features and sorted part ids are all equal to an entry's.

**Servo:**
- The safe servo range is 70–110 (90 ± `NOD_RANGE.max` 20).
- min > max after clamping are swapped. Equal values are allowed.

**Built status never moves:**
- `isBuilt`, `layout` and the chat summary read `guide.completed` as stored.
- Stamps affect only what the guide shows.

**Settings and schema:**
- The settings format stays version 1.
- New `ProjectDoc` fields are optional.

**Worker bundle guard:** `tests/worker/bundle.test.ts` stays green, so the catalog, derive, guide, chat, geometry and model helpers never import the store or `src/ui`.

## Review Focus

1. **A bot ticked to "flash" whose design then changes keeps counting as built, even when the flash step's tick is hidden.** Pinned in Task 5.
2. **A WAV whose `data` chunk sits after a `LIST` chunk past byte 256 still plays fully from storage.** Pinned in Task 1.
3. **A saved settings image from an older bot with `nod` 0/180 loads as 70/110**, both in the app's decoder and in the firmware parser. Pinned in Task 2.
4. **A design exported, changed and exported again** gets piece counts and print settings for the new pieces, not the old. Pinned in Task 3.
5. **A Test step answered "No", left and reopened, still shows the No and its fixes,** and Done stays disabled. Pinned in Task 5.

---

### Task 1: Saved spoken reminders play in full

**Files:**
- Modify: `firmware/poiara/mod_audio.h`
- Test: a host test beside `tests/firmware/host/settings_host.cpp`, compiled the same way, plus `tests/firmware/universal.test.ts`

**Interfaces:**
- Produces:
  - `size_t wav_data(const uint8_t* d, size_t n, size_t* len, bool clampToBuffer)`.
    - Returns the offset of the sample data. Sets `*len` to the declared data size.
    - When `clampToBuffer` is true, the length is limited to the bytes in `d`.
  - `play_wav` passes `true`.
  - `play_file`:
    - reads enough of the header to find the `data` chunk, either in a loop or a larger buffer, so `LIST` and other chunks before `data` are skipped;
    - passes `false`;
    - limits the length to the file's real size minus the data offset;
    - streams it in 1 KB blocks.

- [ ] **Step 1: Write the failing host tests.**
  - A 1 s, 16 kHz, mono, 16-bit WAV file gives a play length of 32,000 bytes.
  - A file whose header claims 64,000 bytes but holds 32,000 plays 32,000.
  - A WAV with a 300-byte `LIST` chunk before `data` plays 32,000.
  - A stereo or 8 kHz WAV plays 0.
  - Test through a host-testable helper that takes the file bytes and returns the computed play length. Keep Arduino `File` out of the helper.
- [ ] **Step 2: Run** `npx vitest run tests/firmware/universal.test.ts`. Expected: FAIL (32,000 vs about 200).
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the same command, including the ESP32 compile. Expected: PASS.
- [ ] **Step 5: Commit** `fix(firmware): saved spoken reminders play in full`.

### Task 2: The servo stays in the checked range

**Files:**
- Modify:
  - `src/firmware/settings.ts`: export the constants; clamp in `settingsFor` and `decode`.
  - `firmware/poiara/settings_core.h`: the constants and the clamp on parse.
  - `firmware/poiara/mod_nod.h`, `firmware/poiara/mod_web.h`: the clamp and the form limits.
- Test: `tests/firmware/settings.test.ts`, the host test, `tests/firmware/universal.test.ts`

**Interfaces:**
- Produces:
  - TS `SERVO_SAFE = { min: 70, max: 110 }`, derived from `NOD_RANGE` and asserted equal to it in a test.
  - `clampNod(n: { min: number; max: number; every: number })`: clamps to `SERVO_SAFE` and swaps when min > max.
  - C++ `SERVO_SAFE_MIN 70`, `SERVO_SAFE_MAX 110` and `clamp_nod(NodCfg&)` in `settings_core.h`, used by the parser, `mod_nod.h` and the web handler.
  - The web form fields use `min=70 max=110`.

- [ ] **Step 1: Write the failing tests.**
  - TS: `settingsFor` never emits nod outside 70–110.
  - **Review Focus 3, TS:** `decode` of an image with nod 0/180 gives 70/110, and 120/60 gives 70/110 after the swap.
  - Host:
    - parsing `{"nod":{"min":0,"max":180,"every":0}}` gives 70/110;
    - `{"nod":{"min":100,"max":80}}` gives 80/100;
    - the web handler's clamp maps 0..180 into 70..110.
  - The TS constant equals 90 ± `NOD_RANGE.max`, and the C++ constants equal the TS ones (host test prints them).
- [ ] **Step 2: Run** `npx vitest run tests/firmware`. Expected: FAIL.
- [ ] **Step 3: Implement.** The Pod has no nod, so it is unchanged.
- [ ] **Step 4: Run** the same command plus the ESP32 compile. Expected: PASS.
- [ ] **Step 5: Commit** `fix(firmware): the servo can't leave the range the body was checked for`.

### Task 3: The export lists only real pieces

**Files:**
- Modify: `src/export/buildPack.ts` (`PRINT_SETTINGS`, `buildPack`), `src/ui/steps/Export.tsx`
- Test: `tests/export/buildPack.test.ts` (or the existing export test file)

**Interfaces:**
- Consumes: `BuiltPiece[]` (each piece has a `name`).
- Produces:
  - `printSettings(p: ProjectDoc, pieceNames: string[]): string`. It writes orientation lines only for pieces in `pieceNames`, keeping today's wording for each one.
  - `buildPack(p, pieces, firmware, stills, timeZone?, readiness?: Readiness)`. The new `readiness` parameter is used in Task 6.
  - Export.tsx shows "🖨 {n} printable pieces (STL + 3MF) and print settings", where n is the number of built pieces.

- [ ] **Step 1: Write the failing tests.**
  - A Pod pack's zip `print/` has exactly the Pod's STLs. Its 3MF has the same number of objects. `PRINT-SETTINGS.txt` mentions only those pieces and has no "head", "neck" or "pin" line.
  - A Classic pack lists body, head, neck, back and pin.
  - **Review Focus 4:** `printSettings(p, ["body", "back"])` and `printSettings(p, ["body", "head", "neck", "back", "pin"])` differ only in the orientation lines.
- [ ] **Step 2: Run** `npx vitest run tests/export`. Expected: FAIL.
- [ ] **Step 3: Implement.** Export.tsx reads the count from `model.pieces`. If the pieces aren't built yet, it shows no number.
- [ ] **Step 4: Run** `npx vitest run`. Expected: PASS.
- [ ] **Step 5: Commit** `fix(export): pieces and print settings match this bot`.

### Task 4: Troubleshooting points to the right step

**Files:**
- Modify: `src/guide/troubleshoot.ts` (`testsFor(p, steps?)`), and its callers (`src/ui/guide/GuidePlayer.tsx`, `src/guide/offlineHtml.ts`)
- Test: `tests/guide/troubleshoot.test.ts` (or `steps.test.ts`)

**Interfaces:**
- Produces:
  - `stepRef(steps: GuideStep[], id: string): string | null` returns "step {section}, {title}", for example "step 9, Connect to Wi-Fi". It returns `null` when the step isn't in this guide.
  - `testsFor(p: ProjectDoc, steps: GuideStep[] = buildGuide(p)): BotTest[]` builds lines that reference steps with `stepRef`. A line whose step is missing leaves the reference out.

- [ ] **Step 1: Write the failing tests.**
  - For a clock-only Classic and for a voice Pod, every "step N, <title>" in troubleshooting text names a step whose `section` is N in that design's guide.
  - No troubleshooting text matches `/redo step \d+(?!,)/`.
- [ ] **Step 2: Run** `npx vitest run tests/guide`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx vitest run`. Expected: PASS.
- [ ] **Step 5: Commit** `fix(guide): troubleshooting names the step it means`.

### Task 5: Guide progress follows the design

**Files:**
- Create: `src/guide/progress.ts`
- Modify:
  - `src/model/project.ts`: the `guide` object gains optional `stamps` and `tests`.
  - `src/ui/guide/GuidePlayer.tsx`: ticks, counts, test answers and the Done state.
- Test: `tests/guide/progress.test.ts`, `tests/e2e/guide.spec.ts`

**Interfaces:**
- Produces:
  - `stepFingerprint(step: GuideStep): string`: a stable hash of the step's id, instructions, warning, needs, highlighted pins, parts and scene pieces.
  - `shownDone(p: ProjectDoc, steps: GuideStep[]): Set<string>`.
    - A step is shown done when it is in `completed` and its stamp is absent or equals the current fingerprint.
    - An absent stamp counts as done, for legacy ticks.
  - `staleSteps(p, steps): Set<string>`: steps in `completed` whose stamp no longer matches.
  - `tick(p, step, on): Partial<ProjectDoc>`.
    - On: adds the step to `completed` and stamps it.
    - Off: removes the step and its stamp.
    - It never removes other ids from `completed`.
  - `testAnswers(p, tests): Record<string, "yes" | "no">`: answers for tests whose wording (question + fixes) is unchanged.
    - Answers are stored as `{ answer, fp }` in `guide.tests`.
  - `setAnswer(p, test, answer): Partial<ProjectDoc>`.
  - GuidePlayer:
    - uses `shownDone` for ticks and "x of y done";
    - shows "This step changed since you ticked it." on stale steps;
    - persists answers;
    - disables Done on the Test step while any shown answer is "no".

- [ ] **Step 1: Write the failing tests.**
  - Unit:
    - tick then change the design so the step's text changes: `shownDone` excludes it and `staleSteps` includes it;
    - a change that doesn't touch the step keeps it;
    - a legacy tick with no stamp stays done.
  - **Review Focus 1:** with "flash" ticked, changing the design so the flash step's text changes hides the tick, but `isBuilt` stays true and `layout` is unchanged.
  - Unit: answers persist, an answer is dropped when its test's wording changes, and the Done gate is closed while a "no" is present.
  - **Review Focus 5, e2e:** answer "No" on the Test step, open another step, return; the No and its fixes are still shown and Done is disabled. Change it to Yes; Done is enabled.
- [ ] **Step 2: Run** `npx vitest run tests/guide` and the guide e2e (`npm run build && npx playwright test -c .superpowers/pw.config.ts tests/e2e/guide.spec.ts`). Expected: FAIL.
- [ ] **Step 3: Implement.** The chat summary keeps reading `completed` raw.
- [ ] **Step 4: Run** `npx vitest run` and the full static e2e. Expected: PASS.
- [ ] **Step 5: Commit** `fix(guide): ticks and test answers follow the design`.

### Task 6: Readiness labels

**Files:**
- Create: `src/model/readiness.ts`
- Modify:
  - `src/ui/Studio.tsx`: the header badge.
  - `src/ui/steps/Export.tsx`: the Export note and passing readiness to `buildPack`.
  - `src/ui/guide/GuidePlayer.tsx`: the guide top.
  - `src/guide/offlineHtml.ts`: `guide.html`.
  - `src/export/buildPack.ts`: `READINESS.txt`.
  - `src/app/globals.css`
- Test: `tests/model/readiness.test.ts`, `tests/export/buildPack.test.ts`, `tests/e2e/workspace.spec.ts`

**Interfaces:**
- Consumes: the `buildPack` readiness parameter (Task 3); `fitIssuesFor` and `exportBlockers` (existing).
- Produces:
  - `type Readiness = "draft" | "invalid" | "experimental" | "tested"`.
  - `TESTED_CONFIGS` (empty).
  - `readinessOf(doc: ProjectDoc, issues: FitIssue[], blockers: unknown[]): Readiness`, following the order in the spec's table.
  - `READINESS_COPY: Record<Readiness, string>`, the four strings verbatim.

- [ ] **Step 1: Write the failing tests.**
  - Unit:
    - no parts gives draft;
    - a fit issue gives invalid;
    - a valid default Classic gives experimental;
    - with a temporary `TESTED_CONFIGS` entry equal to that design's style, features and parts, it gives tested;
    - the same entry with one different part id gives experimental.
  - Export: a pack built with readiness "experimental" has `READINESS.txt` containing the Experimental copy, and `guide.html` contains it too.
  - e2e: after a starter chip, the header badge reads "Experimental", and the Export tab shows the Experimental copy.
- [ ] **Step 2: Run** the unit tests and the workspace e2e. Expected: FAIL.
- [ ] **Step 3: Implement.** The badge uses existing tokens and has an accessible label containing the state.
- [ ] **Step 4: Run** `npx vitest run` and the full static e2e. Expected: PASS.
- [ ] **Step 5: Commit** `feat(make): every design says how ready it is`.

### Task 7: Voice says what leaves the bot

**Files:**
- Modify: `src/catalog/features.ts` (speech and voice descriptions), `src/guide/steps.ts` (the install step), `src/ui/steps/Parts.tsx`
- Test: `tests/catalog/features.test.ts` (or `parts.test.ts`), `tests/guide/steps.test.ts`

**Interfaces:**
- **Before writing copy:** read `worker/src/voice.ts` and `worker/src/tts.ts` to confirm which services each feature sends data to:
  - Workers AI for speech-to-text and text-to-speech;
  - Anthropic for understanding voice commands.
- **Copy:**
  - Speaks out loud: append "Reminder text is sent to Poiara's server and the AI services it uses ({services}) to be turned into speech. Poiara doesn't keep it."
  - Voice commands: append "While you hold the button, your voice is recorded and sent to Poiara's server and the AI services it uses ({services}) to be understood. Poiara doesn't keep it."
  - Install step and Parts step (designs with either feature): "This bot uses Poiara's server for speech. Without Wi-Fi it still shows reminders and chimes."
  - `{services}` names only the providers that feature really uses, for example "Cloudflare" for speech and "Cloudflare and Anthropic" for voice. Record what was checked in the report.

- [ ] **Step 1: Write the failing tests.** They assert the exact appended sentences on both features, and the install-step and Parts lines when either feature is present (absent otherwise).
- [ ] **Step 2: Run** `npx vitest run tests/catalog tests/guide`. Expected: FAIL.
- [ ] **Step 3: Implement.** Update e2e expectations that read feature descriptions, without weakening them.
- [ ] **Step 4: Run** `npx vitest run`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(voice): say what leaves the bot`.

### Task 8: Whole-branch check

- [ ] **Step 1:** Run `npx vitest run`, `npx tsc --noEmit`, `cd worker && npx tsc --noEmit`, `npm run firmware:build`, `npm run build`, `npx tsx scripts/check-asset-sizes.ts` and the full static e2e. Expected: all green.
- [ ] **Step 2:** In the browser pane, check:
  - the Experimental badge;
  - Export's piece count for a Pod and for a Classic;
  - a stale guide tick after a design change;
  - a persisted "No".
- [ ] **Step 3:** Hand off to the final review.
