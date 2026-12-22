# Stream E: printer profiles and print preparation (item 7)

Everything here is worked out by software. Nothing has been printed, and no file has been opened in a slicer.

## What was built

- A design has a printer. It is picked on the Export tab ("Your printer") or in My Workshop ("My printer"), and new designs start with the last one picked.
- `print/` in the build pack is made for that printer: every piece turned the way it prints, laid out on plates, with settings and estimates in words.
- A blocking bed check (`e.bed`) names any piece that is too big, with its size.
- Fit-test pieces cut from the bot's own solids, in the pack and as a download of their own.

## Each behaviour and the test that proves it

Tests are in `tests/v1/e/` unless a path is given. "Browser" is `tests/e2e/v1/e.spec.ts`.

| # | Behaviour | Proved by |
|---|---|---|
| 1 | Print text by body and piece; a Pod's says its front goes on the bed and never "head", "neck" or "pin" | `prep.test.ts` "the Pod's never mentions a head, a neck or a pin, and says its front goes on the bed"; `pack.test.ts` "the text names each piece, and a Pod's names nothing it doesn't have" |
| 2 | Presets, the generic default and Custom, labelled as the maker's published specs | `printers.test.ts` "the printers offered"; `ui.test.tsx` "picking one writes the design and the browser default, leaves chat Undo alone, and says where the sizes come from" |
| 3 | Export card, My Workshop section, `doc.printer` and the browser default, default copied onto a design with parts and no printer, reload, no `rev` bump | `sync.test.tsx` (designs saved to an account); `ui.test.tsx` "the Your printer card", "My Workshop's printer", "the default on a new design"; `printers.test.ts` "printerOf"; browser "picking a printer is saved with the design and for new ones, and survives a reload" |
| 4 | Fixed turn per body and piece; binary STL; CAD geometry unchanged | `orient.test.ts`; `pack.test.ts` "every STL is closed, rests on z = 0, fits the generic bed and has its source's triangles" and "the right face is down" |
| 5 | Bed check: 5 mm margin, height, a quarter turn allowed, unknown until the model is built | `plates.test.ts` "keeps 5 mm clear at every edge, allows a quarter turn, and checks the height"; `prep.test.ts` "e.bed, the bed check"; `pack.test.ts` "a 120 mm bed names what is too big with its size, and fails the bed check"; `ui.test.tsx` "a custom 120 mm bed names the piece that is too big with its size, and the export is blocked until it is changed back" |
| 6 | Plates, `poiara.3mf`, `plate-N.3mf` when there are several, count in the pack list | `plates.test.ts` "packing plates" and "the 3MF"; `pack.test.ts` "poiara.3mf holds one closed object a piece, and each plate has a file of its own when there are several"; `ui.test.tsx` "the pack list" |
| 7 | Grams and a time range, labelled as an estimate | `printers.test.ts` "estimates"; `pack.test.ts` "grams are the volume the printed file encloses times the density, within 1 %"; `prep.test.ts` "carries the estimates with their label, and every assumption behind them" |
| 8 | Fit-test pieces, only on request, in the pack and on their own | `coupons.test.ts` (each finished piece is probed for its rails, ledge, stops, screw post and hole, cradle and hinge; three bodies at their own size, grown by 1.6, and the old built size); `serve.test.ts`; `ui.test.tsx` "Download fit-test pieces"; browser "fit-test pieces download on their own, for a Pod too, without the pack" |
| 9 | `print/PRINT-SETTINGS.txt` written from the printer | `prep.test.ts` "PRINT-SETTINGS.txt"; browser "the build pack's print folder: …" |

## Worth knowing

- On a 120 × 120 mm bed the Rounded Cube still fits (its widest piece is 109 × 104 mm, inside 110 × 110), so the check rightly passes there. Pod and Retro TV fail with the body named.
- A fourth fit-test piece beyond the spec: the hinge pin itself, for bots with a servo.
- With no printer picked, `e.bed` is unknown, even when every piece fits the generic bed (see the review round). A piece too big for the generic bed still fails.
- STLs carry the CAD's fine triangles. A Pod body has about 1.1 million (55 MB) and takes 20 s or more to build. That was so before this work. The 3MF uses the lighter preview mesh, as before.
- A fit-test cut that fails does not stop the pack: `PRINT-SETTINGS.txt` says the pieces couldn't be made.
- `src/geometry/build.ts` was split so solids can be built without meshes. In a one-off comparison with the foundation commit, STL bytes, meshes and volumes were identical for all three bodies.
- The CAD worker now fails waiting requests when its script can't load; before, they waited forever.

## Checks (first hand-off)

The full runs shared the machine with other streams (load average 100 to 180 on 10 cores), so neither was green in one go.

- Unit tests, full run: 1396 passed, 2 failed, 12 skipped. Two of the four files that failed ran out of setup time, one test ran out of time and one speed limit was missed: `tests/geometry/pod`, `cadOpenings`, `fit` and `tests/landing/meshes`. Each passes alone, unedited. `fit` (50 ms limit, 50.5 ms) and `meshes` needed a second try alone, once the load had dropped.
- Playwright, full run: 117 passed, 3 failed (`account.spec.ts:68`, `designs.spec.ts:96`, `landing.spec.ts:33`), all waiting too long. The three pass alone.
- Types (app and worker): clean. Ownership: clean. Lint outside generated files: 18 errors and 14 warnings, the baseline.
- Test-first: the tests for plates, 3MF, estimates and presets were written before their code but first run after it, so they were never seen failing. The browser spec was written after the screens.

## Review round

One Critical, three Important and seven Minor findings. All are fixed; none was declined.

| Finding | Fix | Proved by |
|---|---|---|
| C1. The automatic printer copy marked an unedited account design as edited, so older text was saved over newer text | `PrinterMount` leaves a design alone while it is saved to the account and unedited. The printer goes in with its first real edit, still without a `rev` bump. Until then the Export card offers "Use it for this bot" | `sync.test.tsx`, four tests with the real store, My bots, mount and saving, and an account that follows the Worker's save rule; browser "a design saved to an account and not edited here isn't touched by the default printer, which is offered instead" |
| I1. The Pod's support advice left out the two board posts | The text now says supports on and allowed everywhere, and names the posts. The Pod's `board-corner` line says to turn supports on, in both text files | `prep.test.ts` "a Pod's supports: …" and "the Pod's board corner needs supports as well, …"; `pack.test.ts` "the support advice covers the biggest shelves that start in mid-air", measured on the real pieces of all three bodies |
| I2. "Print bed" passed with no printer picked | Unknown, with a "Pick your printer" button. Still fails for a piece too big for the generic bed. Unknown does not block export. The card shows no tick until a printer is picked | `prep.test.ts` "… is unknown until a printer is picked, and passes on one that is" and "a piece too big even for the generic bed fails …" |
| I3. The fit-test tests would not notice a missing screw post or screen mount | The finished pieces are probed at named points, for 11 designs over the three bodies. With the post, or a back stop, cut out on purpose, the new test failed for all 11 and the older one still passed | `coupons.test.ts` "the finished pieces hold what FIT-TEST.txt says to try: …" |
| M1. Tiny pieces' time was too short | The slow end counts at least 10 s a layer (an assumption, listed in the text) | `printers.test.ts` "a small tall piece is slow …" |
| M2. A failed CAD worker was not shut down | It is, and a late error from it is ignored | `serve.test.ts` "a worker that failed is shut down, …" |
| M3, M4, M6, M7. Wait note, pack line for a piece that is too big, "Saved with this design" with no parts, typed sizes lost | Each fixed | `ui.test.tsx` |
| M5. The bed size was said twice | Said once | `prep.test.ts` "says a bed size once …" |

For the integrator:

- Spec item 5 names only "the model is not built" as unknown, but seam 5 says missing input is never a pass. This build follows seam 5.
- The same sync fault exists outside this stream, from before V1: `src/firmware/useFirmware.ts` writes `doc.firmware` when the Code, Export or guide screens load, which marks an unedited account design as edited. It happens only when the recorded status differs. Found by reading and seen in the browser test (the write, not the lost text). Not changed here: the file is not E's. The fix used in `PrinterMount` would fit there too.
- A typed custom printer is remembered while its form is on screen, not after leaving the tab.

Checks, run once on a shared machine (load average 45 to 75 on 10 cores). Neither full run was green in one go:

- Unit tests, full run with `POIARA_REQUIRE_HOST=1`: 1419 passed, 4 failed, 12 skipped, with failures in five files. Every one is a time limit: `tests/worker/chat`, `tests/geometry/pod`, `cadOpenings`, `fit` and `tests/landing/meshes`.
  - Alone and unedited, `chat`, `pod` and `cadOpenings` pass.
  - `fit` (a 50 ms limit) passed alone once in twelve tries (50 to 193 ms in the others). The code it times is identical to the foundation's, and a temporary copy that counts processor time instead of clock time passed.
  - `meshes` did not pass unedited in this round: the Pod's drift test ran past its 60 s limit in all four runs. A temporary copy with only the limit raised passed 17 of 17, so the CAD output has not drifted. Run it on a quiet machine at integration.
- Playwright, full run: 119 passed, 2 failed (`account.spec.ts:169`, a wait that ran out, and `landing.spec.ts:223`, one extra drawn frame). Both pass alone.
- Types (app and worker): clean. Ownership: clean. Lint outside generated files: 18 errors and 14 warnings, the baseline.

## Not done

Nothing in item 7 was left out. No request files were written.

## Open: needs hardware or the owner

- Open and slice the STL and 3MF files in a named slicer.
- Print the fit-test pieces and a full shell: fit, orientation, bridges, tolerances. Until then no preset may be called validated.
- Compare the gram and time estimates with a slicer's.
- Owner: which printers and slicers to name, and whether to offer PETG (offered now). Preset bed sizes were checked against the makers' own pages on 2026-12-21.
