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
| 3 | Export card, My Workshop section, `doc.printer` and the browser default, default copied onto a design with parts and no printer, reload, no `rev` bump | `ui.test.tsx` "the Your printer card", "My Workshop's printer", "the default on a new design"; `printers.test.ts` "printerOf"; browser "picking a printer is saved with the design and for new ones, and survives a reload" |
| 4 | Fixed turn per body and piece; binary STL; CAD geometry unchanged | `orient.test.ts`; `pack.test.ts` "every STL is closed, rests on z = 0, fits the generic bed and has its source's triangles" and "the right face is down" |
| 5 | Bed check: 5 mm margin, height, a quarter turn allowed, unknown until the model is built | `plates.test.ts` "keeps 5 mm clear at every edge, allows a quarter turn, and checks the height"; `prep.test.ts` "e.bed, the bed check"; `pack.test.ts` "a 120 mm bed names what is too big with its size, and fails the bed check"; `ui.test.tsx` "a custom 120 mm bed names the piece that is too big with its size, and the export is blocked until it is changed back" |
| 6 | Plates, `poiara.3mf`, `plate-N.3mf` when there are several, count in the pack list | `plates.test.ts` "packing plates" and "the 3MF"; `pack.test.ts` "poiara.3mf holds one closed object a piece, and each plate has a file of its own when there are several"; `ui.test.tsx` "the pack list" |
| 7 | Grams and a time range, labelled as an estimate | `printers.test.ts` "estimates"; `pack.test.ts` "grams are the solid volume times the density, within 1 %"; `prep.test.ts` "carries the estimates with their label, and every assumption behind them" |
| 8 | Fit-test pieces, only on request, in the pack and on their own | `coupons.test.ts` (three bodies at their own size, grown by 1.6, and the old built size); `serve.test.ts`; `ui.test.tsx` "Download fit-test pieces"; browser "fit-test pieces download on their own, for a Pod too, without the pack" |
| 9 | `print/PRINT-SETTINGS.txt` written from the printer | `prep.test.ts` "PRINT-SETTINGS.txt"; browser "the build pack's print folder: …" |

## Worth knowing

- On a 120 × 120 mm bed the Rounded Cube still fits (its widest piece is 109 × 104 mm, inside 110 × 110), so the check rightly passes there. Pod and Retro TV fail with the body named.
- A fourth fit-test piece beyond the spec: the hinge pin itself, for bots with a servo.
- With no printer picked, `e.bed` passes against the generic bed and says that it is assuming one.
- STLs carry the CAD's fine triangles. A Pod body has about 1.1 million (55 MB) and takes 20 s or more to build. That was so before this work. The 3MF uses the lighter preview mesh, as before.
- A fit-test cut that fails does not stop the pack: `PRINT-SETTINGS.txt` says the pieces couldn't be made.
- `src/geometry/build.ts` was split so solids can be built without meshes. In a one-off comparison with the foundation commit, STL bytes, meshes and volumes were identical for all three bodies.
- The CAD worker now fails waiting requests when its script can't load; before, they waited forever.

## Checks

The full runs shared the machine with other streams (load average 100 to 180 on 10 cores), so neither was green in one go.

- Unit tests, full run: 1396 passed, 2 failed, 12 skipped. Two of the four files that failed ran out of setup time, one test ran out of time and one speed limit was missed: `tests/geometry/pod`, `cadOpenings`, `fit` and `tests/landing/meshes`. Each passes alone, unedited. `fit` (50 ms limit, 50.5 ms) and `meshes` needed a second try alone, once the load had dropped.
- Playwright, full run: 117 passed, 3 failed (`account.spec.ts:68`, `designs.spec.ts:96`, `landing.spec.ts:33`), all waiting too long. The three pass alone.
- Types (app and worker): clean. Ownership: clean. Lint outside generated files: 18 errors and 14 warnings, the baseline.
- Test-first: the tests for plates, 3MF, estimates and presets were written before their code but first run after it, so they were never seen failing. The browser spec was written after the screens.

## Not done

Nothing in item 7 was left out. No request files were written.

## Open: needs hardware or the owner

- Open and slice the STL and 3MF files in a named slicer.
- Print the fit-test pieces and a full shell: fit, orientation, bridges, tolerances. Until then no preset may be called validated.
- Compare the gram and time estimates with a slicer's.
- Owner: which printers and slicers to name, and whether to offer PETG (offered now). Preset bed sizes were checked against the makers' own pages on 2026-12-21.
