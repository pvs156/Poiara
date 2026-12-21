# Phase 0 — trust fixes — design

Date: 2026-12-21. Status: draft for owner approval.
Branch: `feat/phase0-trust`, cut from `feat/auto-placement`.
Source: the external review in `Poiara-QA.md` and `Poiara-implementation-plan.md`, checked against the code on `feat/auto-placement`.

## Intent

An independent review found places where Poiara tells a builder something untrue or loses what they did:
- a spoken reminder that plays silence;
- an export that lists pieces the bot doesn't have;
- troubleshooting that points at the wrong step;
- guide ticks and test failures that don't track the design;
- voice features that don't say they use a server;
- a nod angle that can drive the head into the body.

Phase 0 fixes these in software, so nobody buys parts, prints or builds from a wrong instruction.

The findings already fixed on the three unmerged branches are left alone. They are:
- QA 01, 05, 08, 11 and 12, fixed by the chat workspace, the power hub, the phone layout and the export blockers;
- POI-06 in a first version.

## Goals

1. **Readiness is said plainly.**
   - Every design shows one of four states: Draft, Invalid, Experimental or Tested.
   - No design is Tested yet.
   - Experimental designs keep export, the guide and install, with a clear note.
2. **Saved spoken reminders play in full.**
3. **The export and print settings describe only the pieces this design has.**
4. **Troubleshooting points to the right step by name and real number.**
5. **Guide progress follows the design:**
   - a step whose instructions changed loses its tick;
   - a "No" on a test stays visible;
   - the Test step can't be marked done while a "No" is open.
6. **Voice features say what leaves the bot,** before it's chosen and before install.
7. **The servo can never be driven outside the range the body was checked for.**

## Non-goals

- Physical qualification: parts, reference builds, endurance, audio quality (POI-04, 11, 15, 19, 20). These are the owner's hardware track.
- A full build manifest rewrite (POI-03). Phase 0 fixes the symptoms the review found. The manifest is a later project.
- Prices in local currency (QA 16), per-seller part checks (QA 17), and landing copy on shared firmware (QA 19). These are Phase 1.
- A local-only voice alternative. Disclosure only for now.

## Anti-goals

- **Blocking designs that fit** because they're untested. The owner chose to label them, not block them.
- **Un-building a built bot.** Guide-tick invalidation must never change whether a design counts as built (`isBuilt` reads the raw guide record) or its layout.
- **Claiming anything is Tested** before the owner marks a configuration tested from a real build.

## Approaches considered (for readiness)

- **A. Label untested-but-valid designs "Experimental" — chosen by the owner.** Everything stays usable, with an honest note.
- **B. Block build, install and export until a configuration is marked tested.** Safer, but nobody could export anything until the first reference build is done.

## The design

### 1. Readiness states

A pure function `readinessOf(doc, issues): "draft" | "invalid" | "experimental" | "tested"`:

| State | Condition |
|---|---|
| Draft | no parts yet |
| Invalid | any fit issue or export blocker |
| Tested | the design's configuration matches an entry in `TESTED_CONFIGS` |
| Experimental | everything else |

- `TESTED_CONFIGS` starts empty and lives in code. An entry is a body style plus a sorted feature set, and optionally an exact parts list.
- The owner adds an entry after a real build passes. That happens in a reviewed commit, not from the app.

Where it shows:
- a small badge next to the design name in the workspace header;
- the Export tab;
- the top of the build guide;
- `guide.html` and a new `READINESS.txt` in the export.

Copy (verbatim):
- **Experimental:** "Experimental — this combination hasn't been built and tested yet. The parts, print and wiring come from datasheets; check fit as you go."
- **Invalid:** "Not ready — fix the issues on the Bot tab first." (existing blockers list stays)
- **Draft:** "Draft — describe your bot to start."
- **Tested:** "Tested — this combination has been built and checked."

### 2. Spoken reminders play in full

`firmware/poiara/mod_audio.h`:
- `wav_data` today caps the payload length to the bytes in the buffer it was given. For a file read from storage, that buffer is a 256-byte header, so playback stops after about 200 bytes.
- **Change:** separate "where the samples start and how long they say they are" from "how many bytes are in this buffer".
  - `play_file` uses the declared data size, bounded by the file's real size.
  - `play_wav` (in-memory) keeps the buffer bound.
  - Invalid or mismatched formats play nothing, as today.
- **Host test:** a 1 s, 16 kHz, mono, 16-bit WAV in a file yields 32,000 data bytes to play. A file whose header claims more than it holds is bounded by the file size. A WAV with a `LIST` chunk before `data` still parses.

### 3. Export lists only real pieces

`src/export/buildPack.ts` and `src/ui/steps/Export.tsx`:
- The Export screen's "🖨 N printable pieces" comes from the built pieces of this design. Today it is fixed text saying "5".
- `PRINT-SETTINGS.txt` lists orientation lines only for pieces present: body, head, neck, back and pin for nodders; body and back for the Pod.
- **Test:** a Pod pack has exactly the Pod's pieces in the zip, the 3MF and the print settings, and they agree. The same holds for a Classic.

### 4. Troubleshooting by step identity

`src/guide/troubleshoot.ts`:
- Lines that refer to a step take the step by id, not a hard-coded number. Example: "isn't on Wi-Fi yet — redo the “Connect to Wi-Fi” step (step N)", where N is that step's position in this design's guide.
- If the step isn't in this design's guide, the reference is left out.
- **Test:** for a clock-only design and a voice Pod, every step number in troubleshooting text matches the named step's real position. No troubleshooting text contains a bare "step <number>" that doesn't resolve.

### 5. Guide progress follows the design

`ProjectDoc.guide` gains two optional fields:
- `stamps?: Record<stepId, string>`: a fingerprint of the step's instructions, highlighted pins, parts and scene at the time it was ticked.
- `tests?: Record<testId, "yes" | "no">`: test answers, persisted.

Behaviour:
- **A tick counts only while it's current.**
  - A step is shown done only while its current fingerprint equals its stamp.
  - A step ticked before this change, with no stamp, keeps its tick, because we can't know.
  - Progress counts ("x of y done") use the shown state.
- **Ticks reset only after real changes.**
  - Changing the design re-derives the fingerprints, so steps whose content changed lose their tick.
  - The step still shows a quiet note: "This step changed since you ticked it."
- **Test answers are kept.**
  - Answers are saved as they're chosen.
  - A "No" stays visible with its fixes until it's changed to "Yes".
  - "Done" on the Test step is disabled while any answer is "No".
  - When the design changes, answers for tests whose wording changed are cleared.
- **Built status never moves.**
  - `isBuilt` and `layout` keep reading `guide.completed` as stored.
  - Stamps only affect what the guide shows.

### 6. Voice says what leaves the bot

- **Feature descriptions** (catalog), as they appear in Adjust and the chat's feature list:
  - **Speaks out loud** adds: "Reminder text is sent to Poiara's server to be turned into speech."
  - **Voice commands** adds: "While you hold the button, your voice is recorded and sent to Poiara's server to be understood."
  - Both add: "Nothing is kept after the reply."
- **The install step,** for designs with either feature, adds one line: "This bot uses Poiara's server for speech. Without Wi-Fi it still shows reminders and chimes."
- **The Parts step** shows the same line under the parts list.
- **Fact check, done:** the Worker's `/api/voice` and `/api/tts` don't store audio or text. Rate limits keep only a hashed visitor key and a count. The builder confirms this again while implementing; if anything is stored, the copy changes to say so.

### 7. Servo travel is enforced

- **The range:**
  - The CAD checks the nod over `NOD_RANGE` = −20° to +20° (`src/geometry/checks.ts`). With servo centre at 90°, that is 70°–110°.
  - Both the app and the firmware get one constant: safe servo range 70–110.
  - A host test keeps the TS and C++ values equal.
- **App:**
  - settings always emit `nod.min`/`nod.max` clamped to the safe range;
  - `decode` clamps older images on read.
- **Firmware:**
  - `mod_nod.h` clamps to the safe range instead of 0–180;
  - `mod_web.h`'s form uses `min=70 max=110` and clamps what it receives;
  - the settings parser clamps on load.
- **Tests:**
  - TS: settings out of range are clamped.
  - Host C++: parsing `{"nod":{"min":0,"max":180}}` yields 70/110, and the web handler's clamp is 70–110.
  - The Pod has no nod: unchanged.

## Calls made after the builder check (designer's calls)

1. **The voice copy names the services it uses.**
   - The Worker sends voice audio to Cloudflare Workers AI for transcription and speech, and the transcript to Anthropic (Claude) to understand it.
   - The copy therefore says: "…sent to Poiara's server and the AI services it uses (Cloudflare and Anthropic)".
   - "Nothing is kept after the reply" becomes "Poiara doesn't keep it". We only claim what our own code does.
   - The builder confirms which services each feature actually uses and names only those.
2. **A Tested entry matches the exact configuration:** body style, sorted feature set and sorted part ids, including the display and the power parts. No partial matches. An entry is an object `{ styleId, features, parts }`.
3. **Stamps affect only what the guide shows.**
   - `guide.completed` is never rewritten by invalidation.
   - `isBuilt`, `layout` and the chat summary keep reading `completed` as stored.
   - The guide's "x of y done" uses the shown state.
4. **Step references match what the guide shows.** The guide rail shows each step's `section` number, so troubleshooting refers to a step by its title plus that number, for example "redo step 9, Connect to Wi-Fi". The number is resolved from this design's guide.
5. **The export can only ever say Experimental or Tested.** Export is already blocked while there are fit issues or blockers. `buildPack` gets the readiness from its caller and doesn't recompute geometry.
6. **Nod range order:** if min > max after clamping, they're swapped. Equal values are allowed and mean no movement. The web form, the settings parser and the app all apply the same rule.
7. **Sync:** the new optional fields go into the shared `ProjectDocSchema`, which the Worker uses, so they're kept. The Worker ships with the usual deploy.
8. **Built bots show the same label.** Experimental describes the configuration, not the person's bot.

## Constraints

- Settings format stays version 1. Older images still parse, with out-of-range nod values clamped.
- New `ProjectDoc` fields are optional. Older and synced designs still parse, and the Worker keeps the new fields.
- Worker bundle guard: catalog, derive, guide, chat, geometry and model helpers stay free of the store and UI.
- No person or client names, and no attribution lines, in commits.

## Left to the builder

- Exact badge styling, using existing tokens.
- The fingerprint function (a stable hash of the step's content).
- Where `TESTED_CONFIGS` lives, and its matching rule's details. Feature set plus body is the minimum.
- Wording of the "step changed" note, within the copy above.
