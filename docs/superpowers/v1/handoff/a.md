# Stream A hand-off — item 1: Robot library and templates

Status: every numbered behaviour is built, and the review's findings are fixed (see "Review round" at the end). Three request files wait for the integrator: `a-01`, `a-02`, `a-03`. Nothing in this branch depends on them.

## Behaviours and the tests that prove them

Unit tests are in `tests/v1/a/`, the end-to-end ones in `tests/e2e/v1/a.spec.ts`.

| # | Behaviour | Proved by |
|---|---|---|
| 1 | `Template` records in `src/catalog/templates.ts` | `templates.test.ts`: "says everything a card shows, and claims nothing about a physical build"; "pins every size, and no colour"; "lists the tools its own build guide asks for" |
| 2 | `desk-clock` v1 and `reminder-bot` v1, both `preview` | `templates.test.ts`: "ships the desk clock and the reminder bot, both v1, both previews with no evidence" |
| 3 | `instantiateTemplate` is pure | `templates.test.ts`: "carries its id and version, survives the schema and a save, and is pure"; "asks for exactly the features it gets" |
| 4 | `templateStatus`: none, matches, modified, older | `status.test.ts`, all of it |
| 5 | `templateLabel` | `status.test.ts`: "a fresh … matches", "a size: modified …", "older: …", "none: …" |
| 6 | `TestedConfig` gains `params` and `evidence`; the list stays empty | `readiness.test.ts`, all of it |
| 7 | Cards in the empty state and in the Library dialog | `library.test.tsx`: "fill the empty state …", "are in the Library dialog too …"; `templates.test.ts`: "the cost on a card"; e2e: "a first visit shows both cards as previews …" |
| 8 | Customize opens the Bot tab, Build the Export tab; no design with parts is overwritten | `library.test.tsx`: "opening a template" (5 tests); `openTemplate.test.tsx`, all of it (the real workspace and its builder); e2e: "the same template opened twice …", "Customize on a first visit …", "Customize from the Library leaves a design with parts as it was …", "Build opens the reminder bot on Export …" |
| 9 | Header label, differences in a popover, Reset to template | `templateLabel.test.tsx`, all of it; e2e: "a changed size reads as modified and is named; Reset asks first …", "the template label never runs under the top bar's buttons …" (2 tests), "on a phone the label of a modified design is a whole word …" |
| 10 | Figures are constants marked as estimates; `filamentGrams` fits the pieces' volume | `figures.test.ts`: builds both designs with the CAD kernel |

## "Software must prove"

| Statement | Test |
|---|---|
| No refusals, no fit issues, full pins, approved parts only | `templates.test.ts`: "no refusal, no growth, no fit issue, every pin assigned …" |
| A changed template without a version bump fails | `templates.test.ts`: "is what was published: a change needs a version bump" (values written by hand, not a snapshot file that `-u` can rewrite) |
| Matches, then modified with the difference named; colour and region do not count | `status.test.ts` |
| An injected entry reads tested; one size or one part changed reads experimental; the shipped list never does | `readiness.test.ts` |
| Cards say Preview, never "Tested" or "Verified"; Customize makes a second design | `a.spec.ts`: "a first visit …", "Customize from the Library …" |
| `MANIFEST.json` names id, version and matches / modified | `manifest.test.ts`; e2e: "Build opens the reminder bot on Export; its pack names the template …" |
| No page-wide scroll at 412 and 1024 px (section 10) | e2e: "at 412 px …", "at 1024 px …" |

## Choices the spec left open

- **Older version.** The label reads "Based on Desk clock v1". The library no longer holds the old version to compare with, so the label claims neither a match nor a change. The spec gives only the other two forms, so the owner should confirm this wording. No shipped design can be older yet; it is tested with a made-up v2.
- **A template version newer than this build knows** reads as `none`, with no label.
- **Behavior rules do not count as a difference** (behaviour 4 lists body, size, features, parts, pins). Reset does remove them, because `behavior` is a design key; the question says so when there are any. It also names part swaps and parts already ordered.
- **Reset keeps the colour** when the body is the same, because colour is not part of a template. It also clears the compiled firmware, as every change of parts does. Guide ticks, purchases, answers, printer and region stay.
- **Reset does not promise an undo.** It calls `checkpoint("before-template-reset")` first, and works when that returns null (as it does until stream B lands).
- **"Empty" for reusing the open design** means no parts, no chat messages, and not already built.
- **Cost** sums only the `electronics` and `connectors` lines of `estimateCost`, so it still says "in parts" once stream D1 adds tools, print, shipping and tax lines. A part with no price is named after the sentence, not added as 0. Stream D1 has no price for the jumper wires (its request `d1-01`), so the merged card ends "Not counted, no price yet: Dupont jumper wires, female–female, 20 cm".
- **Figures.** The two pieces weigh about 237 g printed solid. 190–250 g, 10–22 hours (10 to 25 g an hour) and the assembly minutes are estimates by judgement, not measurements.
- `src/templates/status.ts` may export only its two contract names (the stand-in guard compares them), so the comparison is in `src/templates/compare.ts`.

## Open: needs hardware, a second builder or the owner

- A second builder reproduces the clock from the published pack.
- A first physical build with evidence, before any `TESTED_CONFIGS` entry.
- Measured print and assembly times.
- Exact part listings.
- Where the reference pack is published.

## Review round

| Finding | Result | Test |
|---|---|---|
| C1. The same template twice left the design on "Building model…" | Fixed. `openTemplate` clears the model only when the model's key changes, because only then does the builder start again. | `openTemplate.test.tsx`: "the same template twice …", "… before the first model is finished …", "… after its build failed …", "another template …"; e2e: "the same template opened twice …" |
| C1, same cause in My bots → Open | Not this stream's files. Request `a-01`, with a one-line fix that was tried in a scratch copy: the case failed before it and passed after it. | none on this branch |
| I1. The label ran under the top bar's buttons | Fixed. The label shrinks, then shows its arrow alone; below 1600 px a changed design reads "Modified". The popover, the tooltip and the name a screen reader says stay whole. | e2e: "the template label never runs under the top bar's buttons …": nine widths from 640 to 1440 px, matching, and modified with a long name, with this branch's buttons and with every stream's |
| I2. The shelf collided with stream H's item | Fixed. No negative margin and no fixed height: the shelf takes the room that is left, and keeps 12 px clear under the top bar. | e2e: "the shelf leaves room for what else is in the empty state …" at 1280, 1024 and 412 px |
| M1. The library is hidden on a phone's first visit | Request `a-02`: a link in the chat's welcome (stream C). | — |
| M2. "Modified from …" cut on a phone | Fixed with I1. | e2e: "on a phone the label …" |
| M3. Reset did not mention part swaps | Fixed, and orders too. | `templateLabel.test.tsx`: "the question says that part swaps are undone …" |
| M4. Two designs named "Desk clock" | Fixed: "Desk clock 2". A name the owner gave is never replaced. | `openTemplate.test.tsx`: "the name of a design opened from a template" (2 tests) |
| M5. A `TESTED_CONFIGS` entry ignores wiring | Recorded beside the list in `readiness.ts`, and below. No behaviour change: the list is empty and the spec does not name pins. | — |
| M6. Wording of the "older" label | Unchanged. The owner should confirm it. | — |

**Found on the way.** With stream D1's real estimate the jumper wires have no price, and the card then broke up the spec's cost sentence and turned two of this stream's tests red. The sentence now stays whole, and the missing part is named after it. Test: `templates.test.ts`, "the cost on a card".

**Checked against the other streams.** A scratch copy outside the repository, with the ten branches' committed heads of the evening of 2026-12-21 laid over each other: this stream's unit tests and its end-to-end spec pass there. That includes Reset with stream B's real `checkpoint` and the cards with stream D1's real estimate.

**For the integrator.** Once every stream's buttons are in the top bar it is too full from 1100 px to about 1300 px: the buttons break into two lines, with or without this stream's label. Request `a-03` has the measurements and a suggestion.

**Before the first `TESTED_CONFIGS` entry:** decide whether an entry must record the wiring. Today the same parts on other pins would match it.

**Checks after the fixes**

| Check | Result |
|---|---|
| `npx tsx scripts/v1-ownership.ts a` | 26 changed paths, all this stream's |
| `POIARA_REQUIRE_HOST=1 npx vitest run` | 1371 passed, 1 skipped, 0 failed |
| `npx tsc --noEmit`, `npx tsc -p worker/tsconfig.json` | no errors |
| `npm run lint` | **fails, not from this stream's files.** 18 errors are in four files this branch does not change (`StoryHero.tsx`, `Viewer.tsx`, `Studio.tsx`, `tests/chat/edits.test.ts`). The other 210 are in `worker/.wrangler/tmp`, ignored bundles that end-to-end runs leave behind and the lint settings do not skip. Every file this branch changes has no errors. |
| The whole Playwright suite, 2 workers | 125 passed, 1 failed: `landing.spec.ts:214`, a 30-second wait for the landing page's 3D model. Run alone it passed 3 of 3 (2 to 3 seconds each), so it is put down to machine load. |

`account.spec.ts:169`, which failed in the earlier hand-off run, passed in this full run.
